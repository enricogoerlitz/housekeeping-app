-- Spec 0191 "Zwei Geräte: keine Geister, kein stilles Überschreiben". Additive (expand only): two
-- nullable member columns, set by the server only. Older app versions ignore both.
--
-- * meal_plan_entries.updated_by: who planned or changed the entry last, so "Rückgängig" and the
--   open window can say "Inzwischen von Nadja geändert" (REQ-003, REQ-004) and a second planner of
--   the same dish reads "(von Nadja)" (REQ-005). Set by a trigger for a direct statement of a
--   member of the row's household; a follow-up statement of another trigger (e.g. a cascade when
--   a member leaves) keeps it. No grant: a client can neither send nor change it.
-- * shopping_runs.started_by: who started the Einkaufsgang, so the banner names her before the
--   first check (REQ-007). The default takes the caller of start_shopping_run, which checks the
--   membership first.
-- Both reference the household's members and become null when she leaves (like checked_by).

alter table public.meal_plan_entries add column updated_by uuid;
alter table public.meal_plan_entries add constraint meal_plan_entries_updated_by_fkey
  foreign key (household_id, updated_by)
  references public.household_members (household_id, profile_id) on delete set null (updated_by);
create index meal_plan_entries_household_id_updated_by_idx
  on public.meal_plan_entries (household_id, updated_by);

create function private.stamp_plan_entry_editor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() = 1
     and exists (select 1 from public.household_members m
                 where m.household_id = new.household_id and m.profile_id = (select auth.uid())) then
    new.updated_by := (select auth.uid());
  end if;
  return new;
end
$$;
revoke all on function private.stamp_plan_entry_editor() from public, anon, authenticated;

create trigger meal_plan_entries_stamp_editor before insert or update
  on public.meal_plan_entries
  for each row execute function private.stamp_plan_entry_editor();

alter table public.shopping_runs add column started_by uuid default auth.uid();
alter table public.shopping_runs add constraint shopping_runs_started_by_fkey
  foreign key (household_id, started_by)
  references public.household_members (household_id, profile_id) on delete set null (started_by);
create index shopping_runs_household_id_started_by_idx
  on public.shopping_runs (household_id, started_by);
