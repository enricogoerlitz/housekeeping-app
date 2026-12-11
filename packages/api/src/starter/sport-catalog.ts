import {
  normalizeText,
  SPORT_TYPES,
  type BodyPart,
  type EquipmentKind,
  type ExerciseLogType,
  type SportKey,
  type SportLogForm,
} from '@housekeeping/core';

// The Startkatalog of Sport (spec 0130, REQ-002; docs/product/sport/startkatalog.md): every
// household gets these through private.seed_sport_catalog (supabase/migrations/…_sport_catalog.sql).
// The fake server seeds the same; sport-catalog.test.ts keeps this list and the migration equal.
// Devices only where the Startkatalog names one or the name says it (Entscheidung 4).

export interface StarterEquipment {
  name: string;
  kind: EquipmentKind;
  bodyParts: BodyPart[];
}

export interface StarterExercise {
  name: string;
  logType: ExerciseLogType;
  bodyParts: BodyPart[];
  /** The exact name of a StarterEquipment. */
  equipment?: string;
  aliases?: string[];
}

const devices = (kind: EquipmentKind, bodyParts: BodyPart[], names: string[]): StarterEquipment[] =>
  names.map((name) => ({ name, kind, bodyParts }));

export const starterEquipment: StarterEquipment[] = [
  ...devices(
    'machine_legs',
    ['legs'],
    [
      'Beinpresse 45°',
      'Beinpresse horizontal',
      'Hackenschmidt-Maschine',
      'Beinstrecker',
      'Beinbeuger liegend',
      'Beinbeuger sitzend',
      'Adduktorenmaschine',
      'Abduktorenmaschine',
      'Wadenmaschine stehend',
      'Wadenmaschine sitzend',
      'Glute-Maschine',
      'Hip-Thrust-Maschine',
    ],
  ),
  ...devices(
    'machine_back',
    ['back'],
    [
      'Latzug',
      'Rudermaschine (Kraft)',
      'T-Bar-Rudern',
      'Rückenstrecker-Maschine',
      'Hyperextension-Bank',
      'Klimmzug-/Dip-Station mit Unterstützung',
      'Pullover-Maschine',
    ],
  ),
  ...devices(
    'machine_chest',
    ['chest'],
    ['Brustpresse', 'Schrägbank-Brustpresse', 'Butterfly / Reverse Butterfly', 'Dip-Maschine'],
  ),
  ...devices('machine_upper', ['shoulders'], ['Schulterpresse', 'Seitheben-Maschine']),
  ...devices('machine_upper', ['arms'], ['Bizepsmaschine', 'Trizepsmaschine', 'Scott-Curl-Bank']),
  ...devices(
    'machine_core',
    ['core'],
    ['Bauchmaschine (Crunch)', 'Rotationsmaschine', 'Sit-up-Bank', 'Beinhebe-Station'],
  ),
  ...devices('cable', [], ['Kabelzug (Doppelturm)', 'Kabelzug einzeln', 'Kabel-Crossover']),
  ...devices(
    'free_weights',
    [],
    [
      'Langhantel',
      'SZ-Stange',
      'Trap Bar',
      'Kurzhanteln',
      'Kettlebell',
      'Flachbank',
      'Schrägbank (verstellbar)',
      'Power Rack',
      'Kniebeugenständer',
      'Multipresse (Smith-Maschine)',
      'Landmine',
    ],
  ),
  ...devices(
    'cardio',
    ['cardio'],
    [
      'Laufband',
      'Crosstrainer',
      'Fahrrad-Ergometer',
      'Liegeergometer',
      'Spinning-Rad',
      'Rudergerät',
      'Stepper',
      'Treppensteiger',
      'Ski-Ergometer',
      'Air Bike',
    ],
  ),
  ...devices(
    'small',
    [],
    [
      'Matte',
      'Gymnastikball',
      'Faszienrolle',
      'Widerstandsband',
      'Springseil',
      'Schlingentrainer (TRX)',
      'Medizinball',
      'Slam Ball',
      'Plyo-Box',
      'Bauchroller',
      'Klimmzugstange',
      'Battle Rope',
      'Schlitten (Sled)',
    ],
  ),
  ...devices('climbing', ['full_body'], ['Boulderwand', 'Kletterwand']),
  ...devices('climbing', ['arms'], ['Hangboard']),
];

