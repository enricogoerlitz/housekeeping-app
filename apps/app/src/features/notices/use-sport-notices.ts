import {
  useAcknowledgedNotices,
  useBodyProfiles,
  useCurrentMemberId,
  useSportGoals,
  useToday,
  useTrips,
  useWeightEntries,
  useWorkouts,
} from '@housekeeping/api';
import { sportNotices, type Notice } from '@housekeeping/core';
import { useMemo } from 'react';

/**
 * The open notices at the bell in Sport (spec 0141, REQ-002): „Gewicht nachtragen?“ and the own and
 * shared goals, from the local cache only, so they show offline too. They change by the day, not
 * by the minute: `useToday` is enough.
 */
export function useSportNotices(): Notice[] {
  const me = useCurrentMemberId();
  const today = useToday();
  const trips = useTrips();
  const acknowledged = useAcknowledgedNotices();
  const weightEntries = useWeightEntries();
  // Spec 0133, REQ-007: on unless the person switched it off in Sport's settings.
  const reminder =
    useBodyProfiles().find((profile) => profile.memberId === me)?.weightReminder ?? true;
  const goals = useSportGoals();
  const workouts = useWorkouts();
  return useMemo(
    () =>
      sportNotices({
        me,
        today,
        trips,
        acknowledged,
        weight: { entries: weightEntries, reminder },
        goals: { goals, workouts },
      }),
    [me, today, trips, acknowledged, weightEntries, reminder, goals, workouts],
  );
}
