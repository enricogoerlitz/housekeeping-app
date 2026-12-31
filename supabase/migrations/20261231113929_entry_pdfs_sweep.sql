-- Spec 0238, security check: the sweep and "Rückgängig" of PDFs at calendar entries.

-- As in 20261231112246, and it keeps the file of a PDF removed less than a day ago: its row is gone,
-- but "Rückgängig" attaches the same file again (AC-013). The file itself may be months old.
create or replace function private.document_orphans(p_now timestamptz)
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'household-documents'
    and private.document_household_id(o.name) is not null
    and o.created_at < p_now - interval '1 day'
    and not exists (
      select 1 from public.meal_plan_entry_files f
      where f.household_id = private.document_household_id(o.name)
        and private.entry_file_path(f.household_id, f.entry_id, f.id) = o.name)
    and not exists (
      select 1 from private.deletions d
      cross join lateral jsonb_array_elements(d.snapshot -> 'files') x
      where d.household_id = private.document_household_id(o.name) and d.kind = 'entry_files'
        and private.entry_file_path(d.household_id, d.target_id, (x ->> 'id')::uuid) = o.name)
    and not exists (
      select 1 from public.deleted_records r
      where r.household_id = private.document_household_id(o.name)
        and r.table_name = 'meal_plan_entry_files'
        and r.deleted_at > p_now - interval '1 day'
        and r.record_id = split_part(split_part(o.name, '/', 4), '.', 1))
  order by o.created_at, o.name
  limit 500
$$;

-- As in 20261231112246, but an id that is taken meanwhile costs only this PDF, not the whole entry
-- (or recipe) that comes back (AC-014).
create or replace function private.meal_plan_entries_restore_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
begin
  delete from private.deletions d
  where d.household_id = new.household_id and d.kind = 'entry_files' and d.target_id = new.id
    and d.deleted_by = auth.uid() and d.deleted_at > now() - interval '1 hour'
  returning d.snapshot into v_snapshot;
  if not found then
    return null;
  end if;
  insert into public.meal_plan_entry_files (id, household_id, entry_id, name, size_bytes)
  select x.id, new.household_id, new.id, x.name, x.size_bytes
  from jsonb_to_recordset(v_snapshot -> 'files') x (id uuid, name text, size_bytes integer)
  where exists (select 1 from storage.objects o
                where o.bucket_id = 'household-documents'
                  and o.name = private.entry_file_path(new.household_id, new.id, x.id))
  on conflict do nothing;
  return null;
end
$$;
