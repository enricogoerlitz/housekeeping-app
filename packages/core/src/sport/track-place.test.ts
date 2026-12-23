// Spec 0232, REQ-009: a field of the Strecke that was open at a reload.
import { describe, expect, it } from 'vitest';

import { WorkoutSchema, type Workout } from '../workouts';
import { withLaps } from './laps';
import {
  enterTrackPlace,
  KeptTrackFieldSchema,
  resumeOpenField,
  trackPlaceText,
  type TrackPlace,
} from './track-place';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const run: Workout = withLaps(
  WorkoutSchema.parse({
    id: uuid(1),
    householdId: uuid(2),
    memberId: uuid(3),
    sportKey: 'running',
    name: null,
    date: '2026-12-23',
    status: 'done',
    durationS: 1800,
    note: null,
    exercises: [],
    track: { distanceM: 5000, splits: [{ distanceM: 1000, durationS: 352 }] },
    editedAt: '2026-12-23T10:00:00.000Z',
  }),
  [{ kind: 'lap', distanceM: 400, durationS: 105 }],
);
const distance: TrackPlace = { kind: 'cell', cell: 'distance' };

describe('places of a Strecke (0232)', () => {
  it('reads and enters a value, a Kilometerzeit and an Abschnitt', () => {
    const places: [TrackPlace, string, string, string][] = [
      [distance, '5', '5,2', '5,2'],
      [{ kind: 'split', index: 0 }, '5:52', '5,40', '5:40'],
      [{ kind: 'lap', index: 0, cell: 'distance' }, '400', '800', '800'],
      [{ kind: 'lap', index: 0, cell: 'time' }, '1:45', '1,50', '1:50'],
    ];
    for (const [place, shown, typed, after] of places) {
      expect(trackPlaceText(run, place)).toBe(shown);
      const entry = enterTrackPlace(run, place, typed);
      expect('workout' in entry && trackPlaceText(entry.workout, place)).toBe(after);
    }
    expect(trackPlaceText(run, { kind: 'lap', index: 5, cell: 'time' })).toBe('');
  });

  it('AC-028: enters what was typed when the value is still the one from before', () => {
    const open = { place: distance, before: '5', text: '5,2' };
    expect(resumeOpenField(run, open)?.track?.distanceM).toBe(5200);
    // Saved in time, or changed by Nadja meanwhile: nothing.
    const saved = { ...run, track: { ...run.track, distanceM: 5200 } };
    expect(resumeOpenField(saved, open)).toBeUndefined();
    const hers = { ...run, track: { ...run.track, distanceM: 6000 } };
    expect(resumeOpenField(hers, open)).toBeUndefined();
  });

  it('AC-028: what the tab kept is checked before it is used', () => {
    const open = { workoutId: uuid(1), at: 1, place: distance, before: '5', text: '5,2' };
    expect(KeptTrackFieldSchema.safeParse(open).success).toBe(true);
    for (const broken of [
      null,
      { ...open, place: { kind: 'cell', cell: 'constructor' } },
      { ...open, place: { kind: 'lap', index: -1, cell: 'time' } },
      { ...open, text: 5 },
    ]) {
      expect(KeptTrackFieldSchema.safeParse(broken).success).toBe(false);
    }
  });

  it('AC-029: half a value is not entered', () => {
    for (const text of ['5,', 'x', '99999']) {
      expect(resumeOpenField(run, { place: distance, before: '5', text })).toBeUndefined();
    }
    const time: TrackPlace = { kind: 'cell', cell: 'time' };
    expect(resumeOpenField(run, { place: time, before: '30:00', text: '28,3' })).toBeUndefined();
  });
});
