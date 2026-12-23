-- Spec 0229 "Sport: Training und Termin gehören zusammen": a planned training stands on the day of
-- its Termin, whoever moves the Termin and from where (Zuhause, Sport, dragging, the KI-Agent, an app
-- version before this). Additive (30-database): no column, table, policy, grant or signature changes.
--
-- * meal_plan_entries.date and activity_series_exceptions (a single Termin of a series moved, moved
--   again or put back) take the planned trainings at them along. A done training (status 'done', the
--   whole document, also its open sets) keeps its day and its link.
-- * A training taken along counts as changed: edited_at rises by a microsecond, so a device with
--   waiting changes hears `stale` and merges (spec 0223) instead of writing the old day back; no
--   more than that, so its own changes stay later than the stored ones.
-- * guard_workout says the same when a planned training is written with another day than its Termin
--   has: planned offline before the Termin moved, or a whole document from before.
-- * Deleting an entry clears the links (20261211100806). private.deletions keeps the ids of its
--   trainings; the person who deleted it gets them linked again when the entry comes back with its
--   id within an hour ("Rückgängig", as for the ratings of 20261223062000).
-- * delete_planned_workout deletes a training only while it is planned: for the plans that go with
--   their Termin ("Termin und Trainings entfernen"), so a deletion that waited, or one from a device
--   that has not heard of it yet, never takes what somebody has done. delete_workout stays as it is.
-- * A day no training may have (more than a year ahead: today in UTC + 366, guard_workout) is skipped: moving the Termin
--   must never fail because of a training.

-- ---------------------------------------------------------------------------------------------
-- Every write of a training (otherwise unchanged from 20261211144310)
-- ---------------------------------------------------------------------------------------------

create or replace function private.guard_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c_uuid constant text :=
    '^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
    '|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$';
  v_termin_day date;
  v_in_series boolean;
begin
  if new.date > (now() at time zone 'UTC')::date + 1 + 365
     -- Spec 0143: the uuid rule of the app's schema (uuid text is always lower case).
     or new.group_id::text !~ c_uuid then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;
  -- Spec 0143, Entscheidung 3: an origin that is no training of this household becomes none (its own
  -- id stays, so the check workouts_not_own_copy refuses it).
  if new.copied_from_id is not null
     and new.copied_from_id <> new.id
     and (tg_op = 'INSERT' or new.copied_from_id is distinct from old.copied_from_id)
     and not exists (
       select 1 from public.workouts c
       where c.household_id = new.household_id and c.id = new.copied_from_id
     ) then
    new.copied_from_id := null;
  end if;
  if new.series_id is null then
    new.occurrence_date := null;
  end if;
  -- Spec 0229, AC-007: a planned training stands on the day of its Termin.
  if new.status = 'planned' and new.member_id is not null
     and (tg_op = 'INSERT'
          or row(new.status, new.date, new.plan_entry_id, new.series_id, new.occurrence_date)
             is distinct from row(old.status, old.date, old.plan_entry_id, old.series_id, old.occurrence_date)) then
    if new.plan_entry_id is not null then
      -- Waits for a Termin being moved right now, so neither misses the other.
      select e.date into v_termin_day from public.meal_plan_entries e
      where e.household_id = new.household_id and e.id = new.plan_entry_id
      for share;
    elsif new.series_id is not null then
      -- As above; series_exceptions_move_trainings takes the same row.
      perform 1 from public.activity_series s
      where s.household_id = new.household_id and s.id = new.series_id
        and new.occurrence_date between s.starts_on and coalesce(s.ends_on, 'infinity')
      for share;
      v_in_series := found;
      select x.moved_to into v_termin_day from public.activity_series_exceptions x
      where x.household_id = new.household_id and x.series_id = new.series_id and x.on_date = new.occurrence_date;
      -- A series that ended before gives the plan no day any more (AC-036).
      if not found and v_in_series then
        v_termin_day := new.occurrence_date;
      end if;
    end if;
    -- No day: a Termin without one ("vorgemerkt") or a cancelled one; the training keeps its own.
    if v_termin_day <> new.date and v_termin_day <= (now() at time zone 'UTC')::date + 366 then
      new.date := v_termin_day;
      new.edited_at := new.edited_at + interval '1 microsecond';
    end if;
  end if;
  if tg_op = 'INSERT'
     or row(new.sport_key, new.name, new.date, new.status, new.duration_s, new.note,
            new.capture, new.exercises, new.edited_at, new.track, new.routes)
        is distinct from row(old.sport_key, old.name, old.date, old.status, old.duration_s,
            old.note, old.capture, old.exercises, old.edited_at, old.track, old.routes)
     or (new.member_id is not null and new.member_id is distinct from old.member_id)
     or (new.plan_entry_id is not null and new.plan_entry_id is distinct from old.plan_entry_id)
     -- Spec 0143, AC-006: joining a group (or getting an origin) is a change of the training.
     or new.group_id is distinct from old.group_id
     or new.copied_from_id is distinct from old.copied_from_id
     or (new.series_id is not null
         and row(new.series_id, new.occurrence_date) is distinct from row(old.series_id, old.occurrence_date)) then
    new.updated_by := (select auth.uid());
  end if;
  new.edited_at := least(new.edited_at, now());
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- The Termin moves
-- ---------------------------------------------------------------------------------------------

