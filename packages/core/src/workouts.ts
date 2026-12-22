import { z } from 'zod';

import { ROUTES_MAX, ROUTES_MAX_BYTES, WorkoutRouteSchema } from './sport/route-schema';
import { TRACK_MAX_BYTES, WorkoutTrackSchema } from './sport/track-schema';
import { COUNT_MAX, METERS_MAX, SET_DURATION_MAX_S, WEIGHT_MAX_KG } from './sport/units';
import { isSportKey, SPORT_TYPES, type SportKey } from './sport-types';
import { addDays } from './dates';
import { compareTimestamps } from './sync-delta';
import type { ISODate } from './types';

// The Trainingseinheit as one document (spec 0111, Entscheidung 1; ADR-0024): the device checks it
// before queueing and when reading it back. The limits are the database's (workouts_doc_valid,
// private.guard_workout in supabase/migrations/…_workouts_training_mode.sql, spec 0132), so a
// document this schema accepts is not refused for its shape.

export const WORKOUT_NAME_MAX = 80;
export const WORKOUT_NOTE_MAX = 2000;
export const WORKOUT_DURATION_MIN_S = 60;
export const WORKOUT_DURATION_MAX_S = 86_400;
export const WORKOUT_EXERCISES_MAX = 50;
export const WORKOUT_SETS_MAX = 50;
/** Name, note and exercises together, as the database measures them (UTF-8 bytes of jsonb text). */
export const WORKOUT_TEXT_MAX_BYTES = 65_536;
export const WORKOUT_CAPTURE_MAX = 4000;
export const WORKOUT_EXERCISE_NAME_MAX = 60;
/** A Notiz at a set or an exercise (spec 0148, REQ-002). */
export const WORKOUT_ITEM_NOTE_MAX = 500;
/** Stored pictures of the Mitschrift per training (spec 0135, REQ-006). */
export const WORKOUT_CAPTURE_PHOTOS_MAX = 10;
/** The day of a Termin a training links to, as the database allows it (spec 0136, REQ-003). */
export const OCCURRENCE_DATE_MIN = '2020-01-01';
export const OCCURRENCE_DATE_MAX = '2100-12-31';
/**
 * Spec 0148, REQ-001: „geplant“ (nothing done yet) or „gemacht“; it follows the content
 * (`settleStatus`), nothing runs and nothing has to be finished.
 */
export const WORKOUT_STATUSES = ['planned', 'done'] as const;
/** How far ahead a training can lie, in days (spec 0140, Entscheidung 2; spec 0148, Entscheidung 2). */
export const PLAN_DAYS_AHEAD = 365;
export type WorkoutStatus = (typeof WORKOUT_STATUSES)[number];

// [[:cntrl:]] of Postgres; and the Notiz rule of the database: control and invisible or
// direction-changing characters, the line break allowed.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const CONTROL_BUT_NEWLINE =
  /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;

/** Characters as Postgres counts them (code points). */
const length = (text: string) => [...text].length;

function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Bytes of the value printed as Postgres prints jsonb: a space after every ':' and ','. */
export function jsonbTextBytes(value: unknown): number {
  if (Array.isArray(value)) {
    const items = value.map(jsonbTextBytes);
    return 2 + items.reduce((sum, bytes) => sum + bytes, 0) + 2 * Math.max(items.length - 1, 0);
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    const bytes = entries.reduce(
      (sum, [key, item]) => sum + utf8Bytes(JSON.stringify(key)) + 2 + jsonbTextBytes(item),
      0,
    );
    return 2 + bytes + 2 * Math.max(entries.length - 1, 0);
  }
  return utf8Bytes(JSON.stringify(value) ?? 'null');
}

/** Notiz and Mitschrift: 1 to `max` characters, line breaks allowed, no other control characters. */
export const textValid = (text: string, max: number) =>
  length(text) >= 1 && length(text) <= max && !CONTROL_BUT_NEWLINE.test(text);

/**
 * Fields this version does not know keep only scalar values, as the database allows (spec 0132,
 * Entscheidung 12 and 13), so a document the device takes is never refused for its shape.
 */
const scalarExtras =
  (known: readonly string[]) =>
  (value: Record<string, unknown>): boolean =>
    Object.entries(value).every(
      ([key, item]) => known.includes(key) || item === null || typeof item !== 'object',
    );