/** One exercise: name, Erfassungsart (G W Z S V of the Startkatalog), Gerät, Aliase. */
type Row = [name: string, logType: ExerciseLogType, equipment?: string, aliases?: string[]];

const G = 'weight_reps';
const W = 'reps';
const Z = 'time';
const S = 'distance_time';
const V = 'attempts';

const group = (bodyParts: BodyPart[], rows: Row[]): StarterExercise[] =>
  rows.map(([name, logType, equipment, aliases]) => ({
    name,
    logType,
    bodyParts,
    ...(equipment ? { equipment } : {}),
    ...(aliases ? { aliases } : {}),
  }));

export const starterExercises: StarterExercise[] = [
  ...group(
    ['chest'],
    [
      ['Bankdrücken', G, 'Langhantel', ['bank', 'bd', 'bench', 'bench press']],
      ['Schrägbankdrücken', G, 'Langhantel'],
      ['Negativbankdrücken', G, 'Langhantel'],
      ['Kurzhantel-Bankdrücken', G, 'Kurzhanteln'],
      ['Kurzhantel-Schrägbankdrücken', G, 'Kurzhanteln'],
      ['Fliegende', G, 'Kurzhanteln'],
      ['Butterfly', G, 'Butterfly / Reverse Butterfly', ['fly', 'flys', 'pec deck']],
      ['Brustpresse', G, 'Brustpresse'],
      ['Kabel-Crossover', G, 'Kabel-Crossover'],
      ['Multipresse-Bankdrücken', G, 'Multipresse (Smith-Maschine)'],
      ['Dips', W],
      ['Liegestütze', W],
      ['enge Liegestütze', W],
    ],
  ),
  ...group(
    ['back'],
    [
      ['Kreuzheben', G, 'Langhantel', ['deadlift', 'dl', 'kh']],
      ['Klimmzüge', W, 'Klimmzugstange'],
      ['Klimmzüge mit Unterstützung', G, 'Klimmzug-/Dip-Station mit Unterstützung'],
      ['Latzug breit', G, 'Latzug', ['lat', 'lat pulldown', 'latziehen']],
      ['Latzug eng', G, 'Latzug'],
      ['Rudern vorgebeugt', G, 'Langhantel'],
      ['Kurzhantel-Rudern einarmig', G, 'Kurzhanteln'],
      ['Rudern am Kabel', G, undefined, ['rudern', 'cable row', 'seated row']],
      ['Rudern an der Maschine', G, 'Rudermaschine (Kraft)'],
      ['T-Bar-Rudern', G, 'T-Bar-Rudern'],
      ['Überzüge am Kabel', G],
      ['Rückenstrecken', W, 'Hyperextension-Bank'],
      ['Good Mornings', G, 'Langhantel'],
      ['Face Pulls', G, 'Kabelzug (Doppelturm)'],
      ['Rudern am Schlingentrainer', W, 'Schlingentrainer (TRX)'],
      ['Shrugs', G, 'Kurzhanteln'],
    ],
  ),
  ...group(
    ['shoulders'],
    [
      ['Schulterdrücken stehend', G, 'Langhantel', ['schulter', 'sd', 'ohp', 'military']],
      ['Kurzhantel-Schulterdrücken', G, 'Kurzhanteln'],
      ['Arnold Press', G, 'Kurzhanteln'],
      ['Schulterpresse', G, 'Schulterpresse'],
      ['Seitheben', G, 'Kurzhanteln'],
      ['Seitheben am Kabel', G],
      ['Seitheben an der Maschine', G, 'Seitheben-Maschine'],
      ['Frontheben', G],
      ['Reverse Butterfly', G, 'Butterfly / Reverse Butterfly'],
      ['vorgebeugtes Seitheben', G],
      ['aufrechtes Rudern', G],
    ],
  ),
  ...group(
    ['arms'],
    [
      ['Langhantel-Curls', G, 'Langhantel'],
      ['SZ-Curls', G, 'SZ-Stange'],
      ['Kurzhantel-Curls', G, 'Kurzhanteln'],
      ['Hammercurls', G],
      ['Konzentrationscurls', G],
      ['Scottcurls', G, 'Scott-Curl-Bank'],
      ['Kabelcurls', G],
      ['Bizepsmaschine', G, 'Bizepsmaschine'],
      ['Trizepsdrücken am Kabel mit Seil', G, undefined, ['trizeps', 'pushdown']],
      ['Trizepsdrücken am Kabel mit Stange', G],
      ['French Press', G, 'SZ-Stange'],
      ['Trizepsstrecken über Kopf', G],
      ['Bankdips', W],
      ['Kickbacks', G],
      ['Trizepsmaschine', G, 'Trizepsmaschine'],
      ['enges Bankdrücken', G],
      ['Unterarmcurls', G],
      ["Farmer's Walk", S, 'Kurzhanteln'],
    ],
  ),
  ...group(
    ['legs'],
    [
      ['Kniebeuge', G, 'Langhantel', ['squat', 'kb', 'kniebeugen']],
      ['Frontkniebeuge', G],
      ['Goblet Squat', G, 'Kettlebell'],
      ['Beinpresse', G, undefined, ['presse', 'leg press']],
      ['Hackenschmidt-Kniebeuge', G, 'Hackenschmidt-Maschine'],
      ['Ausfallschritte', G],
      ['Bulgarian Split Squat', G],
      ['Step-ups', G, 'Plyo-Box'],
      ['Beinstrecker', G, 'Beinstrecker'],
      ['Beinbeuger liegend', G, 'Beinbeuger liegend'],
      ['Beinbeuger sitzend', G, 'Beinbeuger sitzend'],
      ['Rumänisches Kreuzheben', G],
      ['Sumo-Kreuzheben', G],
      ['Hip Thrust', G],
      ['Glute Bridge', W],
      ['Kickbacks am Kabel', G],
      ['Adduktoren', G, 'Adduktorenmaschine'],
      ['Abduktoren', G, 'Abduktorenmaschine'],
      ['Wadenheben stehend', G, 'Wadenmaschine stehend', ['waden', 'calf raise']],
      ['Wadenheben sitzend', G, 'Wadenmaschine sitzend'],
      ['Wadenheben an der Beinpresse', G],
      ['Wandsitzen', Z],
    ],
  ),
  ...group(
    ['core'],
    [
      ['Crunches', W],
      ['Sit-ups', W],
      ['Plank', Z],
      ['Seitstütz', Z],
      ['Beinheben hängend', W],
      ['Beinheben liegend', W],
      ['Russian Twists', W],
      ['Fahrrad-Crunches', W],
      ['Mountain Climbers', Z],
      ['Bauchroller', W, 'Bauchroller'],
      ['Kabel-Crunch', G],
      ['Bauchmaschine', G, 'Bauchmaschine (Crunch)'],
      ['Dead Bug', W],
      ['Bird Dog', W],
      ['Hollow Hold', Z],
      ['Superman', W],
      ['Pallof Press', G],
      ['Holzhacker am Kabel', G],
    ],
  ),
  ...group(
    ['full_body'],
    [
      ['Burpees', W],
      ['Kettlebell Swings', G, 'Kettlebell'],
      ['Thruster', G],
      ['Umsetzen', G],
      ['Turkish Get-up', G],
      ['Wall Balls', W, 'Medizinball'],
      ['Ball Slams', W, 'Slam Ball'],
      ['Battle Ropes', Z, 'Battle Rope'],
      ['Seilspringen', Z, 'Springseil'],
      ['Bärengang', S],
      ['Hampelmänner', W],
      ['Box Jumps', W, 'Plyo-Box'],
      ['Schlitten schieben', S, 'Schlitten (Sled)'],
      ['Bergsteiger am Schlingentrainer', Z, 'Schlingentrainer (TRX)'],
    ],
  ),
  ...group(
    ['cardio'],
    [
      ['Laufband', S, 'Laufband'],
      ['Crosstrainer', S, 'Crosstrainer'],
      ['Fahrrad-Ergometer', S, 'Fahrrad-Ergometer'],
      ['Liegeergometer', S, 'Liegeergometer'],
      ['Spinning', Z, 'Spinning-Rad'],
      ['Rudergerät', S, 'Rudergerät'],
      ['Stepper', Z, 'Stepper'],
      ['Treppensteiger', Z, 'Treppensteiger'],
      ['Ski-Ergometer', S, 'Ski-Ergometer'],
      ['Air Bike', Z, 'Air Bike'],
    ],
  ),
  // Mobility and Bouldern/Klettern spread over the Körperteile (Entscheidung 5).
  ...group(
    ['legs'],
    [
      ['Hüftbeuger dehnen', Z],
      ['Taube', Z],
    ],
  ),
  ...group(
    ['back'],
    [
      ['Kindhaltung', Z],
      ['Katze-Kuh', W],
    ],
  ),
  ...group(['shoulders'], [['Schultermobilisation', W]]),
  ...group(['legs'], [['Faszienrolle Beine', Z, 'Faszienrolle']]),
  ...group(
    ['back'],
    [
      ['Faszienrolle Rücken', Z, 'Faszienrolle'],
      ['Brustwirbelsäule rotieren', W],
    ],
  ),
  ...group(
    ['full_body'],
    [
      ['Boulder', V, 'Boulderwand'],
      ['Route', V, 'Kletterwand'],
    ],
  ),
  ...group(['arms'], [['Hangboard', Z, 'Hangboard']]),
];

