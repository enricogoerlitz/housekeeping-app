-- Spec 0163 "Gruppen in Reisetaschen". Expand only (rule 30-database): two nullable columns, nothing
-- dropped or renamed; released app versions neither read nor send them.
--
-- * packing_bag_items.item_group and packing_items.item_group: the Gruppe of a Packstück, a path
--   like the group of a recipe ingredient (spec 0077): "/" separates up to three levels, which the
--   app checks; the database checks 1..60 characters, no spaces around it and no control or
--   invisible characters (the same class as the Notiz checks of 20261220194502). Null = no group.
--   Not "group": that is a reserved word.
-- * Column grants for insert and update, and both tables' allowlists in apply_changes, patched in
--   the definition that is live (the pattern of 20261220194502); every replaced text must occur
--   exactly once, else the migration fails.
-- * private.adopt_bag_changes carries the group on insert, and on update only when the element
--   sends item_group: an older app's "Übernehmen" (without the key) keeps the group (AC-020).
--   Otherwise unchanged from 20261123070918_schema_cleanup.
-- * private.restore_packing_items puts the group back with the Packstück ("Rückgängig", AC-023).
--   Otherwise unchanged from 20261123070918_schema_cleanup.
-- * set_packing_items_packed and sync_pull stay as they are: sync_pull sends whole rows (to_jsonb).

alter table public.packing_bag_items
  add column item_group text
    constraint packing_bag_items_item_group_valid check (
      char_length(item_group) between 1 and 60
      and item_group = btrim(item_group)
      and item_group !~ '[\u0001-\u001f\u007f-\u009f­؜᠎​-‏ -‮⁠-⁯﻿]');

alter table public.packing_items
  add column item_group text
    constraint packing_items_item_group_valid check (
      char_length(item_group) between 1 and 60
      and item_group = btrim(item_group)
      and item_group !~ '[\u0001-\u001f\u007f-\u009f­؜᠎​-‏ -‮⁠-⁯﻿]');

grant insert (item_group), update (item_group) on public.packing_bag_items to authenticated;
grant insert (item_group), update (item_group) on public.packing_items to authenticated;

-- ---------------------------------------------------------------------------------------------
-- apply_changes: item_group in the allowlists of both tables
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.apply_changes(uuid,jsonb)'::pg_catalog.regprocedure);
  v_replacements constant text[][] := array[
    array['"packing_bag_items": {"insert": ["id", "household_id", "bag_id", "name", "quantity", "per_day", "sort"],',
          '"packing_bag_items": {"insert": ["id", "household_id", "bag_id", "name", "quantity", "per_day", "sort", "item_group"],'],
    array['"patch":  ["name", "quantity", "per_day", "sort"], "delete": true},',
          '"patch":  ["name", "quantity", "per_day", "sort", "item_group"], "delete": true},'],
    array['"sort", "bag_item_id", "from_bag"],',
          '"sort", "bag_item_id", "from_bag", "item_group"],'],
    array['"patch":  ["name", "quantity", "per_day_quantity", "bag_item_id", "from_bag"],',
          '"patch":  ["name", "quantity", "per_day_quantity", "bag_item_id", "from_bag", "item_group"],']
  ];
  v_old text;
  v_index integer;
begin
  if position('"item_group"' in v_definition) > 0 then
    return;
  end if;
  for v_index in 1 .. pg_catalog.array_length(v_replacements, 1) loop
    v_old := v_replacements[v_index][1];
    if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')))
       / pg_catalog.length(v_old) <> 1 then
      raise exception 'apply_changes: expected exactly one % in the allowlist', v_old;
    end if;
    v_definition := pg_catalog.replace(v_definition, v_old, v_replacements[v_index][2]);
  end loop;
  execute v_definition;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- adopt_bag_changes (domain op of apply_changes): with the group
-- ---------------------------------------------------------------------------------------------

