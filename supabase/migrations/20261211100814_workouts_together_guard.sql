-- Spec 0143, security review: the group and the origin of a training hold the same rules on every
-- write, through save_workout and straight into the table (members have column grants, ADR-0011).
--
-- * group_id follows the uuid rule of WorkoutSchema (z.uuid: RFC variant, versions 1-8, or the nil
--   and max uuid). Postgres takes any uuid; one the app refuses would make the training unchangeable
--   on every device. Refused as invalid_workout, like save_workout's own checks.
-- * copied_from_id written straight into the table becomes none unless it is a training of the
--   same household (Entscheidung 3, as save_workout does). The trigger runs as the caller, so RLS
--   applies and nothing about other households can be probed.
--
-- guard_workout is replaced in place (same signature, otherwise unchanged from 20261211105946).
-- Additive: every stored row stays valid (group ids come from the app, which writes RFC uuids).

create or replace function private.guard_workout()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c_uuid constant text :=
    '^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
    '|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$';
begin
  -- Spec 0140, Entscheidung 2: a plan up to a year ahead (the UTC day + 366), else at most tomorrow.
  if new.date > (now() at time zone 'UTC')::date + 1 + 365 * (new.status = 'planned')::integer
     or new.started_at > now() + interval '1 day'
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
  if tg_op = 'INSERT'
     or row(new.sport_key, new.name, new.date, new.status, new.started_at, new.duration_s, new.note,
            new.capture, new.exercises, new.edited_at, new.track, new.routes)
        is distinct from row(old.sport_key, old.name, old.date, old.status, old.started_at, old.duration_s,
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