-- With the rights of the person who moves it: members may change every training of the household.
create function private.meal_plan_entries_move_trainings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.workouts w
  set date = new.date, edited_at = w.edited_at + interval '1 microsecond'
  where w.household_id = new.household_id and w.plan_entry_id = new.id
    and w.status = 'planned' and w.date <> new.date and new.date <= (now() at time zone 'UTC')::date + 366;
  return null;
end
$$;

create function private.series_exceptions_move_trainings()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_exception public.activity_series_exceptions := case when tg_op = 'DELETE' then old else new end;
  -- Put back: the day of the rule again. Cancelled (no day): the trainings stay where they are.
  v_day date := case when tg_op = 'DELETE' then old.on_date else new.moved_to end;
begin
  if v_day is null then
    return null;
  end if;
  -- Waits for a training being saved at the Termin right now (guard_workout).
  perform 1 from public.activity_series s
  where s.household_id = v_exception.household_id and s.id = v_exception.series_id
    and (tg_op <> 'DELETE' or old.on_date between s.starts_on and coalesce(s.ends_on, 'infinity'))
  for no key update;
  -- Not when the exception goes with its series, or with the end of it ("Einmalig" at an earlier
  -- Termin, AC-036): then there is no Termin to go back to.
  if not found then
    return null;
  end if;
  update public.workouts w
  set date = v_day, edited_at = w.edited_at + interval '1 microsecond'
  where w.household_id = v_exception.household_id and w.series_id = v_exception.series_id
    and w.occurrence_date = v_exception.on_date
    and w.status = 'planned' and w.date <> v_day and v_day <= (now() at time zone 'UTC')::date + 366;
  return null;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- The Termin goes and comes back
-- ---------------------------------------------------------------------------------------------

alter table private.deletions
  drop constraint deletions_kind_known,
  add constraint deletions_kind_known
    check (kind in ('recipe', 'restaurant', 'activity', 'chore', 'visit', 'trip', 'trainings'));

create function private.meal_plan_entries_keep_trainings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trainings jsonb;
begin
  -- An older snapshot never links what no longer hung at the entry.
  delete from private.deletions d
  where d.household_id = old.household_id and d.kind = 'trainings' and d.target_id = old.id;
  select jsonb_agg(jsonb_build_object('id', w.id, 'date', w.date)) into v_trainings
  from public.workouts w
  where w.household_id = old.household_id and w.plan_entry_id = old.id;

  -- Not while the household itself goes, and only for a person who can undo it.
  if v_trainings is not null
     and exists (select 1 from public.households h where h.id = old.household_id)
     and exists (select 1 from public.household_members m
                 where m.household_id = old.household_id and m.profile_id = auth.uid()) then
    insert into private.deletions (household_id, kind, target_id, deleted_by, snapshot)
    values (old.household_id, 'trainings', old.id, auth.uid(), jsonb_build_object('trainings', v_trainings));
  end if;
  return old;
