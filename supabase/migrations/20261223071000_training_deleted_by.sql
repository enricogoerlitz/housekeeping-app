-- Spec 0230 "Sport: gemeinsam ohne Doppel", REQ-005: the other device says who deleted a training.
-- Additive: no signature, policy or grant changes; app versions before this drop the new key.
-- * deleted_records.deleted_by: the member who deleted a training, only for `workouts`. An id, gone
--   with the tombstone after 30 days, and cleared as soon as she leaves the household (also with
--   her account, delete_account takes every membership away).
-- * sync_pull: the tombstones of trainings carry it as `deletedBy`.
-- Every statement may run twice.

alter table public.deleted_records add column if not exists deleted_by uuid;

create or replace function private.record_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(old);
  v_record_id text;
begin
  if tg_nargs = 0 then
    v_record_id := v_row ->> 'id';
  else
    select string_agg(v_row ->> col, ':' order by ord)
    into v_record_id
    from unnest(tg_argv) with ordinality as k (col, ord);
  end if;

  insert into public.deleted_records (household_id, table_name, record_id, deleted_by)
  values ((v_row ->> 'household_id')::uuid, tg_table_name, v_record_id,
          case when tg_table_name = 'workouts' then (select auth.uid()) end);
  return null;
end
$$;

create or replace function private.forget_deleted_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.deleted_records d
  set deleted_by = null
  where d.household_id = old.household_id and d.deleted_by = old.profile_id;
  return null;
end
$$;

drop trigger if exists household_members_forget_deleted_by on public.household_members;
create trigger household_members_forget_deleted_by after delete on public.household_members
  for each row execute function private.forget_deleted_by();

-- sync_pull: otherwise the live definition
do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.sync_pull(jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '''deletedAt'', d.deleted_at)';
  v_added constant text := ' || case when d.deleted_by is null then ''{}''::jsonb '
    'else jsonb_build_object(''deletedBy'', d.deleted_by) end';
begin
  if position('''deletedBy''' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'sync_pull: expected exactly one % in the tombstones', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_marker || v_added);
end
$$;
