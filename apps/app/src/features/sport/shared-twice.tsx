import { useWorkouts, type WorkoutListItem } from '@housekeeping/api';
import { otherSharedTrainings, sharedTwiceText } from '@housekeeping/core';

import { QuietLink } from './quiet-link';
import { workoutHref } from './sport-links';

/**
 * Spec 0230, REQ-002: both started „Gemeinsam“ without knowing of each other, so there are two
 * shared trainings at one Termin. A quiet line says so and opens the other one; the people take over
 * what is missing and delete one. Nothing changes by itself.
 */
export function SharedTwice(props: { workout: WorkoutListItem }) {
  const others = otherSharedTrainings(props.workout, useWorkouts());
  const [other] = others;
  if (!other) return null;
  return (
    <QuietLink
      icon="users"
      text={sharedTwiceText(others.length, props.workout)}
      action="das andere öffnen"
      href={workoutHref(other.id)}
      testID={`shared-twice-${props.workout.id}`}
    />
  );
}