end
$$;

create function private.meal_plan_entries_restore_trainings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
begin
  delete from private.deletions d
  where d.household_id = new.household_id and d.kind = 'trainings' and d.target_id = new.id
    and d.deleted_by = auth.uid() and d.deleted_at > now() - interval '1 hour'
  returning d.snapshot into v_snapshot;
  if not found then
    return null;
  end if;
  -- A training that got another Termin or another day meanwhile keeps it (AC-016, AC-037).
  update public.workouts w
  set plan_entry_id = new.id, edited_at = w.edited_at + interval '1 microsecond'
  from jsonb_to_recordset(v_snapshot -> 'trainings') x (id uuid, date date)
  where w.household_id = new.household_id and w.id = x.id and w.date = x.date
    and w.plan_entry_id is null and w.series_id is null;
  return null;
end
$$;

revoke all on function private.meal_plan_entries_move_trainings() from public, anon, authenticated;
revoke all on function private.series_exceptions_move_trainings() from public, anon, authenticated;
revoke all on function private.meal_plan_entries_keep_trainings() from public, anon, authenticated;
revoke all on function private.meal_plan_entries_restore_trainings() from public, anon, authenticated;

create trigger meal_plan_entries_move_trainings after update of date on public.meal_plan_entries
  for each row when (new.date is not null and new.date is distinct from old.date)
  execute function private.meal_plan_entries_move_trainings();
create trigger meal_plan_entries_keep_trainings before delete on public.meal_plan_entries
  for each row execute function private.meal_plan_entries_keep_trainings();
create trigger meal_plan_entries_restore_trainings after insert on public.meal_plan_entries
  for each row execute function private.meal_plan_entries_restore_trainings();
create trigger activity_series_exceptions_move_trainings
  after insert or delete or update of moved_to on public.activity_series_exceptions
  for each row execute function private.series_exceptions_move_trainings();

-- ---------------------------------------------------------------------------------------------
-- Deleting only what is still planned (AC-034)
-- ---------------------------------------------------------------------------------------------

-- 'deleted' (also when it is gone already), or 'kept' when somebody has trained it. The condition is
-- in the delete itself, so nobody saves in between. Refusals as in delete_workout.
create function public.delete_planned_workout(p_household_id uuid, p_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'invalid_workout' using errcode = '22023';
  end if;

  delete from public.workouts w
  where w.id = p_id and w.household_id = p_household_id and w.status = 'planned';
  if not found and exists (
    select 1 from public.workouts w where w.id = p_id and w.household_id = p_household_id
  ) then
    return 'kept';
  end if;
  return 'deleted';
end
$$;

revoke all on function public.delete_planned_workout(uuid, uuid) from public, anon;
grant execute on function public.delete_planned_workout(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Plans whose Termin moved before this migration (AC-008); guard_workout finds the day
-- ---------------------------------------------------------------------------------------------

update public.workouts w
set date = e.date, edited_at = w.edited_at + interval '1 microsecond'
from public.meal_plan_entries e
where e.household_id = w.household_id and e.id = w.plan_entry_id
  and w.status = 'planned' and w.member_id is not null and w.date <> e.date and e.date <= (now() at time zone 'UTC')::date + 366;

update public.workouts w
set date = x.moved_to, edited_at = w.edited_at + interval '1 microsecond'
from public.activity_series_exceptions x
where x.household_id = w.household_id and x.series_id = w.series_id and x.on_date = w.occurrence_date
  and x.moved_to is not null and w.status = 'planned' and w.member_id is not null and w.date <> x.moved_to
  and x.moved_to <= (now() at time zone 'UTC')::date + 366;
