// Spec 0232: one name for every cell of a Strecke (a value, a Kilometerzeit, an Abschnitt), so the page
// enters them all the same way and a field that was open at a reload is entered afterwards (REQ-009).
import { z } from 'zod';

import type { Workout } from '../workouts';
import { enterLapCell, readLaps } from './laps';
import {
  enterSplitTime,
  enterTrackCell,
  trackCellText,
  type TrackCell,
  type TrackEntry,
} from './track';
import { formatDuration } from './units';

const CELLS = [
  'time',
  'distance',
  'avgHr',
  'maxHr',
  'watts',
  'cadence',
  'stride',
  'kcal',
  'elevation',
  'goal',
] as const satisfies readonly TrackCell[];
const index = z.int().min(0).max(1000);
const TrackPlaceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cell'), cell: z.enum(CELLS) }),
  z.object({ kind: z.literal('split'), index }),
  z.object({ kind: z.literal('lap'), index, cell: z.enum(['distance', 'time']) }),
]);
export type TrackPlace = z.infer<typeof TrackPlaceSchema>;

/** What the cell shows; empty for no value. */
export function trackPlaceText(workout: Workout, place: TrackPlace): string {
  if (place.kind === 'cell') return trackCellText(workout, place.cell);
  const piece =
    place.kind === 'split'
      ? workout.track?.splits?.[place.index]
      : readLaps(workout.track)[place.index];
  const value =
    place.kind === 'lap' && place.cell === 'distance' ? piece?.distanceM : piece?.durationS;
  if (value === undefined) return '';
  return place.kind === 'lap' && place.cell === 'distance' ? String(value) : formatDuration(value);
}

export function enterTrackPlace(workout: Workout, place: TrackPlace, text: string): TrackEntry {
  if (place.kind === 'cell') return enterTrackCell(workout, place.cell, text);
  if (place.kind === 'split') return enterSplitTime(workout, place.index, text);
  return enterLapCell(workout, place.index, place.cell, text);
}

/** A cell that was open when the page went: what it showed before and what was typed. */
const OpenTrackFieldSchema = z.object({
  place: TrackPlaceSchema,
  before: z.string().max(200),
  text: z.string().max(200),
});
export type OpenTrackField = z.infer<typeof OpenTrackFieldSchema>;

/** As the browser tab keeps it: with its training and when (milliseconds). */
export const KeptTrackFieldSchema = OpenTrackFieldSchema.extend({
  workoutId: z.string(),
  at: z.number(),
});
export type KeptTrackField = z.infer<typeof KeptTrackFieldSchema>;

/**
 * AC-028: the training with the open field entered after a reload; undefined when it is not whole
 * (AC-029), was saved in time, or somebody changed that value meanwhile.
 */
export function resumeOpenField(workout: Workout, open: OpenTrackField): Workout | undefined {
  if (trackPlaceText(workout, open.place) !== open.before) return undefined;
  const entry = enterTrackPlace(workout, open.place, open.text);
  return 'error' in entry ? undefined : entry.workout;
}
