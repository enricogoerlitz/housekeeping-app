-- Spec 0153 — "je Tag" in quarter steps, rounded up.
--
-- * packing_items.per_day_quantity and the quantity of a "je Tag" Packstück of a Reisetasche take
--   multiples of 0.25 from 0.25 to 99 (numeric(5,2)); a fixed quantity stays whole 1–99.
-- * The quantity of a "je Tag" Packstück of a packing list is ceil(per day × days), at most 9999,
--   in packing_items_before_insert, packing_items_before_update and recalc_packing_quantities
--   (last defined in 20261123070918_schema_cleanup, unchanged apart from the rounding).
-- * packing_items.quantity becomes numeric(6,0): still whole, but an unrounded product such as 2.5
--   from the released app v2026.12.10 (which computes per day × days without rounding on the
--   device) is accepted and then overwritten by the trigger instead of failing the whole save
--   (spec 0153, decision 6). public.min_app_version() stays: no drop or rename, and the pipeline
--   cannot lock the latest published version anyway.
--
-- Only widening casts: smallint/integer → numeric keeps every existing value; the old checks
-- (1–99, 1–9999) imply the new ones, so no existing row becomes invalid. The tables are small; the
-- rewrite holds the lock for a moment. Grants, policies and sync triggers are unchanged; the
-- trigger on "update of quantity, per_day_quantity" is dropped and recreated because Postgres
-- refuses to change the type of a column named in a trigger's column list.

drop trigger packing_items_before_update on public.packing_items;

alter table public.packing_items
  drop constraint packing_items_per_day_quantity_valid,
  alter column per_day_quantity type numeric(5,2),
  alter column quantity type numeric(6,0),
  add constraint packing_items_per_day_quantity_valid
    check (per_day_quantity between 0.25 and 99 and per_day_quantity * 4 = trunc(per_day_quantity * 4));

alter table public.packing_bag_items
  drop constraint packing_bag_items_quantity_valid,
  alter column quantity type numeric(5,2),
  add constraint packing_bag_items_quantity_valid
    check (quantity between 0.25 and 99 and quantity * 4 = trunc(quantity * 4)
           and (per_day or quantity = trunc(quantity)));

create or replace function private.packing_items_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_days integer;
begin
  if current_user = 'authenticated' then
    new.packed := false;
    new.packed_at := null;
    new.packed_by := null;
    new.pack_seq := 0;
  end if;
  if new.per_day_quantity is not null then
    select t.to_on - t.from_on + 1 into v_days
    from public.packing_list_bags b
    join public.trips t on t.household_id = b.household_id and t.id = b.trip_id
    where b.household_id = new.household_id and b.id = new.list_bag_id;
    if v_days is not null then
      new.quantity := least(ceil(new.per_day_quantity * v_days), 9999);
    end if;
  end if;
  return new;
end
$$;

create or replace function private.recalc_packing_quantities(p_household_id uuid, p_trip_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.packing_items i
  set quantity = least(ceil(i.per_day_quantity * (t.to_on - t.from_on + 1)), 9999)
  from public.packing_list_bags b
  join public.trips t on t.household_id = b.household_id and t.id = b.trip_id
  where b.household_id = p_household_id and b.trip_id = p_trip_id
    and i.household_id = b.household_id and i.list_bag_id = b.id
    and i.per_day_quantity is not null and not i.packed
    and i.quantity is distinct from least(ceil(i.per_day_quantity * (t.to_on - t.from_on + 1)), 9999);
$$;

create or replace function private.packing_items_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_days integer;
begin
  if new.per_day_quantity is not null then
    select t.to_on - t.from_on + 1 into v_days
    from public.packing_list_bags b
    join public.trips t on t.household_id = b.household_id and t.id = b.trip_id
    where b.household_id = new.household_id and b.id = new.list_bag_id;
    if v_days is not null then
      new.quantity := least(ceil(new.per_day_quantity * v_days), 9999);
    end if;
  end if;
  return new;
end
$$;

create trigger packing_items_before_update before update of quantity, per_day_quantity on public.packing_items
  for each row execute function private.packing_items_before_update();
