-- contract: activity_series.notes entfällt, jede Notiz steht am Termin (Spec 0162, Entscheidung 4); min_app_version: 2026.12.14
-- Spec 0162 "Notiz je Serientermin", contract step after v2026.12.14 (expand and migrate were
-- 20261220194502_activity_series_notes_per_occurrence).
--
-- * Since v2026.12.14 the app neither reads nor writes activity_series.notes. Older versions still
--   could; the minimum version rises to 2026.12.14 (published 20.12.2026, ADR-0015), so below it
--   the app stops writing.
-- * A series Notiz written by an older version after the move gets moved once more to its next (or
--   last) Termin, with the same helper as before.
-- * Never a silent loss: if any series still holds a Notiz after that (a series without any
--   Termin, or a Termin that has its own Notiz already), the migration stops and the release with
--   it. Production had none on 21.12.2026.
-- * The move helpers go, then the column (its check goes with it), then the column leaves the
--   apply_changes allowlist of the live definition (patched in place like 20261212090000).

select private.move_series_notes();

do $$
declare
  v_left int := (select pg_catalog.count(*) from public.activity_series where notes is not null);
begin
  if v_left > 0 then
    raise exception 'contract_series_notes: % series still hold a Notiz; move them to a Termin first', v_left;
  end if;
end
$$;

drop function private.move_series_notes(date);
drop function private.series_note_day(public.activity_series, date);
drop function private.series_rule_matches(jsonb, date, date);

alter table public.activity_series drop column notes;

-- Patch the live definition instead of a full copy, so later allowlist entries stay.
do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.apply_changes(uuid,jsonb)'::pg_catalog.regprocedure);
  v_pattern constant text := '"note", "notes",(\s*)"eater_ids"';
  v_found int := (select pg_catalog.count(*) from pg_catalog.regexp_matches(v_definition, v_pattern, 'g'));
begin
  if v_found <> 2 then
    raise exception 'apply_changes: expected activity_series "notes" twice (insert, patch), found %', v_found;
  end if;
  execute pg_catalog.regexp_replace(v_definition, v_pattern, '"note",\1"eater_ids"', 'g');
end
$$;

create or replace function public.min_app_version()
returns text
language sql
stable
set search_path = ''
as $$
  select '2026.12.14'::text
$$;
