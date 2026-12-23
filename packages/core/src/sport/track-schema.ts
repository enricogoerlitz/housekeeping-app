// The Strecke of a training (spec 0139, REQ-001, Entscheidung 3): distance, Belastung, pulse,
// elevation, calories, cadence and Teilstrecken; spec 0161: watts, stride and goal. The time of the
// Strecke is the training's duration.
// The limits are the database's (private.workout_track_valid in
// supabase/migrations/…_workouts_track.sql), so a Strecke this schema takes is not refused for its
// shape. Only zod here: workouts.ts imports this at load time.
import { z } from 'zod';

import { NOT_IN_LINE } from './route-schema';

export const TRACK_DISTANCE_MAX_M = 1_000_000;
export const SPLIT_DISTANCE_MAX_M = 100_000;
export const SPLIT_DURATION_MAX_S = 86_400;
export const TRACK_SPLITS_MAX = 100;
export const HEART_RATE_MIN = 20;
export const HEART_RATE_MAX = 250;
export const ELEVATION_MAX_M = 10_000;
export const KCAL_MAX = 20_000;
export const CADENCE_MAX = 400;
/** Spec 0161, Entscheidung 6: average power, measured stride and the goal of a run. */
export const WATTS_MAX = 2000;
export const STRIDE_MIN_CM = 30;
export const STRIDE_MAX_CM = 300;
export const TRACK_GOAL_MAX = 80;
/** The Strecke as the database measures it (UTF-8 bytes of its jsonb text). */
export const TRACK_MAX_BYTES = 16_384;

/** G1, G2, Intervalle, Wettkampf (concept, section 6); other keys of newer versions are kept. */
export const TRACK_INTENSITIES = [
  { key: 'g1', label: 'G1' },
  { key: 'g2', label: 'G2' },
  { key: 'intervals', label: 'Intervalle' },
  { key: 'race', label: 'Wettkampf' },
] as const;

const SPLIT_KEYS = ['distanceM', 'durationS'];
const TRACK_KEYS = [
  'distanceM',
  'intensity',
  'avgHr',
  'maxHr',
  'elevationM',
  'kcal',
  'cadence',
  'watts',
  'strideCm',
  'goal',
  'laps',
  'splits',
];

/** Fields of newer versions keep only scalar values, as the database allows (spec 0132, 12). */
const scalarExtras =
  (known: readonly string[]) =>
  (value: Record<string, unknown>): boolean =>
    Object.entries(value).every(
      ([key, item]) => known.includes(key) || item === null || typeof item !== 'object',
    );

/** A Teilstrecke: its distance and its time. */
export const TrackSplitSchema = z
  .looseObject({
    distanceM: z.int().min(1).max(SPLIT_DISTANCE_MAX_M),
    durationS: z.int().min(1).max(SPLIT_DURATION_MAX_S),
  })
  .refine(scalarExtras(SPLIT_KEYS));

const heartRate = z.int().min(HEART_RATE_MIN).max(HEART_RATE_MAX);

export const WorkoutTrackSchema = z
  .looseObject({
    distanceM: z.int().min(1).max(TRACK_DISTANCE_MAX_M).optional(),
    intensity: z
      .string()
      .regex(/^[a-z0-9_]{1,20}$/)
      .optional(),
    avgHr: heartRate.optional(),
    maxHr: heartRate.optional(),
    /** Elevation gain in metres. */
    elevationM: z.int().min(0).max(ELEVATION_MAX_M).optional(),
    /** Calories as measured (a watch); an estimate is never stored (Entscheidung 7). */
    kcal: z.int().min(0).max(KCAL_MAX).optional(),
    /** Steps per minute. */
    cadence: z.int().min(0).max(CADENCE_MAX).optional(),
    /** Spec 0161: average power in whole watts. */
    watts: z.int().min(0).max(WATTS_MAX).optional(),
    /** Spec 0161: the measured stride length in whole centimetres (Apple Fitness). */
    strideCm: z.int().min(STRIDE_MIN_CM).max(STRIDE_MAX_CM).optional(),
    /** Spec 0161: the goal of the run as free text („Ø 7'30'' 5 km“), one line. */
    goal: z
      .string()
      .refine(
        (goal) =>
          /[^ ]/.test(goal) && [...goal].length <= TRACK_GOAL_MAX && !NOT_IN_LINE.test(goal),
      )
      .optional(),
    splits: z.array(TrackSplitSchema).max(TRACK_SPLITS_MAX).optional(),
    /**
     * Spec 0232, REQ-007: the Abschnitte as one text (sport/laps.ts). Read tolerantly like `unsure`
     * of a set: the database takes any scalar there, and one the device cannot read is no lap.
     */
    laps: z.preprocess(
      (value) => (typeof value === 'string' ? value : undefined),
      z.string().optional(),
    ),
  })
  .refine(scalarExtras(TRACK_KEYS));

export type WorkoutTrack = z.infer<typeof WorkoutTrackSchema>;
export type TrackSplit = z.infer<typeof TrackSplitSchema>;
