import { describe, expect, it } from 'vitest';

import { COUNT_MAX, METERS_MAX, SET_DURATION_MAX_S, WEIGHT_MAX_KG } from './sport/units';
import {
  SPLIT_DISTANCE_MAX_M,
  SPLIT_DURATION_MAX_S,
  TRACK_DISTANCE_MAX_M,
  TRACK_SPLITS_MAX,
} from './sport/track-schema';
import { ROUTE_COLORS, ROUTE_RESULTS, ROUTES_MAX } from './sport/route-schema';
import {
  CAPTURE_ROUTE_COLORS,
  CAPTURE_ROUTE_RESULTS,
  CAPTURE_UNSURE_FIELDS,
  CaptureExerciseSchema,
  CaptureRunSchema,
  CaptureSetSchema,
  WORKOUT_CAPTURE_LIMITS,
  WorkoutCaptureRequestSchema,
} from './workout-capture-contract';
import {
  SET_UNSURE_FIELDS,
  WORKOUT_CAPTURE_MAX,
  WORKOUT_ITEM_NOTE_MAX,
  WORKOUT_EXERCISE_NAME_MAX,
  WORKOUT_EXERCISES_MAX,
  WORKOUT_SETS_MAX,
} from './workouts';

const jpeg = 'data:image/jpeg;base64,/9j/4AAQ';
const request = (change: Record<string, unknown> = {}) =>
  WorkoutCaptureRequestSchema.safeParse({
    householdId: 'h1',
    text: 'bank wie geplant',
    photos: [],
    exercises: [],
    ...change,
  }).success;

describe('the contract of ai-workout-capture (spec 0135)', () => {
  it('keeps the limits of core', () => {
    expect(WORKOUT_CAPTURE_LIMITS.text).toBe(WORKOUT_CAPTURE_MAX);
    expect(WORKOUT_CAPTURE_LIMITS.exercises).toBe(WORKOUT_EXERCISES_MAX);
    expect(WORKOUT_CAPTURE_LIMITS.name).toBe(WORKOUT_EXERCISE_NAME_MAX);
    expect(WORKOUT_CAPTURE_LIMITS.sets).toBe(WORKOUT_SETS_MAX);
    expect(CaptureSetSchema.safeParse({ reps: COUNT_MAX, weightKg: WEIGHT_MAX_KG }).success).toBe(
      true,
    );
    expect(
      CaptureSetSchema.safeParse({ durationS: SET_DURATION_MAX_S, distanceM: METERS_MAX }).success,
    ).toBe(true);
    expect(CaptureSetSchema.safeParse({ weightKg: WEIGHT_MAX_KG + 1 }).success).toBe(false);
  });

  it('spec 0149, AC-016: a set may carry unsure fields and a note, an exercise a note', () => {
    expect(WORKOUT_CAPTURE_LIMITS.itemNote).toBe(WORKOUT_ITEM_NOTE_MAX);
    expect(CAPTURE_UNSURE_FIELDS).toEqual(SET_UNSURE_FIELDS);
    expect(
      CaptureSetSchema.safeParse({ reps: 8, unsure: ['reps'], note: 'war schwer' }).success,
    ).toBe(true);
    expect(CaptureSetSchema.safeParse({ reps: 8, unsure: ['weight'] }).success).toBe(false);
    expect(CaptureSetSchema.safeParse({ note: 'x'.repeat(501) }).success).toBe(false);
    expect(
      CaptureExerciseSchema.safeParse({ name: 'Bankdrücken', sets: [], note: 'Schulter' }).success,
    ).toBe(true);
  });

  it('spec 0139, AC-030: a too long Teilstrecke passes the contract; the app drops only it', () => {
    expect(WORKOUT_CAPTURE_LIMITS.splits).toBe(TRACK_SPLITS_MAX);
    const split = { distanceM: SPLIT_DISTANCE_MAX_M, durationS: SPLIT_DURATION_MAX_S };
    expect(CaptureRunSchema.safeParse({ splits: [split] }).success).toBe(true);
    expect(
      CaptureRunSchema.safeParse({ splits: [{ ...split, distanceM: SPLIT_DISTANCE_MAX_M + 1 }] })
        .success,
    ).toBe(true);
    expect(
      CaptureRunSchema.safeParse({ splits: [{ ...split, distanceM: TRACK_DISTANCE_MAX_M + 1 }] })
        .success,
    ).toBe(false);
    expect(
      CaptureRunSchema.safeParse({ splits: Array.from({ length: 101 }, () => split) }).success,
    ).toBe(false);
    expect(CaptureRunSchema.safeParse({ splits: [{ ...split, pace: 300 }] }).success).toBe(false);
  });

  it('spec 0232, REQ-003, REQ-004: the keys of the Routen and the sign of a new app', () => {
    expect(CAPTURE_ROUTE_COLORS).toEqual(ROUTE_COLORS.map((color) => color.key));
    expect(CAPTURE_ROUTE_RESULTS).toEqual(ROUTE_RESULTS.map((result) => result.key));
    expect(WORKOUT_CAPTURE_LIMITS.routes).toBe(ROUTES_MAX);
    expect(request({ routesAndLaps: true })).toBe(true);
    expect(request({ routesAndLaps: false })).toBe(false);
    expect(request({ routesAndLaps: 'true' })).toBe(false);
  });

  it('AC-034: text or a picture, at most 4 JPEG data URLs and 4 000 characters', () => {
    expect(request()).toBe(true);
    expect(request({ text: '', photos: [jpeg] })).toBe(true);
    expect(request({ text: '  ', photos: [] })).toBe(false);
    expect(request({ photos: [jpeg, jpeg, jpeg, jpeg, jpeg] })).toBe(false);
    expect(request({ photos: ['https://example.com/a.png'] })).toBe(false);
    expect(request({ photos: ['data:image/png;base64,iVBOR'] })).toBe(false);
    expect(request({ text: 'x'.repeat(4001) })).toBe(false);
    expect(request({ extra: true })).toBe(false);
    expect(request({ exercises: Array.from({ length: 51 }, () => 'Bank') })).toBe(false);
  });
});