const SET_KEYS = [
  'id',
  'reps',
  'weightKg',
  'durationS',
  'distanceM',
  'attempts',
  'doneAt',
  'note',
  'unsure',
  'planReps',
  'planWeightKg',
  'planDurationS',
  'planDistanceM',
  'planAttempts',
];
const EXERCISE_KEYS = ['id', 'exerciseId', 'name', 'logType', 'addedWeight', 'note', 'sets'];

/** Spec 0148, REQ-002: the Notiz of a set or an exercise. */
const itemNote = z.string().refine((note) => textValid(note, WORKOUT_ITEM_NOTE_MAX));

/** Spec 0149, REQ-005: the values of a set that may be marked as read unsure. */
export const SET_UNSURE_FIELDS = ['reps', 'weightKg', 'durationS', 'distanceM'] as const;
export type SetUnsureField = (typeof SET_UNSURE_FIELDS)[number];

/**
 * Spec 0149, Entscheidung 1: the marks as one text („weightKg“, „reps weightKg“), each field once;
 * a list would be an object, which the database refuses at a set. Read tolerantly: the database
 * takes any scalar there (a newer app, another member), and a set the device cannot read would
 * empty the whole training. Unknown names and repeats are dropped, anything else is no mark.
 */
const unsureText = z.preprocess((value) => {
  if (typeof value !== 'string') return undefined;
  const known = value
    .split(' ')
    .filter((field) => (SET_UNSURE_FIELDS as readonly string[]).includes(field));
  return known.length === 0 ? undefined : [...new Set(known)].join(' ');
}, z.string().optional());

/**
 * Spec 0154, Entscheidung 11: a value of the plan a done set had while open. Read tolerantly like
 * `unsure`: the database takes any scalar there, and one the device cannot read is dropped rather
 * than emptying the training.
 */
const planValue = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (schema.safeParse(value).success ? value : undefined), schema.optional());

/** A Satz: each value optional, as the Erfassungsart needs it; limits of spec 0132, REQ-005. */
export const WorkoutSetSchema = z
  .looseObject({
    id: z.uuid(),
    reps: z.int().min(0).max(COUNT_MAX).optional(),
    weightKg: z.number().min(0).max(WEIGHT_MAX_KG).optional(),
    durationS: z.int().min(0).max(SET_DURATION_MAX_S).optional(),
    distanceM: z.number().min(0).max(METERS_MAX).optional(),
    /** „Versuch“ (spec 0132, REQ-004). */
    attempts: z.int().min(0).max(COUNT_MAX).optional(),
    /** When the set was ticked off; absent = open, a planned set (spec 0148, REQ-001). */
    doneAt: z.iso.datetime({ offset: true }).optional(),
    note: itemNote.optional(),
    /** Spec 0149, REQ-005: values read unsure from the Mitschrift, shown yellow until confirmed. */
    unsure: unsureText,
    /**
     * Spec 0154, REQ-017 (R-42): the values a done set had while it was open, its plan; absent when
     * it had none. An open set's own values are its plan.
     */
    planReps: planValue(z.int().min(0).max(COUNT_MAX)),
    planWeightKg: planValue(z.number().min(0).max(WEIGHT_MAX_KG)),
    planDurationS: planValue(z.int().min(0).max(SET_DURATION_MAX_S)),
    planDistanceM: planValue(z.number().min(0).max(METERS_MAX)),
    planAttempts: planValue(z.int().min(0).max(COUNT_MAX)),
  })
  .refine(scalarExtras(SET_KEYS));

/**
 * An exercise (Übung) with its sets; the name is a copy, so the catalogue can change. `exerciseId`
 * points to the Übung of the catalogue (spec 0130, Entscheidung 15); deleting that entry leaves it
 * pointing nowhere and the training shows the copied name (REQ-005). Spec 0132: the Erfassungsart
 * as a copy (`logType`, any text so a newer one survives, Entscheidung 11). Spec 0148:
 * „Zusatzgewicht“ (`addedWeight`) and a Notiz. Both schemas keep fields they do not know
 * (Entscheidung 12), so an older version does not drop what a newer one wrote.
 */