create or replace function private.adopt_bag_changes(p_household_id uuid, p_change jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  c_insert_keys constant text[] := array['id', 'name', 'quantity', 'per_day_quantity', 'sort', 'bag_item_id',
                                         'from_bag', 'item_group'];
  c_update_keys constant text[] := array['id', 'name', 'quantity', 'per_day_quantity', 'item_group'];
  v_list_bag_id uuid;
  v_element jsonb;
  v_item public.packing_items;
  v_ids uuid[];
  v_inserted integer := 0;
  v_updated integer := 0;
  v_deleted integer := 0;
  v_count integer;
begin
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if jsonb_typeof(p_change) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_change) k where k <> all (array['list_bag_id', 'insert', 'update', 'delete']))
     or jsonb_typeof(p_change -> 'list_bag_id') is distinct from 'string'
     or jsonb_typeof(coalesce(p_change -> 'insert', '[]')) is distinct from 'array'
     or jsonb_typeof(coalesce(p_change -> 'update', '[]')) is distinct from 'array'
     or jsonb_typeof(coalesce(p_change -> 'delete', '[]')) is distinct from 'array' then
    raise exception 'invalid_change' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_change -> 'insert', '[]')) + jsonb_array_length(coalesce(p_change -> 'update', '[]'))
     + jsonb_array_length(coalesce(p_change -> 'delete', '[]')) > 200 then
    raise exception 'too_many_changes' using errcode = '22023';
  end if;
  begin
    v_list_bag_id := (p_change ->> 'list_bag_id')::uuid;
    v_ids := array(select x::uuid from jsonb_array_elements_text(coalesce(p_change -> 'delete', '[]')) x);
  exception when data_exception then
    raise exception 'invalid_change' using errcode = '22023';
  end;
  if not exists (select 1 from public.packing_list_bags b where b.household_id = p_household_id and b.id = v_list_bag_id) then
    raise exception 'invalid_change' using errcode = '22023';
  end if;

  for v_element in select e.value from jsonb_array_elements(coalesce(p_change -> 'insert', '[]')) e loop
    if jsonb_typeof(v_element) is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(v_element) k where k <> all (c_insert_keys)) then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    begin
      v_item := jsonb_populate_record(null::public.packing_items, v_element);
    exception when data_exception then
      raise exception 'invalid_change' using errcode = '22023';
    end;
    if v_item.id is null or v_item.name is null then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    insert into public.packing_items (id, household_id, list_bag_id, name, quantity, per_day_quantity, sort,
                                      bag_item_id, from_bag, item_group)
    values (v_item.id, p_household_id, v_list_bag_id, v_item.name, v_item.quantity, v_item.per_day_quantity,
            coalesce(v_item.sort, 0), v_item.bag_item_id, coalesce(v_item.from_bag, true), v_item.item_group);
    v_inserted := v_inserted + 1;
  end loop;

  for v_element in select e.value from jsonb_array_elements(coalesce(p_change -> 'update', '[]')) e loop
    if jsonb_typeof(v_element) is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(v_element) k where k <> all (c_update_keys))
       or not v_element ? 'id' or not v_element ? 'name' then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    begin
      v_item := jsonb_populate_record(null::public.packing_items, v_element);
    exception when data_exception then
      raise exception 'invalid_change' using errcode = '22023';
    end;
    update public.packing_items i
    set name = v_item.name, quantity = v_item.quantity, per_day_quantity = v_item.per_day_quantity,
        item_group = case when v_element ? 'item_group' then v_item.item_group else i.item_group end
    where i.household_id = p_household_id and i.list_bag_id = v_list_bag_id and i.id = v_item.id
      and not i.packed;
    get diagnostics v_count = row_count;
    v_updated := v_updated + v_count;
  end loop;

  delete from public.packing_items i
  where i.household_id = p_household_id and i.list_bag_id = v_list_bag_id and i.id = any (v_ids)
    and not i.packed;
  get diagnostics v_deleted = row_count;

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'deleted', v_deleted);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- restore_packing_items (domain op of apply_changes): with the group
-- ---------------------------------------------------------------------------------------------

create or replace function private.restore_packing_items(p_household_id uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_keys constant text[] := array['id', 'list_bag_id', 'name', 'quantity', 'per_day_quantity', 'sort', 'packed',
                                  'packed_at', 'packed_by', 'pack_seq', 'bag_item_id', 'from_bag', 'item_group'];
  v_element jsonb;
  v_item public.packing_items;
  v_packed boolean;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'invalid_change' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'too_many_changes' using errcode = '22023';
  end if;

  for v_element in select e.value from jsonb_array_elements(p_items) e loop
    if jsonb_typeof(v_element) is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(v_element) k where k <> all (c_keys)) then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    begin
      v_item := jsonb_populate_record(null::public.packing_items, v_element);
    exception when data_exception then
      raise exception 'invalid_change' using errcode = '22023';
    end;
    if v_item.id is null or v_item.list_bag_id is null or v_item.name is null then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    v_packed := coalesce(v_item.packed, false);

    insert into public.packing_items
      (id, household_id, list_bag_id, name, quantity, per_day_quantity, sort, packed, packed_at, packed_by, pack_seq,
       bag_item_id, from_bag, item_group)
    values (
      v_item.id, p_household_id, v_item.list_bag_id, v_item.name, v_item.quantity, v_item.per_day_quantity,
      coalesce(v_item.sort, 0), v_packed,
      case when v_packed then least(coalesce(v_item.packed_at, now()), now()) end,
      case when v_packed then v_item.packed_by end,
      least(greatest(coalesce(v_item.pack_seq, 0), 0), 999000), v_item.bag_item_id, coalesce(v_item.from_bag, false),
      v_item.item_group);
  end loop;

  return jsonb_build_object('restored', jsonb_array_length(p_items));
end
$$;
