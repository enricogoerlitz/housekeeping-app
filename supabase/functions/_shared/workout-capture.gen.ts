// Generated from packages/core/src/workout-capture-contract.ts by `pnpm gen:edge` — do not edit.
// Contract between the app and the edge function ai-workout-capture (spec 0135, REQ-005,
// REQ-010): the Mitschrift lines the app could not read and new pictures go in, exercises with
// sets, run values and a note come back. This file may import only `zod`: `pnpm gen:edge` copies
// it into supabase/functions/_shared/workout-capture.gen.ts for Deno. The limits repeat those of
// packages/core (units.ts, workouts.ts); workout-capture-contract.test.ts keeps them equal.
import { z } from 'zod';

export const WORKOUT_CAPTURE_LIMITS = {
  /** Characters of the text, as the Mitschrift (WORKOUT_CAPTURE_MAX). */
  text: 4000,
  /** Pictures per call (Entscheidung 13). */
  photos: 4,
  /** Names of the training's exercises sent as data (WORKOUT_EXERCISES_MAX). */
  exercises: 50,
  /** Characters of an exercise name (WORKOUT_EXERCISE_NAME_MAX). */
  name: 60,
  /** Exercises in one answer. */
  replyExercises: 30,
  /** Sets of one exercise (WORKOUT_SETS_MAX). */
  sets: 50,
  /** Characters of the note in an answer. */
  note: 500,
  /** Characters of the note of a set or an exercise (WORKOUT_ITEM_NOTE_MAX). */
  itemNote: 500,
  /** Teilstrecken of a run in one answer (TRACK_SPLITS_MAX, spec 0139). */
  splits: 100,
  /** Spec 0232: Routen of a training (ROUTES_MAX) and Abschnitte of a run in one answer. */
  routes: 100,
  laps: 50,
  /** Repetitions of one Abschnitt („6 × 400 m“). */
  lapTimes: 50,
  /** One picture as a data URL (a 1 600 px JPEG is well below 1.5 MB). */
  photoChars: 2_000_000,
} as const;

/** The body of a call; 4 pictures and the text stay below it (Entscheidung 13). */
export const WORKOUT_CAPTURE_MAX_BODY_BYTES = 6 * 1024 * 1024;

const JpegDataUrl = z
  .string()
  .max(WORKOUT_CAPTURE_LIMITS.photoChars)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/);

export const WorkoutCaptureRequestSchema = z
  .strictObject({
    householdId: z.string().min(1).max(64),
    /** The Sportart's key and German name, so the AI knows a run from strength training. */
    sportKey: z.string().min(1).max(40).optional(),
    sportName: z.string().min(1).max(60).optional(),
    /** The lines the app could not read, one per line. */
    text: z.string().max(WORKOUT_CAPTURE_LIMITS.text),
    photos: z.array(JpegDataUrl).max(WORKOUT_CAPTURE_LIMITS.photos),
    /** Names of the exercises already in the training (data only). */
    exercises: z
      .array(z.string().min(1).max(WORKOUT_CAPTURE_LIMITS.name))
      .max(WORKOUT_CAPTURE_LIMITS.exercises),
    /**
     * Spec 0232, REQ-004: this app reads `routes`, `run.laps` and `durationS`. Without it (up to
     * v2026.12.19) the answer keeps the form that app's strict schema takes.
     */
    routesAndLaps: z.literal(true).optional(),
  })
  .refine((request) => request.text.trim() !== '' || request.photos.length > 0, {
    message: 'empty',
    path: ['text'],
  });
export type WorkoutCaptureRequest = z.infer<typeof WorkoutCaptureRequestSchema>;

/** Spec 0149, REQ-005: the values of a set the AI may call unsure (SET_UNSURE_FIELDS). */
export const CAPTURE_UNSURE_FIELDS = ['reps', 'weightKg', 'durationS', 'distanceM'] as const;

export const CaptureSetSchema = z.strictObject({
  reps: z.int().min(0).max(999).optional(),
  weightKg: z.number().min(0).max(1000).optional(),
  durationS: z.int().min(0).max(86_400).optional(),
  distanceM: z.number().min(0).max(100_000).optional(),
  /** Spec 0149, REQ-005: values read unsure (a blurred digit, „25g“, a value far off the others). */
  unsure: z.array(z.enum(CAPTURE_UNSURE_FIELDS)).max(CAPTURE_UNSURE_FIELDS.length).optional(),
  /** Spec 0149, REQ-006: a remark about this set („letzter Satz war schwer“). */
  note: z.string().trim().max(WORKOUT_CAPTURE_LIMITS.itemNote).optional(),
});

