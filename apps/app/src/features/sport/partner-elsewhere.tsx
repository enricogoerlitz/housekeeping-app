import { useToday } from '@housekeeping/api';
import { partnerElsewhereText } from '@housekeeping/core';

import { QuietLink } from './quiet-link';
import { workoutHref } from './sport-links';
import type { TrainingGroup } from './training-group';

/**
 * Spec 0230, REQ-007: a partner whose training of the group stands on another day has no table here:
 * what one entered for her would land as a plan there. The line says when she trains and leads there.
 */
export function PartnersElsewhere(props: { group: TrainingGroup }) {
  const today = useToday();
  return props.group.elsewhere.map((person) => (
    <QuietLink
      key={person.workout.id}
      icon="calendar-days"
      text={partnerElsewhereText(person.name, person.workout.date, today)}
      action="öffnen"
      href={workoutHref(person.workout.id)}
      testID={`partner-elsewhere-${person.memberId}`}
    />
  ));
}
