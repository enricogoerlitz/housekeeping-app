-- Spec 0130 "Sport: Katalog mit Sportarten, Übungen, Geräten und Personenfarbe". Additive only
-- (expand): three new tables, two new columns with defaults, one new RPC, new definitions of
-- apply_changes, restore_activity and sync_pull. Released app versions ignore all of it.
--
-- * sport_types ("Sportart", REQ-001): the 18 Sportarten per household with the stable keys of
--   SPORT_TYPES (packages/core/src/sport-types.ts). Read only for members (Entscheidung 1): only a
--   select grant, so the keys stay those of workouts.sport_key (its check private.is_sport_key
--   stays) and entries still waiting in offline queues stay valid.
-- * equipment ("Trainingsgerät") and exercises ("Übung", REQ-002 to REQ-004): the catalogue,
--   written directly through apply_changes like activity_kinds. name_key is normalizeText of the
--   name, computed by the client, unique per household and table (Entscheidung 8). An exercise's
--   device is a composite foreign key into the same household; deleting the device clears only
--   equipment_id (on delete set null (equipment_id)), an update that moves updated_at, so every
--   device gets the exercise again (AC-017). Trainings hold their exercises as a copy in their
--   document (workouts.exercises, name and an optional exerciseId) and are never touched (REQ-005).
-- * The Startkatalog (REQ-002, Entscheidung 4): private.seed_sport_catalog, idempotent (on conflict
--   do nothing), by a trigger on households for new ones and once here for every existing one.
--   Its three JSON lists equal starterSportCatalogRows() in packages/api/src/starter/sport-catalog.ts
--   (sport-catalog.test.ts). Later additions come as a new migration with new names only
--   (Entscheidung 10).
-- * activities.sport_keys (REQ-006, Entscheidung 2): the Sportarten of an activity, known keys
--   only, none twice; written through apply_changes; restore_activity takes them from the snapshot
--   (to_jsonb of the row, so delete_activity needs no change).
-- * household_members.sport_color (REQ-007, Entscheidungen 11 and 12): the Personenfarbe; null is
--   "Standard by order". Members have no update grant on household_members (the owner order by
--   created_at must not move), so only set_sport_color writes it: security definer, the caller's
--   own row and only this column.

-- ---------------------------------------------------------------------------------------------
-- Rules shared by the check constraints (granted: the checks run as the writing role)
-- ---------------------------------------------------------------------------------------------

