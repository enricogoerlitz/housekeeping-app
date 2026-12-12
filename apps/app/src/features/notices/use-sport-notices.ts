import {
  useAcknowledgedNotices,
  useBodyProfiles,
  useCurrentMemberId,
  useMembers,
  useSportGoals,
  useToday,
  useTrips,
  useWeightEntries,
  useWorkouts,
} from '@housekeeping/api';
import { sportNotices, type Notice } from '@housekeeping/core';
import { useMemo } from 'react';

/**
 * The open notices at the bell in Sport (spec 0141, REQ-002): „Gewicht nachtragen?“, the own and
 * shared goals and plans someone else made for me (spec 0143), from the local cache only, so they show offline too. They change by the day, not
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
  const members = useMembers();
  // Spec 0143, REQ-011: „Enrico hat für dich geplant“.
  const names = useMemo(
    () => Object.fromEntries(members.map((member) => [member.id, member.name])),
    [members],
  );
  return useMemo(
    () =>
      sportNotices({
        me,
        today,
        trips,
        acknowledged,
        weight: { entries: weightEntries, reminder },
        goals: { goals, workouts },
        planned: { workouts, names },
      }),
    [me, today, trips, acknowledged, weightEntries, reminder, goals, workouts, names],
  );
}