export const WorkoutExerciseSchema = z
  .looseObject({
    id: z.uuid(),
    exerciseId: z.uuid().nullable().optional(),
    name: z.string().min(1).max(WORKOUT_EXERCISE_NAME_MAX),
    logType: z.string().min(1).max(40).optional(),
    addedWeight: z.literal(true).optional(),
    note: itemNote.optional(),
    sets: z.array(WorkoutSetSchema).max(WORKOUT_SETS_MAX),
  })
  .refine(scalarExtras(EXERCISE_KEYS));

export const WorkoutSchema = z
  .object({
    id: z.uuid(),
    householdId: z.uuid(),
    /** null once the person left the household ("Ehemaliges Mitglied", REQ-009). */
    memberId: z.uuid().nullable(),
    /** Any key, so a key of a newer app version survives a change (AC-011). */
    sportKey: z.string().min(1),
    name: z
      .string()
      // Not blank as Postgres' btrim sees it (spaces only), at most 80 characters, one line.
      .refine(
        (name) => /[^ ]/.test(name) && length(name) <= WORKOUT_NAME_MAX && !CONTROL.test(name),
      )
      .nullable(),
    /** The device's calendar day (Entscheidung 7; spec 0132, Entscheidung 22). */
    date: z.iso.date(),
    /**
     * Spec 0148, REQ-001: set from the content by `settleStatus`. A document of spec 0111 reads as
     * finished; a stored queue entry of the Trainingsmodus („running“) as planned, the next change
     * settles it.
     */
    status: z.preprocess(
      (value) => (value === undefined ? 'done' : value === 'running' ? 'planned' : value),
      z.enum(WORKOUT_STATUSES),
    ),
    /** Whole seconds (Entscheidung 8); optional at every status (spec 0148, Entscheidung 3). */
    durationS: z.int().min(WORKOUT_DURATION_MIN_S).max(WORKOUT_DURATION_MAX_S).nullable(),
    note: z
      .string()
      .refine((note) => textValid(note, WORKOUT_NOTE_MAX))
      .nullable(),
    /** The Mitschrift (spec 0132, REQ-009). */
    capture: z
      .string()
      .refine((capture) => textValid(capture, WORKOUT_CAPTURE_MAX))
      .nullable()
      .default(null),
    exercises: z.array(WorkoutExerciseSchema).max(WORKOUT_EXERCISES_MAX),
    /** When the device changed it; the later change wins (ADR-0024, 3). */
    editedAt: z.iso.datetime({ offset: true }),
    /** Who changed it last; set by the server, never sent (spec 0132, Entscheidung 19). */
    updatedBy: z.uuid().nullable().optional(),
    /**
     * The pictures of the Mitschrift that were read, each only as its small version
     * (`<household>/workouts/<id>/<uuid>.jpg`, spec 0135, REQ-006). Absent = none.
     */
    capturePhotos: z.array(z.string()).max(WORKOUT_CAPTURE_PHOTOS_MAX).optional(),
    /**
     * Spec 0136, REQ-001: the calendar entry it was trained at: a single entry, or a Termin of a
     * series by the series and the day its rule gives it. At most one of the two; null once the
     * entry or series is deleted (REQ-002).
     */
    planEntryId: z.uuid().nullable().default(null),
    seriesId: z.uuid().nullable().default(null),
    occurrenceDate: z.iso
      .date()
      .refine((day) => day >= OCCURRENCE_DATE_MIN && day <= OCCURRENCE_DATE_MAX)
      .nullable()
      .default(null),
    /**
     * The Strecke (spec 0139, REQ-001): distance, pulse, Teilstrecken …; its time is `durationS`.
     * null = none. Absent (a document of an older version, e.g. a stored queue entry) = unknown:
     * it is sent without the key, and the server keeps the stored Strecke (AC-004).
     */
    track: WorkoutTrackSchema.nullable().optional(),
    /**
     * The Routen (spec 0144, REQ-001): Boulder or Kletterrouten in the order they were added.
     * Absent (a document of an older version, e.g. a stored queue entry, or a list this version
     * cannot read) = unknown: it is sent without the key, and the server keeps the stored ones.
     */
    routes: z.array(WorkoutRouteSchema).max(ROUTES_MAX).optional(),
    /**
     * Spec 0143, REQ-001: the trainings with the same group are gone through together
     * („Gemeinsam trainieren“). Absent or null = none; the server keeps a stored group then
     * (Entscheidung 2).
     */
    groupId: z.uuid().nullable().optional(),
    /** Spec 0143: the training this one was copied from („Für mich kopieren“, „Auch für Nadja“). */
    copiedFromId: z.uuid().nullable().optional(),
  })
  .refine((workout) => workout.copiedFromId !== workout.id, {
    message: 'own_copy',
    path: ['copiedFromId'],
  })
  .refine(
    (workout) =>
      (workout.capturePhotos ?? []).every((path) => isCapturePhotoPath(path, workout)) &&
      new Set(workout.capturePhotos ?? []).size === (workout.capturePhotos ?? []).length,
    { message: 'capture_photos', path: ['capturePhotos'] },
  )
  .refine(
    (workout) =>
      (workout.seriesId === null) === (workout.occurrenceDate === null) &&
      !(workout.planEntryId !== null && workout.seriesId !== null),
    { message: 'link', path: ['planEntryId'] },
  )
  .refine(
    (workout) =>
      jsonbTextBytes(workout.exercises) +
        utf8Bytes(workout.name ?? '') +
        utf8Bytes(workout.note ?? '') +
        utf8Bytes(workout.capture ?? '') <=
      WORKOUT_TEXT_MAX_BYTES,
    { message: 'too_large', path: ['exercises'] },
  )
  .refine((workout) => !workout.track || jsonbTextBytes(workout.track) <= TRACK_MAX_BYTES, {
    message: 'too_large',
    path: ['track'],
  })
  .refine((workout) => !workout.routes || jsonbTextBytes(workout.routes) <= ROUTES_MAX_BYTES, {
    message: 'too_large',
    path: ['routes'],
  });