-- The symbols of SPORT_TYPES.
create function private.is_sport_icon(p_icon text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_icon = any (array[
    'dumbbell', 'heart-pulse', 'flame', 'square', 'person-standing', 'footprints', 'bike', 'waves', 'mountain',
    'trees', 'mountain-snow', 'circle-dot', 'feather', 'flower', 'users', 'sparkles'])
$$;

-- BODY_PARTS, EQUIPMENT_KINDS and EXERCISE_LOG_TYPES of packages/core/src/sport-catalog.ts.
create function private.is_body_part(p_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_key = any (array['chest', 'back', 'shoulders', 'arms', 'core', 'legs', 'full_body', 'cardio'])
$$;

create function private.is_equipment_kind(p_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_key = any (array['machine_legs', 'machine_back', 'machine_chest', 'machine_upper', 'machine_core',
    'cable', 'free_weights', 'cardio', 'small', 'climbing'])
$$;

create function private.is_exercise_log_type(p_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_key = any (array['weight_reps', 'reps', 'time', 'distance_time', 'attempts'])
$$;

-- A name of the catalogue: not blank, at most 60 characters, no control characters.
create function private.catalog_name_valid(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(btrim(p_name) <> '' and char_length(p_name) <= 60 and p_name !~ '[[:cntrl:]]', false)
$$;

-- At most 8 Körperteile, each known and once.
create function private.body_parts_valid(p_parts text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(cardinality(p_parts) <= 8
    and array_position(p_parts, null) is null
    and (select coalesce(bool_and(private.is_body_part(x)), true) and count(distinct x) = count(x)
         from unnest(p_parts) x), false)
$$;

-- At most 20 aliases of 1..40 characters, not blank, no control characters, none twice (ignoring case).
create function private.aliases_valid(p_aliases text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(cardinality(p_aliases) <= 20
    and array_position(p_aliases, null) is null
    and (select coalesce(bool_and(btrim(a) <> '' and char_length(a) <= 40 and a !~ '[[:cntrl:]]'), true)
                and count(distinct lower(a)) = count(a)
         from unnest(p_aliases) a), false)
$$;

-- The Sportarten of an activity: known keys, each once (so at most 18).
create function private.sport_keys_valid(p_keys text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_position(p_keys, null) is null
    and (select coalesce(bool_and(private.is_sport_key(k)), true) and count(distinct k) = count(k)
         from unnest(p_keys) k), false)
$$;

-- SPORT_COLORS of packages/core/src/sport-colors.ts.
create function private.is_sport_color(p_color text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_color = any (array['lime', 'blue', 'orange', 'pink', 'violet', 'cyan'])
$$;

grant execute on function private.is_sport_icon(text), private.is_body_part(text), private.is_equipment_kind(text),
  private.is_exercise_log_type(text), private.catalog_name_valid(text), private.body_parts_valid(text[]),
  private.aliases_valid(text[]), private.sport_keys_valid(text[]), private.is_sport_color(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- sport_types (REQ-001)
-- ---------------------------------------------------------------------------------------------

create table public.sport_types (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  key text not null constraint sport_types_key_known check (private.is_sport_key(key)),
  name text not null
    constraint sport_types_name_valid check (btrim(name) <> '' and char_length(name) <= 40 and name !~ '[[:cntrl:]]'),
  icon text not null constraint sport_types_icon_valid check (private.is_sport_icon(icon)),
  log_form text not null
    constraint sport_types_log_form_valid check (log_form in ('exercises', 'distance', 'routes', 'simple')),
  sort integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sport_types_household_id_id_key unique (household_id, id),
  constraint sport_types_household_id_key_key unique (household_id, key)
);

create index sport_types_household_id_updated_at_idx on public.sport_types (household_id, updated_at);

-- Read only (Entscheidung 1): the policies of every household table, but only a select grant.
grant select on public.sport_types to authenticated;
select private.attach_household_policies('public.sport_types');
select private.attach_sync_triggers('public.sport_types');

-- ---------------------------------------------------------------------------------------------
-- equipment (REQ-004)
-- ---------------------------------------------------------------------------------------------

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null constraint equipment_name_valid check (private.catalog_name_valid(name)),
  name_key text not null
    constraint equipment_name_key_valid check (name_key <> '' and char_length(name_key) <= 120),
  aliases text[] not null default '{}' constraint equipment_aliases_valid check (private.aliases_valid(aliases)),
  kind text constraint equipment_kind_valid check (kind is null or private.is_equipment_kind(kind)),
  body_parts text[] not null default '{}'
    constraint equipment_body_parts_valid check (private.body_parts_valid(body_parts)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint equipment_household_id_id_key unique (household_id, id),
  constraint equipment_household_id_name_key_key unique (household_id, name_key)
);

create index equipment_household_id_updated_at_idx on public.equipment (household_id, updated_at);

grant select, delete on public.equipment to authenticated;
grant insert (id, household_id, name, name_key, aliases, kind, body_parts) on public.equipment to authenticated;
grant update (name, name_key, aliases, kind, body_parts) on public.equipment to authenticated;
select private.attach_household_policies('public.equipment');
select private.attach_sync_triggers('public.equipment');

-- ---------------------------------------------------------------------------------------------
-- exercises (REQ-003)
-- ---------------------------------------------------------------------------------------------

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null constraint exercises_name_valid check (private.catalog_name_valid(name)),
  name_key text not null
    constraint exercises_name_key_valid check (name_key <> '' and char_length(name_key) <= 120),
  aliases text[] not null default '{}' constraint exercises_aliases_valid check (private.aliases_valid(aliases)),
  body_parts text[] not null default '{}'
    constraint exercises_body_parts_valid check (private.body_parts_valid(body_parts)),
  log_type text not null constraint exercises_log_type_valid check (private.is_exercise_log_type(log_type)),
  equipment_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exercises_household_id_id_key unique (household_id, id),
  constraint exercises_household_id_name_key_key unique (household_id, name_key),
  constraint exercises_equipment_fkey foreign key (household_id, equipment_id)
    references public.equipment (household_id, id) on delete set null (equipment_id)
);

create index exercises_household_id_updated_at_idx on public.exercises (household_id, updated_at);
create index exercises_household_id_equipment_id_idx on public.exercises (household_id, equipment_id);

grant select, delete on public.exercises to authenticated;
grant insert (id, household_id, name, name_key, aliases, body_parts, log_type, equipment_id)
  on public.exercises to authenticated;
grant update (name, name_key, aliases, body_parts, log_type, equipment_id) on public.exercises to authenticated;
select private.attach_household_policies('public.exercises');
select private.attach_sync_triggers('public.exercises');

-- ---------------------------------------------------------------------------------------------
-- The Startkatalog (REQ-002)
-- ---------------------------------------------------------------------------------------------

-- Seeds the Sportarten, devices and exercises a household does not have yet (by key and name_key).
-- Runs as the inserting role: create_household is security definer, the seed and the tests run
-- as postgres. Not for members (revoked below).
create function private.seed_sport_catalog(p_household_id uuid)
returns void
language plpgsql
set search_path = ''
as $fn$
begin
  insert into public.sport_types (household_id, key, name, icon, log_form, sort)
  select p_household_id, x.key, x.name, x.icon, x.log_form, x.sort
  from jsonb_to_recordset($sport_types$
[
  {"key":"strength","name":"Krafttraining","icon":"dumbbell","log_form":"exercises","sort":1},
  {"key":"cardio","name":"Kardio (Geräte)","icon":"heart-pulse","log_form":"exercises","sort":2},
  {"key":"functional","name":"Functional","icon":"flame","log_form":"exercises","sort":3},
  {"key":"mat","name":"Matte / Core","icon":"square","log_form":"exercises","sort":4},
  {"key":"mobility","name":"Mobility","icon":"person-standing","log_form":"exercises","sort":5},
  {"key":"running","name":"Laufen","icon":"footprints","log_form":"distance","sort":6},
  {"key":"cycling","name":"Radfahren","icon":"bike","log_form":"distance","sort":7},
  {"key":"swimming","name":"Schwimmen","icon":"waves","log_form":"distance","sort":8},
  {"key":"hiking","name":"Wandern","icon":"mountain","log_form":"distance","sort":9},
  {"key":"walking","name":"Spaziergang","icon":"trees","log_form":"distance","sort":10},
  {"key":"bouldering","name":"Bouldern","icon":"mountain-snow","log_form":"routes","sort":11},
  {"key":"climbing","name":"Klettern","icon":"mountain-snow","log_form":"routes","sort":12},
  {"key":"tennis","name":"Tennis","icon":"circle-dot","log_form":"simple","sort":13},
  {"key":"table_tennis","name":"Tischtennis","icon":"circle-dot","log_form":"simple","sort":14},
  {"key":"badminton","name":"Badminton","icon":"feather","log_form":"simple","sort":15},
  {"key":"yoga","name":"Yoga","icon":"flower","log_form":"simple","sort":16},
  {"key":"class","name":"Kurs","icon":"users","log_form":"simple","sort":17},
  {"key":"other","name":"Sonstiges","icon":"sparkles","log_form":"simple","sort":18}
]
$sport_types$::jsonb) x (key text, name text, icon text, log_form text, sort integer)
  on conflict (household_id, key) do nothing;

  insert into public.equipment (household_id, name, name_key, kind, body_parts)
  select p_household_id, x.name, x.name_key, x.kind, x.body_parts
  from jsonb_to_recordset($equipment$
[
  {"name":"Beinpresse 45°","name_key":"beinpresse 45°","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Beinpresse horizontal","name_key":"beinpresse horizontal","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Hackenschmidt-Maschine","name_key":"hackenschmidt-maschine","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Beinstrecker","name_key":"beinstrecker","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Beinbeuger liegend","name_key":"beinbeuger liegend","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Beinbeuger sitzend","name_key":"beinbeuger sitzend","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Adduktorenmaschine","name_key":"adduktorenmaschine","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Abduktorenmaschine","name_key":"abduktorenmaschine","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Wadenmaschine stehend","name_key":"wadenmaschine stehend","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Wadenmaschine sitzend","name_key":"wadenmaschine sitzend","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Glute-Maschine","name_key":"glute-maschine","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Hip-Thrust-Maschine","name_key":"hip-thrust-maschine","kind":"machine_legs","body_parts":["legs"]},
  {"name":"Latzug","name_key":"latzug","kind":"machine_back","body_parts":["back"]},
  {"name":"Rudermaschine (Kraft)","name_key":"rudermaschine (kraft)","kind":"machine_back","body_parts":["back"]},
  {"name":"T-Bar-Rudern","name_key":"t-bar-rudern","kind":"machine_back","body_parts":["back"]},
  {"name":"Rückenstrecker-Maschine","name_key":"rueckenstrecker-maschine","kind":"machine_back","body_parts":["back"]},
  {"name":"Hyperextension-Bank","name_key":"hyperextension-bank","kind":"machine_back","body_parts":["back"]},
  {"name":"Klimmzug-/Dip-Station mit Unterstützung","name_key":"klimmzug-/dip-station mit unterstuetzung","kind":"machine_back","body_parts":["back"]},
  {"name":"Pullover-Maschine","name_key":"pullover-maschine","kind":"machine_back","body_parts":["back"]},
  {"name":"Brustpresse","name_key":"brustpresse","kind":"machine_chest","body_parts":["chest"]},
  {"name":"Schrägbank-Brustpresse","name_key":"schraegbank-brustpresse","kind":"machine_chest","body_parts":["chest"]},
  {"name":"Butterfly / Reverse Butterfly","name_key":"butterfly / reverse butterfly","kind":"machine_chest","body_parts":["chest"]},
  {"name":"Dip-Maschine","name_key":"dip-maschine","kind":"machine_chest","body_parts":["chest"]},
  {"name":"Schulterpresse","name_key":"schulterpresse","kind":"machine_upper","body_parts":["shoulders"]},
  {"name":"Seitheben-Maschine","name_key":"seitheben-maschine","kind":"machine_upper","body_parts":["shoulders"]},
  {"name":"Bizepsmaschine","name_key":"bizepsmaschine","kind":"machine_upper","body_parts":["arms"]},
  {"name":"Trizepsmaschine","name_key":"trizepsmaschine","kind":"machine_upper","body_parts":["arms"]},
  {"name":"Scott-Curl-Bank","name_key":"scott-curl-bank","kind":"machine_upper","body_parts":["arms"]},
  {"name":"Bauchmaschine (Crunch)","name_key":"bauchmaschine (crunch)","kind":"machine_core","body_parts":["core"]},
  {"name":"Rotationsmaschine","name_key":"rotationsmaschine","kind":"machine_core","body_parts":["core"]},
  {"name":"Sit-up-Bank","name_key":"sit-up-bank","kind":"machine_core","body_parts":["core"]},
  {"name":"Beinhebe-Station","name_key":"beinhebe-station","kind":"machine_core","body_parts":["core"]},
  {"name":"Kabelzug (Doppelturm)","name_key":"kabelzug (doppelturm)","kind":"cable","body_parts":[]},
  {"name":"Kabelzug einzeln","name_key":"kabelzug einzeln","kind":"cable","body_parts":[]},
  {"name":"Kabel-Crossover","name_key":"kabel-crossover","kind":"cable","body_parts":[]},
  {"name":"Langhantel","name_key":"langhantel","kind":"free_weights","body_parts":[]},
  {"name":"SZ-Stange","name_key":"sz-stange","kind":"free_weights","body_parts":[]},
  {"name":"Trap Bar","name_key":"trap bar","kind":"free_weights","body_parts":[]},
  {"name":"Kurzhanteln","name_key":"kurzhanteln","kind":"free_weights","body_parts":[]},
  {"name":"Kettlebell","name_key":"kettlebell","kind":"free_weights","body_parts":[]},
  {"name":"Flachbank","name_key":"flachbank","kind":"free_weights","body_parts":[]},
  {"name":"Schrägbank (verstellbar)","name_key":"schraegbank (verstellbar)","kind":"free_weights","body_parts":[]},
  {"name":"Power Rack","name_key":"power rack","kind":"free_weights","body_parts":[]},
  {"name":"Kniebeugenständer","name_key":"kniebeugenstaender","kind":"free_weights","body_parts":[]},
  {"name":"Multipresse (Smith-Maschine)","name_key":"multipresse (smith-maschine)","kind":"free_weights","body_parts":[]},
  {"name":"Landmine","name_key":"landmine","kind":"free_weights","body_parts":[]},
  {"name":"Laufband","name_key":"laufband","kind":"cardio","body_parts":["cardio"]},
  {"name":"Crosstrainer","name_key":"crosstrainer","kind":"cardio","body_parts":["cardio"]},
  {"name":"Fahrrad-Ergometer","name_key":"fahrrad-ergometer","kind":"cardio","body_parts":["cardio"]},
  {"name":"Liegeergometer","name_key":"liegeergometer","kind":"cardio","body_parts":["cardio"]},
  {"name":"Spinning-Rad","name_key":"spinning-rad","kind":"cardio","body_parts":["cardio"]},
  {"name":"Rudergerät","name_key":"rudergeraet","kind":"cardio","body_parts":["cardio"]},
  {"name":"Stepper","name_key":"stepper","kind":"cardio","body_parts":["cardio"]},
  {"name":"Treppensteiger","name_key":"treppensteiger","kind":"cardio","body_parts":["cardio"]},
  {"name":"Ski-Ergometer","name_key":"ski-ergometer","kind":"cardio","body_parts":["cardio"]},
  {"name":"Air Bike","name_key":"air bike","kind":"cardio","body_parts":["cardio"]},
  {"name":"Matte","name_key":"matte","kind":"small","body_parts":[]},
  {"name":"Gymnastikball","name_key":"gymnastikball","kind":"small","body_parts":[]},
  {"name":"Faszienrolle","name_key":"faszienrolle","kind":"small","body_parts":[]},
  {"name":"Widerstandsband","name_key":"widerstandsband","kind":"small","body_parts":[]},
  {"name":"Springseil","name_key":"springseil","kind":"small","body_parts":[]},
  {"name":"Schlingentrainer (TRX)","name_key":"schlingentrainer (trx)","kind":"small","body_parts":[]},
  {"name":"Medizinball","name_key":"medizinball","kind":"small","body_parts":[]},
  {"name":"Slam Ball","name_key":"slam ball","kind":"small","body_parts":[]},
  {"name":"Plyo-Box","name_key":"plyo-box","kind":"small","body_parts":[]},
  {"name":"Bauchroller","name_key":"bauchroller","kind":"small","body_parts":[]},
  {"name":"Klimmzugstange","name_key":"klimmzugstange","kind":"small","body_parts":[]},
  {"name":"Battle Rope","name_key":"battle rope","kind":"small","body_parts":[]},
  {"name":"Schlitten (Sled)","name_key":"schlitten (sled)","kind":"small","body_parts":[]},
  {"name":"Boulderwand","name_key":"boulderwand","kind":"climbing","body_parts":["full_body"]},
  {"name":"Kletterwand","name_key":"kletterwand","kind":"climbing","body_parts":["full_body"]},
  {"name":"Hangboard","name_key":"hangboard","kind":"climbing","body_parts":["arms"]}
]
$equipment$::jsonb) x (name text, name_key text, kind text, body_parts text[])
  on conflict (household_id, name_key) do nothing;

  insert into public.exercises (household_id, name, name_key, log_type, body_parts, aliases, equipment_id)
  select p_household_id, x.name, x.name_key, x.log_type, x.body_parts, x.aliases, q.id
  from jsonb_to_recordset($exercises$
[
  {"name":"Bankdrücken","name_key":"bankdruecken","log_type":"weight_reps","body_parts":["chest"],"aliases":["bank","bd","bench","bench press"],"equipment_key":"langhantel"},
  {"name":"Schrägbankdrücken","name_key":"schraegbankdruecken","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"langhantel"},
  {"name":"Negativbankdrücken","name_key":"negativbankdruecken","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"langhantel"},
  {"name":"Kurzhantel-Bankdrücken","name_key":"kurzhantel-bankdruecken","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Kurzhantel-Schrägbankdrücken","name_key":"kurzhantel-schraegbankdruecken","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Fliegende","name_key":"fliegende","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Butterfly","name_key":"butterfly","log_type":"weight_reps","body_parts":["chest"],"aliases":["fly","flys","pec deck"],"equipment_key":"butterfly / reverse butterfly"},
  {"name":"Brustpresse","name_key":"brustpresse","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"brustpresse"},
  {"name":"Kabel-Crossover","name_key":"kabel-crossover","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"kabel-crossover"},
  {"name":"Multipresse-Bankdrücken","name_key":"multipresse-bankdruecken","log_type":"weight_reps","body_parts":["chest"],"aliases":[],"equipment_key":"multipresse (smith-maschine)"},
  {"name":"Dips","name_key":"dips","log_type":"reps","body_parts":["chest"],"aliases":[],"equipment_key":null},
  {"name":"Liegestütze","name_key":"liegestuetze","log_type":"reps","body_parts":["chest"],"aliases":[],"equipment_key":null},
  {"name":"enge Liegestütze","name_key":"enge liegestuetze","log_type":"reps","body_parts":["chest"],"aliases":[],"equipment_key":null},
  {"name":"Kreuzheben","name_key":"kreuzheben","log_type":"weight_reps","body_parts":["back"],"aliases":["deadlift","dl","kh"],"equipment_key":"langhantel"},
  {"name":"Klimmzüge","name_key":"klimmzuege","log_type":"reps","body_parts":["back"],"aliases":[],"equipment_key":"klimmzugstange"},
  {"name":"Klimmzüge mit Unterstützung","name_key":"klimmzuege mit unterstuetzung","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"klimmzug-/dip-station mit unterstuetzung"},
  {"name":"Latzug breit","name_key":"latzug breit","log_type":"weight_reps","body_parts":["back"],"aliases":["lat","lat pulldown","latziehen"],"equipment_key":"latzug"},
  {"name":"Latzug eng","name_key":"latzug eng","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"latzug"},
  {"name":"Rudern vorgebeugt","name_key":"rudern vorgebeugt","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"langhantel"},
  {"name":"Kurzhantel-Rudern einarmig","name_key":"kurzhantel-rudern einarmig","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Rudern am Kabel","name_key":"rudern am kabel","log_type":"weight_reps","body_parts":["back"],"aliases":["rudern","cable row","seated row"],"equipment_key":null},
  {"name":"Rudern an der Maschine","name_key":"rudern an der maschine","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"rudermaschine (kraft)"},
  {"name":"T-Bar-Rudern","name_key":"t-bar-rudern","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"t-bar-rudern"},
  {"name":"Überzüge am Kabel","name_key":"ueberzuege am kabel","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":null},
  {"name":"Rückenstrecken","name_key":"rueckenstrecken","log_type":"reps","body_parts":["back"],"aliases":[],"equipment_key":"hyperextension-bank"},
  {"name":"Good Mornings","name_key":"good mornings","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"langhantel"},
  {"name":"Face Pulls","name_key":"face pulls","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"kabelzug (doppelturm)"},
  {"name":"Rudern am Schlingentrainer","name_key":"rudern am schlingentrainer","log_type":"reps","body_parts":["back"],"aliases":[],"equipment_key":"schlingentrainer (trx)"},
  {"name":"Shrugs","name_key":"shrugs","log_type":"weight_reps","body_parts":["back"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Schulterdrücken stehend","name_key":"schulterdruecken stehend","log_type":"weight_reps","body_parts":["shoulders"],"aliases":["schulter","sd","ohp","military"],"equipment_key":"langhantel"},
  {"name":"Kurzhantel-Schulterdrücken","name_key":"kurzhantel-schulterdruecken","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Arnold Press","name_key":"arnold press","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Schulterpresse","name_key":"schulterpresse","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":"schulterpresse"},
  {"name":"Seitheben","name_key":"seitheben","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Seitheben am Kabel","name_key":"seitheben am kabel","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":null},
  {"name":"Seitheben an der Maschine","name_key":"seitheben an der maschine","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":"seitheben-maschine"},
  {"name":"Frontheben","name_key":"frontheben","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":null},
  {"name":"Reverse Butterfly","name_key":"reverse butterfly","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":"butterfly / reverse butterfly"},
  {"name":"vorgebeugtes Seitheben","name_key":"vorgebeugtes seitheben","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":null},
  {"name":"aufrechtes Rudern","name_key":"aufrechtes rudern","log_type":"weight_reps","body_parts":["shoulders"],"aliases":[],"equipment_key":null},
  {"name":"Langhantel-Curls","name_key":"langhantel-curls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":"langhantel"},
  {"name":"SZ-Curls","name_key":"sz-curls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":"sz-stange"},
  {"name":"Kurzhantel-Curls","name_key":"kurzhantel-curls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Hammercurls","name_key":"hammercurls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Konzentrationscurls","name_key":"konzentrationscurls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Scottcurls","name_key":"scottcurls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":"scott-curl-bank"},
  {"name":"Kabelcurls","name_key":"kabelcurls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Bizepsmaschine","name_key":"bizepsmaschine","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":"bizepsmaschine"},
  {"name":"Trizepsdrücken am Kabel mit Seil","name_key":"trizepsdruecken am kabel mit seil","log_type":"weight_reps","body_parts":["arms"],"aliases":["trizeps","pushdown"],"equipment_key":null},
  {"name":"Trizepsdrücken am Kabel mit Stange","name_key":"trizepsdruecken am kabel mit stange","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"French Press","name_key":"french press","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":"sz-stange"},
  {"name":"Trizepsstrecken über Kopf","name_key":"trizepsstrecken ueber kopf","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Bankdips","name_key":"bankdips","log_type":"reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Kickbacks","name_key":"kickbacks","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Trizepsmaschine","name_key":"trizepsmaschine","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":"trizepsmaschine"},
  {"name":"enges Bankdrücken","name_key":"enges bankdruecken","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Unterarmcurls","name_key":"unterarmcurls","log_type":"weight_reps","body_parts":["arms"],"aliases":[],"equipment_key":null},
  {"name":"Farmer's Walk","name_key":"farmer's walk","log_type":"distance_time","body_parts":["arms"],"aliases":[],"equipment_key":"kurzhanteln"},
  {"name":"Kniebeuge","name_key":"kniebeuge","log_type":"weight_reps","body_parts":["legs"],"aliases":["squat","kb","kniebeugen"],"equipment_key":"langhantel"},
  {"name":"Frontkniebeuge","name_key":"frontkniebeuge","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Goblet Squat","name_key":"goblet squat","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"kettlebell"},
  {"name":"Beinpresse","name_key":"beinpresse","log_type":"weight_reps","body_parts":["legs"],"aliases":["presse","leg press"],"equipment_key":null},
  {"name":"Hackenschmidt-Kniebeuge","name_key":"hackenschmidt-kniebeuge","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"hackenschmidt-maschine"},
  {"name":"Ausfallschritte","name_key":"ausfallschritte","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Bulgarian Split Squat","name_key":"bulgarian split squat","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Step-ups","name_key":"step-ups","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"plyo-box"},
  {"name":"Beinstrecker","name_key":"beinstrecker","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"beinstrecker"},
  {"name":"Beinbeuger liegend","name_key":"beinbeuger liegend","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"beinbeuger liegend"},
  {"name":"Beinbeuger sitzend","name_key":"beinbeuger sitzend","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"beinbeuger sitzend"},
  {"name":"Rumänisches Kreuzheben","name_key":"rumaenisches kreuzheben","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Sumo-Kreuzheben","name_key":"sumo-kreuzheben","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Hip Thrust","name_key":"hip thrust","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Glute Bridge","name_key":"glute bridge","log_type":"reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Kickbacks am Kabel","name_key":"kickbacks am kabel","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Adduktoren","name_key":"adduktoren","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"adduktorenmaschine"},
  {"name":"Abduktoren","name_key":"abduktoren","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"abduktorenmaschine"},
  {"name":"Wadenheben stehend","name_key":"wadenheben stehend","log_type":"weight_reps","body_parts":["legs"],"aliases":["waden","calf raise"],"equipment_key":"wadenmaschine stehend"},
  {"name":"Wadenheben sitzend","name_key":"wadenheben sitzend","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":"wadenmaschine sitzend"},
  {"name":"Wadenheben an der Beinpresse","name_key":"wadenheben an der beinpresse","log_type":"weight_reps","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Wandsitzen","name_key":"wandsitzen","log_type":"time","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Crunches","name_key":"crunches","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Sit-ups","name_key":"sit-ups","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Plank","name_key":"plank","log_type":"time","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Seitstütz","name_key":"seitstuetz","log_type":"time","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Beinheben hängend","name_key":"beinheben haengend","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Beinheben liegend","name_key":"beinheben liegend","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Russian Twists","name_key":"russian twists","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Fahrrad-Crunches","name_key":"fahrrad-crunches","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Mountain Climbers","name_key":"mountain climbers","log_type":"time","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Bauchroller","name_key":"bauchroller","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":"bauchroller"},
  {"name":"Kabel-Crunch","name_key":"kabel-crunch","log_type":"weight_reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Bauchmaschine","name_key":"bauchmaschine","log_type":"weight_reps","body_parts":["core"],"aliases":[],"equipment_key":"bauchmaschine (crunch)"},
  {"name":"Dead Bug","name_key":"dead bug","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Bird Dog","name_key":"bird dog","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Hollow Hold","name_key":"hollow hold","log_type":"time","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Superman","name_key":"superman","log_type":"reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Pallof Press","name_key":"pallof press","log_type":"weight_reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Holzhacker am Kabel","name_key":"holzhacker am kabel","log_type":"weight_reps","body_parts":["core"],"aliases":[],"equipment_key":null},
  {"name":"Burpees","name_key":"burpees","log_type":"reps","body_parts":["full_body"],"aliases":[],"equipment_key":null},
  {"name":"Kettlebell Swings","name_key":"kettlebell swings","log_type":"weight_reps","body_parts":["full_body"],"aliases":[],"equipment_key":"kettlebell"},
  {"name":"Thruster","name_key":"thruster","log_type":"weight_reps","body_parts":["full_body"],"aliases":[],"equipment_key":null},
  {"name":"Umsetzen","name_key":"umsetzen","log_type":"weight_reps","body_parts":["full_body"],"aliases":[],"equipment_key":null},
  {"name":"Turkish Get-up","name_key":"turkish get-up","log_type":"weight_reps","body_parts":["full_body"],"aliases":[],"equipment_key":null},
  {"name":"Wall Balls","name_key":"wall balls","log_type":"reps","body_parts":["full_body"],"aliases":[],"equipment_key":"medizinball"},
  {"name":"Ball Slams","name_key":"ball slams","log_type":"reps","body_parts":["full_body"],"aliases":[],"equipment_key":"slam ball"},
  {"name":"Battle Ropes","name_key":"battle ropes","log_type":"time","body_parts":["full_body"],"aliases":[],"equipment_key":"battle rope"},
  {"name":"Seilspringen","name_key":"seilspringen","log_type":"time","body_parts":["full_body"],"aliases":[],"equipment_key":"springseil"},
  {"name":"Bärengang","name_key":"baerengang","log_type":"distance_time","body_parts":["full_body"],"aliases":[],"equipment_key":null},
  {"name":"Hampelmänner","name_key":"hampelmaenner","log_type":"reps","body_parts":["full_body"],"aliases":[],"equipment_key":null},
  {"name":"Box Jumps","name_key":"box jumps","log_type":"reps","body_parts":["full_body"],"aliases":[],"equipment_key":"plyo-box"},
  {"name":"Schlitten schieben","name_key":"schlitten schieben","log_type":"distance_time","body_parts":["full_body"],"aliases":[],"equipment_key":"schlitten (sled)"},
  {"name":"Bergsteiger am Schlingentrainer","name_key":"bergsteiger am schlingentrainer","log_type":"time","body_parts":["full_body"],"aliases":[],"equipment_key":"schlingentrainer (trx)"},
  {"name":"Laufband","name_key":"laufband","log_type":"distance_time","body_parts":["cardio"],"aliases":[],"equipment_key":"laufband"},
  {"name":"Crosstrainer","name_key":"crosstrainer","log_type":"distance_time","body_parts":["cardio"],"aliases":[],"equipment_key":"crosstrainer"},
  {"name":"Fahrrad-Ergometer","name_key":"fahrrad-ergometer","log_type":"distance_time","body_parts":["cardio"],"aliases":[],"equipment_key":"fahrrad-ergometer"},
  {"name":"Liegeergometer","name_key":"liegeergometer","log_type":"distance_time","body_parts":["cardio"],"aliases":[],"equipment_key":"liegeergometer"},
  {"name":"Spinning","name_key":"spinning","log_type":"time","body_parts":["cardio"],"aliases":[],"equipment_key":"spinning-rad"},
  {"name":"Rudergerät","name_key":"rudergeraet","log_type":"distance_time","body_parts":["cardio"],"aliases":[],"equipment_key":"rudergeraet"},
  {"name":"Stepper","name_key":"stepper","log_type":"time","body_parts":["cardio"],"aliases":[],"equipment_key":"stepper"},
  {"name":"Treppensteiger","name_key":"treppensteiger","log_type":"time","body_parts":["cardio"],"aliases":[],"equipment_key":"treppensteiger"},
  {"name":"Ski-Ergometer","name_key":"ski-ergometer","log_type":"distance_time","body_parts":["cardio"],"aliases":[],"equipment_key":"ski-ergometer"},
  {"name":"Air Bike","name_key":"air bike","log_type":"time","body_parts":["cardio"],"aliases":[],"equipment_key":"air bike"},
  {"name":"Hüftbeuger dehnen","name_key":"hueftbeuger dehnen","log_type":"time","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Taube","name_key":"taube","log_type":"time","body_parts":["legs"],"aliases":[],"equipment_key":null},
  {"name":"Kindhaltung","name_key":"kindhaltung","log_type":"time","body_parts":["back"],"aliases":[],"equipment_key":null},
  {"name":"Katze-Kuh","name_key":"katze-kuh","log_type":"reps","body_parts":["back"],"aliases":[],"equipment_key":null},
  {"name":"Schultermobilisation","name_key":"schultermobilisation","log_type":"reps","body_parts":["shoulders"],"aliases":[],"equipment_key":null},
  {"name":"Faszienrolle Beine","name_key":"faszienrolle beine","log_type":"time","body_parts":["legs"],"aliases":[],"equipment_key":"faszienrolle"},
  {"name":"Faszienrolle Rücken","name_key":"faszienrolle ruecken","log_type":"time","body_parts":["back"],"aliases":[],"equipment_key":"faszienrolle"},
  {"name":"Brustwirbelsäule rotieren","name_key":"brustwirbelsaeule rotieren","log_type":"reps","body_parts":["back"],"aliases":[],"equipment_key":null},
  {"name":"Boulder","name_key":"boulder","log_type":"attempts","body_parts":["full_body"],"aliases":[],"equipment_key":"boulderwand"},
  {"name":"Route","name_key":"route","log_type":"attempts","body_parts":["full_body"],"aliases":[],"equipment_key":"kletterwand"},
  {"name":"Hangboard","name_key":"hangboard","log_type":"time","body_parts":["arms"],"aliases":[],"equipment_key":"hangboard"}
]
$exercises$::jsonb) x (name text, name_key text, log_type text, body_parts text[], aliases text[], equipment_key text)
  left join public.equipment q on q.household_id = p_household_id and q.name_key = x.equipment_key
  on conflict (household_id, name_key) do nothing;
end
$fn$;

revoke all on function private.seed_sport_catalog(uuid) from public, anon, authenticated;

create function private.households_seed_sport_catalog()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform private.seed_sport_catalog(new.id);
  return null;
end
$$;

create trigger households_seed_sport_catalog after insert on public.households
  for each row execute function private.households_seed_sport_catalog();

select private.seed_sport_catalog(h.id) from public.households h;

-- ---------------------------------------------------------------------------------------------
-- activities.sport_keys (REQ-006)
-- ---------------------------------------------------------------------------------------------

alter table public.activities
  add column sport_keys text[] not null default '{}'
    constraint activities_sport_keys_valid check (private.sport_keys_valid(sport_keys));

grant insert (sport_keys), update (sport_keys) on public.activities to authenticated;

-- ---------------------------------------------------------------------------------------------
-- household_members.sport_color and set_sport_color (REQ-007)
-- ---------------------------------------------------------------------------------------------

alter table public.household_members
  add column sport_color text
    constraint household_members_sport_color_valid check (sport_color is null or private.is_sport_color(sport_color));

-- The caller's own Personenfarbe in a household she is a member of; null = "Standard". Definer:
-- members have no update grant on household_members; this writes only her row and this column.
-- The row reaches the devices with the next pull (household_members is a small table, sent whole).
create function public.set_sport_color(p_household_id uuid, p_color text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_color is not null and not private.is_sport_color(p_color) then
    raise exception 'invalid_color' using errcode = '22023';
  end if;
  update public.household_members m
  set sport_color = p_color
  where m.household_id = p_household_id and m.profile_id = v_uid;
  if not found then
    raise exception 'not_member' using errcode = '42501';
  end if;
end
$$;

revoke all on function public.set_sport_color(uuid, text) from public, anon;
grant execute on function public.set_sport_color(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- apply_changes: activities.sport_keys, equipment, exercises (otherwise unchanged from
-- 20261210113558)
-- ---------------------------------------------------------------------------------------------

create or replace function public.apply_changes(p_household_id uuid, p_ops jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  -- table → columns an insert may set, columns a patch may set, whether rows may be deleted.
  -- household_id may be sent on insert but must equal p_household_id; it is always forced.
  -- created_by (activities) and author_id (feedback) are overwritten by their insert triggers.
  -- Feedback: status, reason and spec_ref are the developer's; RLS lets only the author patch
  -- (while new) or delete (spec 0027, REQ-006).
  -- Articles are deleted only by delete_article and merge_articles (spec 0007, E4).
  -- Recipes are deleted only by delete_recipe (spec 0008, E2). The kind of a recipe (recipe or
  -- collection) is set on insert and never patched (spec 0009, E2). A collection_recipes row keeps
  -- its collection and its recipe; only servings, variant and order change (spec 0009, E4).
  -- Chore events are booked and removed only by complete_chore / remove_chore_event (spec 0011);
  -- their day changes only by change_chore_event_day (spec 0026, REQ-007), their chore only by
  -- delete_chore / restore_chore (spec 0031, REQ-016); members patch "Erledigt von".
  -- „Erinnern“ is the chore column remind_at_due_time (spec 0027, REQ-009).
  -- The packed state of packing items (packed, packed_at, packed_by, pack_seq) is written only by
  -- set_packing_items_packed and restore_packing_items; a packing item's name, quantity, "je Tag"
  -- (per_day_quantity, spec 0031) and link to its Reisetasche are patched (spec 0022, REQ-009).
  -- A trip keeps its people in trip_members, which are only inserted and deleted; a bag of a
  -- packing list stays at its trip (spec 0022, Daten).
  -- Notification settings rows are created by the server; their acknowledged notices are written
  -- only by acknowledge_notices (spec 0051, Decision 7). households.timezone is never written (D16).
  -- A plan entry's time is starts_at (spec 0021); the reservation reminder is gone.
  -- Restaurants and activities are deleted only by delete_restaurant / delete_activity (spec 0024).
  -- "Nicht gemacht" is not_done on every kind (spec 0020, REQ-008).
  -- An activity's kind, own symbol and "Merken" are patched; kinds, series and their exceptions
  -- are written directly, a series keeps its activity (spec 0041).
  -- A trip may be a draft ("Entwurf", spec 0030, REQ-004): draft is set on insert and patched, so
  -- is its kind ("Reise" or "Urlaub", spec 0080, REQ-001).
  -- Who moved a chore by hand (postponed_*) is set by the database only (spec 0080, REQ-003).
  -- The meal slots of a household are set by create_household and not written by members, and the
  -- bundled sample photo of a recipe (photo) is set only by the seed (spec 0031, REQ-014, REQ-026).
  -- A recipe's videos are written only by add_recipe_video, set_recipe_video_poster and
  -- remove_recipe_video (spec 0046).
  -- "Erinnern" of a series (reminder_*) and "Vorwarnung" of a chore (notice_days_before) are
  -- written like the other columns (spec 0059).
  -- A Dauerposten keeps its article; last_added_on is the server's (spec 0060, Decision 7).
  -- The Sportarten of an activity (sport_keys), the devices and exercises of the sport catalogue
  -- are written directly; Sportarten themselves never (spec 0130, Entscheidung 1).
  c_allowlist constant jsonb := $json${
    "areas":            {"insert": ["id", "household_id", "name", "sort"],
                         "patch":  ["name", "sort"], "delete": true},
    "articles":         {"insert": ["id", "household_id", "name", "name_key", "synonyms", "synonym_keys",
                                    "area_id", "diet", "is_pantry", "default_shopping_rule", "needs_review"],
                         "patch":  ["name", "name_key", "synonyms", "synonym_keys", "area_id", "diet",
                                    "is_pantry", "default_shopping_rule", "needs_review"], "delete": false},
    "stores":           {"insert": ["id", "household_id", "name", "area_order", "hidden_area_ids", "maps_url"],
                         "patch":  ["name", "area_order", "hidden_area_ids", "maps_url"], "delete": true},
    "recipes":          {"insert": ["id", "household_id", "kind", "title", "photo_path", "description",
                                    "servings", "total_minutes", "course", "cuisine", "tags", "variants", "ingredients",
                                    "steps", "lead_time", "notes", "last_cooked_on", "cooked_count", "links"],
                         "patch":  ["title", "photo_path", "description", "servings", "total_minutes", "course",
                                    "cuisine", "tags", "variants", "ingredients", "steps", "lead_time", "notes",
                                    "last_cooked_on", "cooked_count", "links"], "delete": false},
    "collection_recipes": {"insert": ["id", "household_id", "collection_id", "recipe_id", "servings", "variant_id",
                                      "sort"],
                           "patch":  ["servings", "variant_id", "sort"], "delete": true},
    "restaurants":      {"insert": ["id", "household_id", "name", "address", "lat", "lng", "maps_url", "cuisine",
                                    "price_level", "tags", "notes", "website_url", "photo_path"],
                         "patch":  ["name", "address", "lat", "lng", "maps_url", "cuisine", "price_level", "tags",
                                    "notes", "website_url", "photo_path"], "delete": false},
    "activities":       {"insert": ["id", "household_id", "name", "name_key", "description", "photo_path", "place_name",
                                    "address", "lat", "lng", "maps_url", "website_url", "created_by", "kind_id", "icon",
                                    "remembered", "sport_keys"],
                         "patch":  ["name", "name_key", "description", "photo_path", "place_name", "address", "lat",
                                    "lng", "maps_url", "website_url", "kind_id", "icon", "remembered", "sport_keys"],
                         "delete": false},
    "activity_kinds":   {"insert": ["id", "household_id", "name", "name_key", "icon"],
                         "patch":  ["name", "name_key", "icon"], "delete": true},
    "equipment":        {"insert": ["id", "household_id", "name", "name_key", "aliases", "kind", "body_parts"],
                         "patch":  ["name", "name_key", "aliases", "kind", "body_parts"], "delete": true},
    "exercises":        {"insert": ["id", "household_id", "name", "name_key", "aliases", "body_parts", "log_type",
                                    "equipment_id"],
                         "patch":  ["name", "name_key", "aliases", "body_parts", "log_type", "equipment_id"],
                         "delete": true},
    "activity_series":  {"insert": ["id", "household_id", "activity_id", "recipe_id", "restaurant_id", "rule", "starts_on", "ends_on", "slot_id",
                                    "starts_at", "ends_at", "note", "notes", "eater_ids", "guests", "reminder_day_offset",
                                    "reminder_at", "reminder_text"],
                         "patch":  ["rule", "starts_on", "ends_on", "slot_id", "starts_at", "ends_at", "note", "notes",
                                    "eater_ids", "guests", "reminder_day_offset", "reminder_at", "reminder_text"],
                         "delete": true},
    "activity_series_exceptions": {"insert": ["id", "household_id", "series_id", "on_date", "moved_to", "slot_id",
                                              "starts_at", "ends_at"],
                                   "patch":  ["series_id", "moved_to", "slot_id", "starts_at", "ends_at"], "delete": true},
    "trips":            {"insert": ["id", "household_id", "from_on", "to_on", "note", "draft", "kind"],
                         "patch":  ["from_on", "to_on", "note", "draft", "kind"], "delete": true},
    "trip_members":     {"insert": ["id", "household_id", "trip_id", "member_id"],
                         "patch":  [], "delete": true},
    "packing_bags":     {"insert": ["id", "household_id", "name", "member_id", "sort"],
                         "patch":  ["name", "member_id", "sort"], "delete": true},
    "packing_bag_items": {"insert": ["id", "household_id", "bag_id", "name", "quantity", "per_day", "sort"],
                          "patch":  ["name", "quantity", "per_day", "sort"], "delete": true},
    "packing_list_bags": {"insert": ["id", "household_id", "trip_id", "bag_id", "name", "member_id", "sort"],
                          "patch":  ["bag_id", "sort"], "delete": true},
    "packing_items":    {"insert": ["id", "household_id", "list_bag_id", "name", "quantity", "per_day_quantity",
                                    "sort", "bag_item_id", "from_bag"],
                         "patch":  ["name", "quantity", "per_day_quantity", "bag_item_id", "from_bag"],
                         "delete": true},
    "feedback":         {"insert": ["id", "household_id", "kind", "text", "author_id", "screen"],
                         "patch":  ["kind", "text"], "delete": true},
    "chores":           {"insert": ["id", "household_id", "title", "room", "recurrence", "assignment", "effort",
                                    "next_due_on", "next_assignee_id", "last_done_on", "active_months", "due_time",
                                    "remind_at_due_time", "notice_days_before"],
                         "patch":  ["title", "room", "recurrence", "assignment", "effort", "next_due_on",
                                    "next_assignee_id", "last_done_on", "active_months", "due_time",
                                    "remind_at_due_time", "notice_days_before"], "delete": true},
    "chore_events":     {"insert": [],
                         "patch":  ["done_by"], "delete": false},
    "meal_plan_entries": {"insert": ["id", "household_id", "date", "slot_id", "kind", "recipe_id", "restaurant_id",
                                     "activity_id", "text", "note", "leftovers_of_entry_id", "eater_ids", "guests",
                                     "portions", "variants", "cook_id", "sort", "not_done", "starts_at", "ends_at",
                                     "reminder_day_offset", "reminder_at", "reminder_text", "notes"],
                          "patch":  ["date", "slot_id", "kind", "recipe_id", "restaurant_id", "activity_id", "text",
                                     "note", "leftovers_of_entry_id", "eater_ids", "guests", "portions", "variants",
                                     "cook_id", "sort", "not_done", "starts_at", "ends_at", "reminder_day_offset",
                                     "reminder_at", "reminder_text", "notes"],
                          "delete": true},
    "notification_settings": {"insert": [],
                              "patch":  [], "delete": false},
    "selection_items":  {"insert": ["id", "household_id", "kind", "item_id"],
                         "patch":  [], "delete": true},
    "item_comments":    {"insert": ["id", "household_id", "recipe_id", "restaurant_id", "activity_id", "text",
                                    "author_id"],
                         "patch":  ["text"], "delete": true},
    "saved_prompts":    {"insert": ["id", "household_id", "title", "prompt", "author_id"],
                         "patch":  ["title", "prompt"], "delete": true},
    "recurring_items":  {"insert": ["id", "household_id", "article_id", "count", "qty", "unit", "note", "rule",
                                    "starts_on", "paused"],
                         "patch":  ["count", "qty", "unit", "note", "rule", "starts_on", "paused"], "delete": true},
    "shopping_items":   {"insert": ["id", "household_id", "article_id"],
                         "patch":  ["article_id"], "delete": true},
    "shopping_contributions": {"insert": ["id", "household_id", "item_id", "source", "count", "qty", "unit", "note"],
                               "patch":  ["item_id", "source", "count", "qty", "unit", "note"], "delete": true},
    "households":       {"insert": [],
                         "patch":  ["name", "default_store_id"], "delete": false}
  }$json$;
  c_max_ops constant integer := 200;
  c_max_deletes constant integer := 20;
  c_max_contributions constant integer := 500;

  v_op jsonb;
  v_kind text;
  v_table text;
  v_rules jsonb;
  v_row jsonb;
  v_changes jsonb;
  v_id uuid;
  v_columns text;
  v_select text;
  v_set text;
  v_count integer;
  v_ids uuid[];
  v_results jsonb := '[]';
  v_op_count integer;
  v_delete_count integer;
  v_contribution_count integer;
begin
  if p_household_id is null
     or not exists (select 1 from private.my_household_ids() h (id) where h.id = p_household_id) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if jsonb_typeof(p_ops) is distinct from 'array' then
    raise exception 'invalid_change' using errcode = '22023';
  end if;
  -- A domain op counts as its elements: every id of remove_contributions is a delete and an op,
  -- every entry of add_contributions, every item of restore_packing_items and every element of
  -- adopt_bag_changes is an op (its deletes count as deletes). replace_entry_contributions counts
  -- as its entries and as one delete (spec 0021, REQ-007). The
  -- contributions of all entries are capped too.
  -- complete_chore counts as a delete: done of a one-off chore deletes it, which is known only
  -- once the chore is locked.
  select coalesce(sum(case when o ->> 'kind' = 'remove_contributions' and jsonb_typeof(o -> 'ids') = 'array'
                             then greatest(jsonb_array_length(o -> 'ids'), 1)
                           when o ->> 'kind' in ('add_contributions', 'replace_entry_contributions')
                                and jsonb_typeof(o -> 'entries') = 'array'
                             then greatest(jsonb_array_length(o -> 'entries'), 1)
                           when o ->> 'kind' = 'restore_packing_items' and jsonb_typeof(o -> 'items') = 'array'
                             then greatest(jsonb_array_length(o -> 'items'), 1)
                           when o ->> 'kind' = 'adopt_bag_changes' and jsonb_typeof(o -> 'change') = 'object'
                             then greatest(coalesce(jsonb_array_length(case when jsonb_typeof(o -> 'change' -> 'insert') = 'array' then o -> 'change' -> 'insert' end), 0)
                                           + coalesce(jsonb_array_length(case when jsonb_typeof(o -> 'change' -> 'update') = 'array' then o -> 'change' -> 'update' end), 0)
                                           + coalesce(jsonb_array_length(case when jsonb_typeof(o -> 'change' -> 'delete') = 'array' then o -> 'change' -> 'delete' end), 0), 1)
                           else 1 end), 0),
         count(*) filter (where o ->> 'kind' in ('delete', 'complete_chore', 'remove_chore_event',
                                                 'replace_entry_contributions'))
           + coalesce(sum(jsonb_array_length(o -> 'ids'))
                        filter (where o ->> 'kind' = 'remove_contributions' and jsonb_typeof(o -> 'ids') = 'array'), 0)
           + coalesce(sum(jsonb_array_length(o -> 'change' -> 'delete'))
                        filter (where o ->> 'kind' = 'adopt_bag_changes' and jsonb_typeof(o -> 'change') = 'object'
                                  and jsonb_typeof(o -> 'change' -> 'delete') = 'array'), 0),
         coalesce(sum(c.contributions), 0)
  into v_op_count, v_delete_count, v_contribution_count
  from jsonb_array_elements(p_ops) o
  cross join lateral (
    select count(*) as contributions
    from jsonb_array_elements(case when o ->> 'kind' in ('add_contributions', 'replace_entry_contributions')
                                        and jsonb_typeof(o -> 'entries') = 'array'
                                   then o -> 'entries' else '[]' end) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e -> 'contributions') = 'array'
                                                 then e -> 'contributions' else '[]' end) x
  ) c;
  if v_op_count > c_max_ops or v_delete_count > c_max_deletes or v_contribution_count > c_max_contributions then
    raise exception 'too_many_changes' using errcode = '22023';
  end if;

  for v_op in select o.value from jsonb_array_elements(p_ops) o loop
    if jsonb_typeof(v_op) is distinct from 'object' then
      raise exception 'invalid_change' using errcode = '22023';
    end if;
    v_kind := v_op ->> 'kind';

    -- Domain ops: the same internal functions as the store/list RPCs; add_contributions puts the
    -- entries on the shopping list of p_household_id.
    if v_kind = 'add_contributions' then
      v_results := v_results || jsonb_build_array(private.add_shopping_contributions(p_household_id, v_op -> 'entries'));
      continue;
    elsif v_kind = 'change_chore_event_day' then
      v_results := v_results || jsonb_build_array(private.change_chore_event_day(p_household_id, v_op -> 'change'));
      continue;
    elsif v_kind = 'replace_entry_contributions' then
      v_results := v_results || jsonb_build_array(
        private.replace_entry_contributions(p_household_id, v_op -> 'entry_ids', v_op -> 'entries'));
      continue;
    elsif v_kind = 'remove_contributions' then
      if jsonb_typeof(v_op -> 'ids') is distinct from 'array' then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_ids := array(select x::uuid from jsonb_array_elements_text(v_op -> 'ids') x);
      v_results := v_results || jsonb_build_array(private.remove_contributions(v_ids, p_household_id));
      continue;
    elsif v_kind = 'complete_chore' then
      v_results := v_results || jsonb_build_array(private.complete_chore(p_household_id, v_op -> 'completion'));
      continue;
    elsif v_kind = 'remove_chore_event' then
      if jsonb_typeof(v_op -> 'id') is distinct from 'string' then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_results := v_results || jsonb_build_array(private.remove_chore_event(p_household_id, (v_op ->> 'id')::uuid));
      continue;
    elsif v_kind = 'restore_packing_items' then
      v_results := v_results || jsonb_build_array(private.restore_packing_items(p_household_id, v_op -> 'items'));
      continue;
    elsif v_kind = 'adopt_bag_changes' then
      v_results := v_results || jsonb_build_array(private.adopt_bag_changes(p_household_id, v_op -> 'change'));
      continue;
    end if;

    -- Row ops: the table must be a key of the allowlist (exact match, so no quoting tricks).
    v_table := case when jsonb_typeof(v_op -> 'table') = 'string' then v_op ->> 'table' end;
    v_rules := c_allowlist -> v_table;
    if v_rules is null or v_kind is null or v_kind not in ('insert', 'patch', 'delete') then
      raise exception 'invalid_change' using errcode = '22023';
    end if;

    if v_kind = 'insert' then
      v_row := v_op -> 'row';
      if jsonb_array_length(v_rules -> 'insert') = 0
         or jsonb_typeof(v_row) is distinct from 'object'
         or exists (select 1 from jsonb_object_keys(v_row) k where not (v_rules -> 'insert') ? k)
         or (v_row ? 'household_id' and lower(v_row ->> 'household_id') is distinct from p_household_id::text) then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_row := v_row || jsonb_build_object('household_id', p_household_id);
      select string_agg(format('%I', k), ', '), string_agg(format('r.%I', k), ', ')
      into v_columns, v_select
      from jsonb_object_keys(v_row) k;
      execute format(
        'insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1) r',
        v_table, v_columns, v_select, v_table)
      using v_row;

    elsif v_kind = 'patch' then
      v_changes := v_op -> 'changes';
      if jsonb_typeof(v_op -> 'id') is distinct from 'string'
         or jsonb_typeof(v_changes) is distinct from 'object'
         or v_changes = '{}'::jsonb
         or exists (select 1 from jsonb_object_keys(v_changes) k where not (v_rules -> 'patch') ? k) then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      v_id := (v_op ->> 'id')::uuid;
      if v_table = 'households' and v_id <> p_household_id then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      select string_agg(format('%1$I = r.%1$I', k), ', ') into v_set from jsonb_object_keys(v_changes) k;
      execute format(
        'update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r '
        'where t.id = $2 and t.%I = $3',
        v_table, v_set, v_table, case when v_table = 'households' then 'id' else 'household_id' end)
      using v_changes, v_id, p_household_id;
      get diagnostics v_count = row_count;
      if v_count = 0 then
        raise exception 'row_not_found' using errcode = 'P0002';
      end if;

    else -- delete; a row that is already gone is fine (undo, or deleted by someone else)
      if not (v_rules -> 'delete')::boolean or jsonb_typeof(v_op -> 'id') is distinct from 'string' then
        raise exception 'invalid_change' using errcode = '22023';
      end if;
      execute format('delete from public.%I t where t.id = $1 and t.household_id = $2', v_table)
      using (v_op ->> 'id')::uuid, p_household_id;
    end if;
  end loop;

  return jsonb_build_object('applied', jsonb_array_length(p_ops), 'results', v_results);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- restore_activity: the Sportarten come back (otherwise unchanged from 20261127120000)
-- ---------------------------------------------------------------------------------------------

create or replace function private.restore_activity(p_activity_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deletion private.deletions := private.my_deletion('activity', p_activity_id);
  v_snapshot jsonb := v_deletion.snapshot;
  v_household_id uuid := v_deletion.household_id;
  v_existing_household_id uuid;
  v_created_by uuid := (v_snapshot -> 'activity' ->> 'created_by')::uuid;
begin
  select a.household_id into v_existing_household_id from public.activities a where a.id = p_activity_id;
  if v_existing_household_id = v_household_id then
    return false;
  elsif v_existing_household_id is not null then
    raise exception 'activity_not_restorable' using errcode = 'P0002';
  end if;

  perform pg_catalog.set_config('housekeeping.keep_created_at', 'on', true);
  insert into public.activities (id, household_id, name, name_key, description, photo_path, place_name, address, lat,
                                 lng, maps_url, website_url, created_at, kind_id, icon, remembered, sport_keys)
  select a.id, v_household_id, a.name, a.name_key, a.description, a.photo_path, a.place_name, a.address, a.lat,
         a.lng, a.maps_url, a.website_url, a.created_at,
         case when exists (select 1 from public.activity_kinds k
                           where k.household_id = v_household_id and k.id = a.kind_id) then a.kind_id end,
         a.icon, coalesce(a.remembered, true),
         -- Spec 0130, AC-023: the Sportarten come back (a snapshot from before has none).
         coalesce(a.sport_keys, '{}')
  from jsonb_populate_record(null::public.activities, v_snapshot -> 'activity') a;
  perform pg_catalog.set_config('housekeeping.keep_created_at', 'off', true);
  update public.activities a
  set created_by = case when exists (select 1 from public.household_members m
                                     where m.household_id = v_household_id and m.profile_id = v_created_by)
                        then v_created_by end
  where a.household_id = v_household_id and a.id = p_activity_id;

  insert into public.activity_ratings (household_id, activity_id, member_id, stars)
  select v_household_id, p_activity_id, x.member_id, x.stars
  from jsonb_to_recordset(v_snapshot -> 'ratings') x (member_id uuid, stars numeric)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = x.member_id);

  insert into public.activity_favorites (household_id, activity_id, member_id)
  select v_household_id, p_activity_id, f.member_id::uuid
  from jsonb_array_elements_text(v_snapshot -> 'favorites') f (member_id)
  where exists (select 1 from public.household_members m
                where m.household_id = v_household_id and m.profile_id = f.member_id::uuid);

  insert into public.activity_series (id, household_id, activity_id, rule, starts_on, ends_on, slot_id, starts_at,
                                      note, eater_ids, guests, reminder_day_offset, reminder_at, reminder_text)
  select s.id, v_household_id, p_activity_id, s.rule, s.starts_on, s.ends_on, s.slot_id, s.starts_at, s.note,
         array(select u.id from unnest(s.eater_ids) with ordinality u (id, ord)
               where exists (select 1 from public.household_members m
                             where m.household_id = v_household_id and m.profile_id = u.id)
               order by u.ord),
         s.guests, s.reminder_day_offset, s.reminder_at, s.reminder_text
  from jsonb_populate_recordset(null::public.activity_series, coalesce(v_snapshot -> 'series', '[]')) s
  where exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) x
                where h.id = v_household_id and (x ->> 'id')::uuid = s.slot_id)
  on conflict (id) do nothing;

  insert into public.activity_series_exceptions (id, household_id, series_id, on_date, moved_to, slot_id, starts_at)
  select x.id, v_household_id, x.series_id, x.on_date, x.moved_to,
         case when exists (select 1 from public.households h, jsonb_array_elements(h.meal_slots) y
                           where h.id = v_household_id and (y ->> 'id')::uuid = x.slot_id) then x.slot_id end,
         x.starts_at
  from jsonb_populate_recordset(null::public.activity_series_exceptions, coalesce(v_snapshot -> 'exceptions', '[]')) x
  where exists (select 1 from public.activity_series s where s.household_id = v_household_id and s.id = x.series_id)
  on conflict (id) do nothing;

  perform private.restore_plan_entries(v_household_id, v_snapshot -> 'removed');
  perform private.restore_converted_entries(v_household_id, v_snapshot -> 'converted');

  delete from private.deletions d
  where d.household_id = v_household_id and d.kind = 'activity' and d.target_id = p_activity_id;
  return true;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- sync_pull: sport_types, equipment, exercises (otherwise unchanged from 20261210214207)
-- ---------------------------------------------------------------------------------------------

create or replace function public.sync_pull(p_request jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  -- The synced household tables (db-handoff T6, spec 0004; packing tables spec 0012; collection_recipes
  -- spec 0009; notification_settings spec 0013, where RLS returns only the caller's own row; trips and
  -- trip_members spec 0022; activity_kinds, activity_series, activity_series_exceptions spec 0041;
  -- recurring_items spec 0060; ai_chats spec 0066; selection_items spec 0070; visit_ratings spec 0079;
  -- item_comments spec 0098; trip_ratings spec 0099; saved_prompts spec 0101; shopping_runs spec 0108;
  -- workouts spec 0111; sport_types, equipment, exercises spec 0130). Small tables are listed separately
  -- below.
  c_tables constant text[] := array[
    'areas', 'articles', 'stores',
    'recipes', 'recipe_favorites', 'recipe_ratings', 'collection_recipes',
    'restaurants', 'restaurant_favorites', 'restaurant_ratings',
    'activities', 'activity_favorites', 'activity_ratings',
    'activity_kinds', 'activity_series', 'activity_series_exceptions',
    'trips', 'trip_members', 'feedback', 'feedback_votes',
    'packing_bags', 'packing_bag_items', 'packing_list_bags', 'packing_items',
    'chores', 'chore_events', 'meal_plan_entries', 'notification_settings',
    'recurring_items', 'shopping_items', 'shopping_contributions', 'ai_chats', 'selection_items',
    'visit_ratings', 'item_comments', 'trip_ratings', 'saved_prompts', 'shopping_runs', 'workouts',
    'sport_types', 'equipment', 'exercises'];

  v_household_id uuid;
  v_request jsonb;
  v_full boolean;
  v_since jsonb;
  v_table text;
  v_table_rows jsonb;
  v_rows jsonb;
  v_tombstones jsonb;
  v_households jsonb := '{}';
begin
  if jsonb_typeof(p_request) is distinct from 'object'
     or jsonb_typeof(p_request -> 'households') is distinct from 'object' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  for v_household_id, v_request in
    select h.id, r.value
    from jsonb_each(p_request -> 'households') r
    join private.my_household_ids() h (id) on h.id::text = lower(r.key)
  loop
    v_full := v_request ->> 'full' is distinct from 'false';
    v_since := case when not v_full and jsonb_typeof(v_request -> 'since') = 'object'
                    then v_request -> 'since' else '{}'::jsonb end;

    v_rows := '{}';
    foreach v_table in array c_tables loop
      execute format(
        'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t '
        'where t.household_id = $1 and ($2::timestamptz is null or t.updated_at > $2)',
        v_table)
      into v_table_rows
      using v_household_id, (v_since ->> v_table)::timestamptz;
      v_rows := v_rows || jsonb_build_object(v_table, v_table_rows);
    end loop;

    select coalesce(jsonb_agg(jsonb_build_object('table', d.table_name, 'id', d.record_id, 'deletedAt', d.deleted_at)
                              order by d.deleted_at), '[]'::jsonb)
    into v_tombstones
    from public.deleted_records d
    where d.household_id = v_household_id
      and d.table_name = any (c_tables)
      and (not v_since ? d.table_name or d.deleted_at > (v_since ->> d.table_name)::timestamptz);

    v_households := v_households || jsonb_build_object(v_household_id::text, jsonb_build_object(
      'full', v_full, 'rows', v_rows, 'tombstones', v_tombstones));
  end loop;

  return jsonb_build_object(
    'serverTime', now(),
    'small', jsonb_build_object(
      'profiles', (select coalesce(jsonb_agg(to_jsonb(p) order by p.id), '[]'::jsonb) from public.profiles p),
      'households', (select coalesce(jsonb_agg(to_jsonb(h) order by h.id), '[]'::jsonb) from public.households h),
      'household_members', (select coalesce(jsonb_agg(to_jsonb(m) order by m.household_id, m.profile_id), '[]'::jsonb)
                            from public.household_members m),
      'household_invitations', (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb)
                                from public.household_invitations i)),
    'households', v_households);
end
$$;