export const CaptureExerciseSchema = z.strictObject({
  /** A catalogue name exactly as given, else a short German name. */
  name: z.string().trim().min(1).max(WORKOUT_CAPTURE_LIMITS.name),
  logType: z.enum(['weight_reps', 'reps', 'time', 'distance_time', 'attempts']).optional(),
  sets: z.array(CaptureSetSchema).max(WORKOUT_CAPTURE_LIMITS.sets),
  /** Spec 0149, REQ-006: a remark about the exercise as a whole. */
  note: z.string().trim().max(WORKOUT_CAPTURE_LIMITS.itemNote).optional(),
});

/** REQ-007: a run, ride, swim or hike from a screenshot, as apps up to v2026.12.19 read it. */
const OldCaptureRunSchema = z.strictObject({
  distanceM: z.number().min(0).max(1_000_000).optional(),
  durationS: z.int().min(0).max(86_400).optional(),
  avgHeartRate: z.int().min(20).max(250).optional(),
  maxHeartRate: z.int().min(20).max(250).optional(),
  /** Steps per minute. */
  cadence: z.int().min(0).max(400).optional(),
  elevationGainM: z.int().min(0).max(10_000).optional(),
  kcal: z.int().min(0).max(20_000).optional(),
  /** Spec 0161: average power in watts. */
  avgPowerW: z.int().min(0).max(2000).optional(),
  /** Spec 0161: average stride length in metres. */
  strideLengthM: z.number().min(0).max(3).optional(),
  /**
   * Spec 0139, Entscheidung 15: the Teilstrecken of a splits screen, in order (at most 100, as
   * TRACK_SPLITS_MAX); the app leaves out unusable ones (0 m, 0 s, over 100 km), so one bad
   * Teilstrecke does not cost the whole answer (AC-030).
   */
  splits: z
    .array(
      z.strictObject({
        distanceM: z.number().min(0).max(1_000_000),
        durationS: z.int().min(0).max(86_400),
      }),
    )
    .max(WORKOUT_CAPTURE_LIMITS.splits)
    .optional(),
});

/** Spec 0232, REQ-005: an Abschnitt of an interval run, repeated `times` („6x400 m in 1:45“). */
export const CaptureLapSchema = z.strictObject({
  kind: z.enum(['warmup', 'lap', 'cooldown']),
  times: z.int().min(1).max(WORKOUT_CAPTURE_LIMITS.lapTimes),
  distanceM: z.number().min(0).max(1_000_000).optional(),
  durationS: z.int().min(0).max(86_400).optional(),
  /** The Pause after each repetition; distance and time as far as named. */
  restDistanceM: z.number().min(0).max(1_000_000).optional(),
  restDurationS: z.int().min(0).max(86_400).optional(),
});

export const CaptureRunSchema = OldCaptureRunSchema.extend({
  laps: z.array(CaptureLapSchema).max(WORKOUT_CAPTURE_LIMITS.laps).optional(),
});
export type WorkoutCaptureRun = z.infer<typeof CaptureRunSchema>;

/** Spec 0232, REQ-003: the keys of ROUTE_COLORS and ROUTE_RESULTS. */
export const CAPTURE_ROUTE_COLORS = [
  'yellow',
  'green',
  'blue',
  'red',
  'black',
  'white',
  'purple',
  'orange',
  'pink',
  'grey',
] as const;
export const CAPTURE_ROUTE_RESULTS = ['flash', 'top', 'project', 'fail'] as const;

/** Spec 0232, REQ-003: a Boulder or Kletterroute; without a result it is open. */
export const CaptureRouteSchema = z.strictObject({
  color: z.enum(CAPTURE_ROUTE_COLORS).optional(),
  /** As written („6b+“, „7-“); the app leaves out what is no grade it knows. */
  grade: z.string().trim().max(20).optional(),
  name: z.string().trim().max(WORKOUT_CAPTURE_LIMITS.itemNote).optional(),
  attempts: z.int().min(0).max(999).optional(),
  result: z.enum(CAPTURE_ROUTE_RESULTS).optional(),
  /** Place and remark („an der Höhle“). */
  note: z.string().trim().max(WORKOUT_CAPTURE_LIMITS.itemNote).optional(),
});

/** The answer without `routesAndLaps` in the request (REQ-004). */
export const OldWorkoutCaptureReplySchema = z.strictObject({
  exercises: z.array(CaptureExerciseSchema).max(WORKOUT_CAPTURE_LIMITS.replyExercises),
  run: OldCaptureRunSchema.optional(),
  note: z.string().trim().max(WORKOUT_CAPTURE_LIMITS.note).optional(),
});

export const WorkoutCaptureReplySchema = OldWorkoutCaptureReplySchema.extend({
  run: CaptureRunSchema.optional(),
  routes: z.array(CaptureRouteSchema).max(WORKOUT_CAPTURE_LIMITS.routes).optional(),
  /** Of the training as a whole („90 min bouldern“); a run has its own. */
  durationS: z.int().min(0).max(86_400).optional(),
});
export type WorkoutCaptureReply = z.infer<typeof WorkoutCaptureReplySchema>;
