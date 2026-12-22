import type { Id } from './types';
import { matchSearchOrCreate, type SearchOrCreateResult } from './search-or-create';
import { SPORT_TYPES, sportType, type SportIcon, type SportTypeView } from './sport-types';
import { normalizeText } from './text';

// The household's sport catalogue (spec 0130): Sportarten, Übungen and Trainingsgeräte. The keys
// below are the database's (private.is_body_part, is_equipment_kind, is_exercise_log_type in
// supabase/migrations/…_sport_catalog.sql); a key is never renamed or reused.

/** Körperteile: the main groups of the Startkatalog, in its order (Entscheidung 5). */
export const BODY_PARTS = [
  { key: 'chest', label: 'Brust' },
  { key: 'back', label: 'Rücken' },
  { key: 'shoulders', label: 'Schultern' },
  { key: 'arms', label: 'Arme' },
  { key: 'core', label: 'Bauch/Rumpf' },
  { key: 'legs', label: 'Beine' },
  { key: 'full_body', label: 'Ganzkörper' },
  { key: 'cardio', label: 'Kardio' },
] as const;
export type BodyPart = (typeof BODY_PARTS)[number]['key'];

/** Gerätearten: the rows of the device table of the Startkatalog (Entscheidung 6). */
export const EQUIPMENT_KINDS = [
  { key: 'machine_legs', label: 'Maschine Beine' },
  { key: 'machine_back', label: 'Maschine Rücken' },
  { key: 'machine_chest', label: 'Maschine Brust' },
  { key: 'machine_upper', label: 'Maschine Schultern/Arme' },
  { key: 'machine_core', label: 'Maschine Bauch' },
  { key: 'cable', label: 'Kabel' },
  { key: 'free_weights', label: 'Freie Gewichte' },
  { key: 'cardio', label: 'Kardio' },
  { key: 'small', label: 'Kleingeräte/Matte' },
  { key: 'climbing', label: 'Kletterhalle' },
] as const;
export type EquipmentKind = (typeof EQUIPMENT_KINDS)[number]['key'];

/** Erfassungsarten of an exercise (Entscheidung 7). */
export const EXERCISE_LOG_TYPES = [
  { key: 'weight_reps', label: 'Gewicht × Wdh.' },
  { key: 'reps', label: 'Wiederholungen' },
  { key: 'time', label: 'Zeit' },
  { key: 'distance_time', label: 'Strecke/Zeit' },
  { key: 'attempts', label: 'Versuch' },
] as const;
export type ExerciseLogType = (typeof EXERCISE_LOG_TYPES)[number]['key'];

/** Grundform of a Sportart (concept, section 4). */
export const SPORT_LOG_FORMS = ['exercises', 'distance', 'routes', 'simple'] as const;
export type SportLogForm = (typeof SPORT_LOG_FORMS)[number];

/** A Sportart of the household (REQ-001); read only in this phase. */
export interface SportType {
  id: Id;
  /** One of the stable keys of SPORT_TYPES; a training stores it. */
  key: string;
  name: string;
  icon: SportIcon;
  logForm: SportLogForm;
  sort: number;
}

/** An Übung of the catalogue (REQ-003). */
export interface Exercise {
  id: Id;
  name: string;
  aliases: string[];
  bodyParts: BodyPart[];
  logType: ExerciseLogType;
  /** Cleared by the database when the device is deleted (AC-017). */
  equipmentId?: Id;
}

/** A Trainingsgerät of the catalogue (REQ-004). */
export interface Equipment {
  id: Id;
  name: string;
  aliases: string[];
  /** Own devices may be without an Art (Entscheidung 6). */
  kind?: EquipmentKind;
  bodyParts: BodyPart[];
  /** Spec 0134: the Gerätebild the AI made, and the own photo it was made from. */
  imagePath?: string;
  sourcePhotoPath?: string;
}

const has =
  <T extends string>(list: readonly { key: T }[]) =>
  (value: string): value is T =>
    list.some((item) => item.key === value);
export const isBodyPart = has(BODY_PARTS);
export const isEquipmentKind = has(EQUIPMENT_KINDS);
export const isExerciseLogType = has(EXERCISE_LOG_TYPES);
export function isSportLogForm(value: string): value is SportLogForm {
  return (SPORT_LOG_FORMS as readonly string[]).includes(value);
}

const labelOf = <T extends string>(list: readonly { key: T; label: string }[], key: T): string =>
  list.find((item) => item.key === key)?.label ?? key;
export const bodyPartLabel = (key: BodyPart) => labelOf(BODY_PARTS, key);
export const equipmentKindLabel = (key: EquipmentKind) => labelOf(EQUIPMENT_KINDS, key);
export const exerciseLogTypeLabel = (key: ExerciseLogType) => labelOf(EXERCISE_LOG_TYPES, key);

// ---------- Name and aliases (Entscheidung 8; the database's checks) ----------

export const CATALOG_NAME_MAX = 60;
export const CATALOG_ALIAS_MAX = 40;
export const CATALOG_ALIASES_MAX = 20;

// [[:cntrl:]] of Postgres.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
/** Characters as Postgres counts them (code points). */
const length = (text: string) => [...text].length;

/** "Name fehlt" or "Höchstens 60 Zeichen"; undefined when the name can be saved (AC-015). */
export function catalogNameProblem(name: string): string | undefined {
  const clean = name.trim();
  if (clean === '' || CONTROL.test(clean)) return 'Name fehlt';
  if (length(clean) > CATALOG_NAME_MAX) return `Höchstens ${CATALOG_NAME_MAX} Zeichen`;
  return undefined;
}

