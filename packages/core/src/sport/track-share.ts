// Spec 0232, REQ-008: a run, ride or hike done together. „Auch für Nadja“ fills her training with
// what is the same for both on the way (distance, time, Höhenmeter, Belastung, Kilometerzeiten or
// Abschnitte), only where she has nothing; pulse, kcal, steps, Watt and Ziel are each person's own.
import type { Workout } from '../workouts';
import { formatKm, normalizeTrack } from './track';
import type { WorkoutTrack } from './track-schema';
import { formatDuration } from './units';

const PIECES = ['splits', 'laps'] as const;
const SHARED = ['distanceM', 'elevationM', 'intensity', ...PIECES] as const;

/**
 * AC-023, AC-024: `to` with what it lacks of `from`; undefined when nothing is to be offered:
 * Strecke and Zeit are both there or not the same, or this version cannot read hers.
 */
export function shareTrack(from: Workout, to: Workout): Workout | undefined {
  if (to.memberId === null || to.sportKey !== from.sportKey || to.track === undefined) {
    return undefined;
  }
  const pairs: [number | undefined, number | undefined][] = [
    [from.track?.distanceM, to.track?.distanceM],
    [from.durationS ?? undefined, to.durationS ?? undefined],
  ];
  if (pairs.some(([, hers], at) => hers !== undefined && hers !== pairs[at]?.[0])) return undefined;
  if (!pairs.some(([mine, hers]) => mine !== undefined && hers === undefined)) return undefined;
  const track: WorkoutTrack = { ...to.track };
  const hasPieces = PIECES.some((key) => track[key] !== undefined);
  for (const key of SHARED) {
    const piece = (PIECES as readonly string[]).includes(key);
    if (track[key] === undefined && from.track?.[key] !== undefined && !(piece && hasPieces)) {
      Object.assign(track, { [key]: from.track[key] });
    }
  }
  return { ...to, durationS: to.durationS ?? from.durationS, track: normalizeTrack(track) };
}

/** AC-025: takes back what `filled` put into `before`, where `current` still has it. */
export function unshareTrack(current: Workout, before: Workout, filled: Workout): Workout {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const track: WorkoutTrack = { ...current.track };
  for (const key of SHARED) {
    const taken = before.track?.[key] === undefined && filled.track?.[key] !== undefined;
    if (taken && same(track[key], filled.track?.[key])) delete track[key];
  }
  const time = before.durationS === null && current.durationS === filled.durationS;
  return {
    ...current,
    durationS: time ? null : current.durationS,
    track: normalizeTrack(track),
  };
}

/** „12,4 km · 3:10:00“; undefined without both. */
export function trackBrief(workout: Workout): string | undefined {
  const { track, durationS } = workout;
  const parts = [
    track?.distanceM ? formatKm(track.distanceM) : '',
    durationS ? formatDuration(durationS) : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}
