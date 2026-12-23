// Spec 0232, REQ-008: „Auch für Nadja“ at a shared Strecke.
import { describe, expect, it } from 'vitest';

import { WorkoutSchema, type Workout } from '../workouts';
import { shareTrack, trackBrief, unshareTrack } from './track-share';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hike = (n: number, values: Partial<Workout> = {}): Workout =>
  WorkoutSchema.parse({
    id: uuid(n),
    householdId: uuid(2),
    memberId: uuid(20 + n),
    sportKey: 'hiking',
    name: null,
    date: '2026-12-23',
    status: 'planned',
    durationS: null,
    note: null,
    exercises: [],
    track: null,
    editedAt: '2026-12-23T10:00:00.000Z',
    ...values,
  });
const mine = hike(1, {
  durationS: 11_400,
  track: {
    distanceM: 12_400,
    elevationM: 540,
    intensity: 'g1',
    laps: 'l400/105',
    avgHr: 120,
    kcal: 900,
    goal: 'gemütlich',
  },
});

describe('shareTrack (0232, REQ-008)', () => {
  it('AC-023: what is the same on a shared way, nothing of the own body', () => {
    const hers = shareTrack(mine, hike(3));
    expect(hers?.durationS).toBe(11_400);
    expect(hers?.track).toEqual({
      distanceM: 12_400,
      elevationM: 540,
      intensity: 'g1',
      laps: 'l400/105',
    });
  });

  it('AC-023: still offered when only one of the two was taken before', () => {
    const half = hike(3, { track: { distanceM: 12_400 } });
    expect(shareTrack(mine, half)?.durationS).toBe(11_400);
  });

  it('AC-024: her own Strecke or Zeit is never replaced, single own values stay', () => {
    expect(shareTrack(mine, hike(3, { track: { distanceM: 10_000 } }))).toBeUndefined();
    expect(shareTrack(mine, hike(3, { durationS: 7200 }))).toBeUndefined();
    const own = hike(3, {
      track: { elevationM: 500, splits: [{ distanceM: 1000, durationS: 9 }] },
    });
    expect(shareTrack(mine, own)?.track).toEqual({
      distanceM: 12_400,
      elevationM: 500,
      intensity: 'g1',
      splits: [{ distanceM: 1000, durationS: 9 }],
    });
    // Nothing of mine, or nothing missing.
    expect(shareTrack(hike(1), hike(3))).toBeUndefined();
    expect(shareTrack(mine, { ...mine, id: uuid(3) })).toBeUndefined();
  });

  it('AC-024: a Strecke this version cannot read, or another Sportart, is left alone', () => {
    const { track: _track, ...unknown } = hike(3);
    expect(shareTrack(mine, unknown)).toBeUndefined();
    expect(shareTrack(mine, hike(3, { sportKey: 'running' }))).toBeUndefined();
  });

  it('AC-027: nothing for someone who left', () => {
    expect(shareTrack(mine, hike(3, { memberId: null }))).toBeUndefined();
  });

  it('AC-025: „Rückgängig“ takes back only what was taken and is still the same', () => {
    const before = hike(3, { track: { elevationM: 500 } });
    const filled = shareTrack(mine, before)!;
    expect(unshareTrack(filled, before, filled)).toMatchObject({
      durationS: null,
      track: { elevationM: 500 },
    });
    const changed: Workout = {
      ...filled,
      note: 'schön',
      track: { ...filled.track, distanceM: 12_000, avgHr: 130 },
    };
    const undone = unshareTrack(changed, before, filled);
    expect(undone.track).toEqual({ distanceM: 12_000, avgHr: 130, elevationM: 500 });
    expect(undone.durationS).toBeNull();
    expect(undone.note).toBe('schön');
  });

  it('names her values in one line', () => {
    expect(trackBrief(mine)).toBe('12,4 km · 3:10:00');
    expect(trackBrief(hike(3))).toBeUndefined();
  });
});