/** Grundform of each Sportart of SPORT_TYPES (startkatalog.md, „Sportarten“). */
const LOG_FORMS: Record<SportKey, SportLogForm> = {
  strength: 'exercises',
  cardio: 'exercises',
  functional: 'exercises',
  mat: 'exercises',
  mobility: 'exercises',
  running: 'distance',
  cycling: 'distance',
  swimming: 'distance',
  hiking: 'distance',
  walking: 'distance',
  bouldering: 'routes',
  climbing: 'routes',
  tennis: 'simple',
  table_tennis: 'simple',
  badminton: 'simple',
  yoga: 'simple',
  class: 'simple',
  other: 'simple',
};

/**
 * The Startkatalog as the rows of the database (snake_case, `name_key` by normalizeText): what the
 * migration seeds and the fake server copies. Exercises name their device by its `name_key`.
 */
export function starterSportCatalogRows() {
  return {
    sport_types: SPORT_TYPES.map((sport, index) => ({
      key: sport.key,
      name: sport.name,
      icon: sport.icon,
      log_form: LOG_FORMS[sport.key],
      sort: index + 1,
    })),
    equipment: starterEquipment.map((device) => ({
      name: device.name,
      name_key: normalizeText(device.name),
      kind: device.kind,
      body_parts: device.bodyParts,
    })),
    exercises: starterExercises.map((exercise) => ({
      name: exercise.name,
      name_key: normalizeText(exercise.name),
      log_type: exercise.logType,
      body_parts: exercise.bodyParts,
      aliases: exercise.aliases ?? [],
      equipment_key: exercise.equipment ? normalizeText(exercise.equipment) : null,
    })),
  };
}