/** An entry of the same normalised name (unique name_key), other than `ownId` (AC-011, AC-018). */
export function findDuplicateCatalogEntry<T extends { id: Id; name: string }>(
  name: string,
  entries: readonly T[],
  ownId?: Id,
): T | undefined {
  const key = normalizeText(name);
  if (key === '') return undefined;
  return entries.find((entry) => entry.id !== ownId && normalizeText(entry.name) === key);
}

/** „bank, BD ,bank“ → ["bank", "BD"]: trimmed, none empty, none twice (ignoring case). */
export function parseAliases(text: string): string[] {
  const aliases: string[] = [];
  for (const part of text.split(',')) {
    const alias = part.trim();
    if (alias !== '' && !aliases.some((other) => other.toLowerCase() === alias.toLowerCase())) {
      aliases.push(alias);
    }
  }
  return aliases;
}

/** At most 20 aliases of 1–40 characters without control characters (AC-015). */
export function aliasesProblem(aliases: readonly string[]): string | undefined {
  if (aliases.length > CATALOG_ALIASES_MAX) return `Höchstens ${CATALOG_ALIASES_MAX} andere Namen`;
  if (aliases.some((alias) => length(alias) > CATALOG_ALIAS_MAX || CONTROL.test(alias))) {
    return `Ein anderer Name hat höchstens ${CATALOG_ALIAS_MAX} Zeichen`;
  }
  return undefined;
}

// ---------- Search and lists ----------

/** „Suchen oder anlegen“ over names and aliases (AC-009 to AC-011). */
export function searchCatalog<T extends { id: Id; name: string; aliases: string[] }>(
  query: string,
  entries: readonly T[],
): SearchOrCreateResult<T> {
  const items = entries.map((entry) => ({ ...entry, synonyms: entry.aliases }));
  const result = matchSearchOrCreate(query, items, { limit: entries.length });
  const original = new Map(entries.map((entry) => [entry.id, entry]));
  const back = (item: (typeof items)[number]): T => original.get(item.id) ?? (item as T);
  return {
    ...result,
    matches: result.matches.map((match) => ({ ...match, item: back(match.item) })),
    exact: result.exact ? back(result.exact) : undefined,
    similar: result.similar ? back(result.similar) : undefined,
  };
}

/** How many exercises „Übung verknüpfen“ offers at once. */
export const EQUIPMENT_LINK_HITS = 6;

/**
 * „Übung verknüpfen …“ in „Gerät bearbeiten“ (spec 0201, REQ-017): the exercises matching the
 * search that are not on this device yet, those without any device first (the Startkatalog has many
 * of them, e.g. „Beinpresse“), at most six. No search, no hits.
 */
export function equipmentLinkHits(
  query: string,
  exercises: readonly Exercise[],
  equipmentId: Id,
): Exercise[] {
  if (query.trim() === '') return [];
  const candidates = exercises.filter((exercise) => exercise.equipmentId !== equipmentId);
  const found = searchCatalog(query, candidates).matches.map((match) => match.item);
  const free = (exercise: Exercise) => (exercise.equipmentId === undefined ? 0 : 1);
  return [...found].sort((a, b) => free(a) - free(b)).slice(0, EQUIPMENT_LINK_HITS);
}

export interface CatalogGroup<T> {
  key: string;
  label: string;
  items: T[];
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'de-DE', { sensitivity: 'base' });

function groupBy<T extends { name: string }>(
  entries: readonly T[],
  groups: readonly { key: string; label: string }[],
  keyOf: (entry: T) => string | undefined,
  restLabel: string,
): CatalogGroup<T>[] {
  const rest = { key: 'none', label: restLabel };
  return [...groups, rest]
    .map((group) => ({
      ...group,
      items: entries.filter((entry) => (keyOf(entry) ?? rest.key) === group.key).sort(byName),
    }))
    .filter((group) => group.items.length > 0);
}

/** AC-008: the exercises under their first Körperteil, in catalogue order; names alphabetical. */
export function exerciseGroups(exercises: readonly Exercise[]): CatalogGroup<Exercise>[] {
  return groupBy(exercises, BODY_PARTS, (exercise) => exercise.bodyParts[0], 'Ohne Körperteil');
}

/** AC-016: the devices under their Art; own ones without an Art last. */
export function equipmentGroups(equipment: readonly Equipment[]): CatalogGroup<Equipment>[] {
  return groupBy(equipment, EQUIPMENT_KINDS, (device) => device.kind, 'Ohne Art');
}

/** „Gewicht × Wdh. · Langhantel“ (AC-008); without a device only the Erfassungsart. */
export function exerciseSubtitle(
  exercise: Exercise,
  equipmentById: Readonly<Record<Id, Equipment | undefined>>,
): string {
  const device = exercise.equipmentId ? equipmentById[exercise.equipmentId] : undefined;
  return [exerciseLogTypeLabel(exercise.logType), device?.name].filter(Boolean).join(' · ');
}

// ---------- Sportarten from the table (Entscheidung 13) ----------

/**
 * Name and symbol of a key from the household's Sportarten (AC-001); before they are loaded the
 * fixed list; a key neither knows shows as „Sonstiges“ and keeps its key (AC-004).
 */
export function sportTypeOf(key: string, sportTypes: readonly SportType[]): SportTypeView {
  const own = sportTypes.find((sport) => sport.key === key);
  if (own) return { key, name: own.name, icon: own.icon, known: true };
  return sportType(key);
}

/** The household's keys by `sort`; the fixed list while the table is not loaded. */
export function sportTypeKeys(sportTypes: readonly SportType[]): string[] {
  if (sportTypes.length === 0) return SPORT_TYPES.map((sport) => sport.key);
  return [...sportTypes].sort((a, b) => a.sort - b.sort).map((sport) => sport.key);
}