export type Workout = z.infer<typeof WorkoutSchema>;

/**
 * Spec 0140, AC-002: the day of a planned training, from the past up to a year ahead; the
 * database allows one day more (its UTC day). Undefined when it can be planned.
 */
export function planDateProblem(date: ISODate, today: ISODate): string | undefined {
  return date > addDays(today, PLAN_DAYS_AHEAD) ? 'Höchstens ein Jahr im Voraus' : undefined;
}

const UUID_PART = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CAPTURE_PHOTO = new RegExp(`^(${UUID_PART})/workouts/(${UUID_PART})/${UUID_PART}\\.jpg$`);

/** A stored picture of this training's Mitschrift (the rule of workouts_capture_photos_valid). */
export function isCapturePhotoPath(
  path: string,
  workout: { householdId: string; id: string },
): boolean {
  const match = CAPTURE_PHOTO.exec(path);
  return match?.[1] === workout.householdId && match[2] === workout.id;
}
export type WorkoutExercise = z.infer<typeof WorkoutExerciseSchema>;
export type WorkoutSet = z.infer<typeof WorkoutSetSchema>;

/**
 * REQ-004: newest first, by the day of the training, then by its last change; the same day and
 * time by id, so every device shows the same order. Returns a new array.
 */
export function sortWorkouts<T extends Workout>(workouts: readonly T[]): T[] {
  return [...workouts].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      compareTimestamps(b.editedAt, a.editedAt) ||
      (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
}

/**
 * REQ-002, AC-007: the sports of the newest trainings, each once, filled up with the first sports
 * of SPORT_TYPES (no history: the first three). A key this version does not know (AC-011) is no
 * quick start: it would show and save as "Sonstiges" with a key the server may not take.
 */
export function recentSportKeys(workouts: readonly Workout[], limit = 3): SportKey[] {
  const keys: SportKey[] = [];
  const candidates = [
    ...sortWorkouts(workouts.filter((workout) => workout.status !== 'planned')).map(
      (workout) => workout.sportKey,
    ),
    ...SPORT_TYPES.map((sport) => sport.key),
  ];
  for (const key of candidates) {
    if (keys.length >= limit) break;
    if (isSportKey(key) && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

/**
 * Spec 0201, REQ-004 (SC11-06): the editedAt of a change built on the state `seen` — the device's
 * clock, or 1 ms after `seen` when the clock is not after it (another device's clock ran ahead),
 * so the server never takes the change for an older one (ADR-0024, 3).
 */
export function laterEditedAt(now: string, seen: string | undefined): string {
  if (seen === undefined || compareTimestamps(now, seen) > 0) return now;
  return new Date(Math.floor(Date.parse(seen)) + 1).toISOString();
}
