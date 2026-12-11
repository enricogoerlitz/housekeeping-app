-- Spec 0142 "Sport: Vorlagen und „Wie letztes Mal“". Additive (expand only): one new table, and
-- apply_changes and sync_pull with it. Released app versions ignore all of it.
--
-- * workout_templates: a Vorlage of the household (Entscheidung 1) with its exercises in the shape of
--   the training document (Entscheidung 2): checked by private.workout_exercises_valid, the same rule
--   as workouts.exercises, and at most 64 KiB like a training's text. Name 1..80 characters, not blank,
--   no control characters (the rule of a training's name); a known sport (private.is_sport_key).
-- * Every member reads, changes and deletes every template of her household. created_by is set by
--   the server on insert (like activities.created_by) and cleared when the person leaves (composite
--   foreign key, on delete set null); no update grant on created_by, sport_key or household_id
--   (Entscheidung 5).
-- * Written on the diff path through apply_changes (Entscheidung 3); "Rückgängig" re-inserts the row.
-- * apply_changes and sync_pull get the table in the definition that is live, instead of a new full
--   definition (the pattern of spec 0146): parallel specs on feat/sport and develop redefine both,
--   and whichever lands first, every list survives. Each step is idempotent.

-- ---------------------------------------------------------------------------------------------
-- workout_templates
-- ---------------------------------------------------------------------------------------------

create table public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid,
  name text not null constraint workout_templates_name_valid
    check (btrim(name) <> '' and char_length(name) <= 80 and name !~ '[[:cntrl:]]'),
  sport_key text not null constraint workout_templates_sport_key_valid check (private.is_sport_key(sport_key)),
  exercises jsonb not null default '[]'::jsonb constraint workout_templates_exercises_valid
    -- The cheap size limit first, so a huge document is refused before the walk through it.
    check (octet_length(exercises::text) <= 65536 and private.workout_exercises_valid(exercises)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workout_templates_household_id_id_key unique (household_id, id),
  constraint workout_templates_created_by_fkey foreign key (household_id, created_by)
    references public.household_members (household_id, profile_id) on delete set null (created_by)
);

create index workout_templates_household_id_updated_at_idx on public.workout_templates (household_id, updated_at);
-- The member's leaving (foreign key).
create index workout_templates_created_by_idx on public.workout_templates (household_id, created_by);

-- Before insert: the creator is the signed-in caller, whatever the client sent. Without a user
-- (seed, maintenance as postgres) the given value stays.
create function private.workout_templates_set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end
$$;

create trigger workout_templates_set_created_by before insert on public.workout_templates
  for each row execute function private.workout_templates_set_created_by();

alter table public.workout_templates enable row level security;
grant select, delete on public.workout_templates to authenticated;
grant insert (id, household_id, name, sport_key, exercises, created_by) on public.workout_templates to authenticated;
grant update (name, exercises) on public.workout_templates to authenticated;
create policy workout_templates_select on public.workout_templates for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy workout_templates_insert on public.workout_templates for insert to authenticated
  with check (household_id in (select private.my_household_ids()));
create policy workout_templates_update on public.workout_templates for update to authenticated
  using (household_id in (select private.my_household_ids()))
  with check (household_id in (select private.my_household_ids()));
create policy workout_templates_delete on public.workout_templates for delete to authenticated
  using (household_id in (select private.my_household_ids()));
select private.attach_sync_triggers('public.workout_templates');

-- ---------------------------------------------------------------------------------------------
-- apply_changes: workout_templates in the allowlist (insert as granted, patch name and exercises)
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.apply_changes(uuid,jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '"activity_series":';
  v_entry constant text :=
    '"workout_templates": {"insert": ["id", "household_id", "name", "sport_key", "exercises", "created_by"],'
    || E'\n                          "patch":  ["name", "exercises"], "delete": true},\n    ';
begin
  if position('"workout_templates"' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'apply_changes: expected exactly one % in the allowlist', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_entry || v_marker);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: workout_templates after sport_goals
-- ---------------------------------------------------------------------------------------------

do $$
declare
  v_definition text := pg_catalog.pg_get_functiondef('public.sync_pull(jsonb)'::pg_catalog.regprocedure);
  v_marker constant text := '''sport_goals''';
begin
  if position('''workout_templates''' in v_definition) > 0 then
    return;
  end if;
  if (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_marker, '')))
     / pg_catalog.length(v_marker) <> 1 then
    raise exception 'sync_pull: expected exactly one % in the table list', v_marker;
  end if;
  execute pg_catalog.replace(v_definition, v_marker, v_marker || ', ''workout_templates''');
end
$$;
