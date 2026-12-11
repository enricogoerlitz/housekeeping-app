import { useCurrentMember, useMembers } from '@housekeeping/api';
import { filterWorkoutsByPerson, type PersonFilter } from '@housekeeping/core';
import { Button, ChoiceChips, EmptyState } from '@housekeeping/ui';
import { useMemo } from 'react';

import { useSettings } from '@/lib/settings';

// „Alle · Nur ich“ (spec 0136, REQ-010): one choice for every Sport page, kept on this device
// (Entscheidung 16), starting on „Alle“. A household of one person has no filter (AC-035).

const OPTIONS: { value: PersonFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'me', label: 'Nur ich' },
];

export interface PersonFilterState {
  /** The filter in effect: always „Alle“ while there is nobody else. */
  filter: PersonFilter;
  setFilter: (filter: PersonFilter) => void;
  /** Whether the household has someone else, so the control shows. */
  available: boolean;
  me: string;
}

export function usePersonFilter(): PersonFilterState {
  const settings = useSettings();
  const members = useMembers();
  const me = useCurrentMember().id;
  const available = members.length > 1;
  const { update } = settings;
  return useMemo(
    () => ({
      filter: available ? settings.sportPersonFilter : 'all',
      setFilter: (filter: PersonFilter) => update({ sportPersonFilter: filter }),
      available,
      me,
    }),
    [available, settings.sportPersonFilter, update, me],
  );
}

/** The trainings the filter shows. */
export function useFilteredWorkouts<T extends { memberId: string | null }>(
  workouts: readonly T[],
  state: PersonFilterState,
): T[] {
  return useMemo(
    () => filterWorkoutsByPerson(workouts, state.filter, state.me),
    [workouts, state.filter, state.me],
  );
}

/** „Alle · Nur ich“ above a Sport page; nothing in a household of one. */
export function PersonFilterControl(props: { state: PersonFilterState }) {
  if (!props.state.available) return null;
  return (
    <ChoiceChips
      label="Wessen Trainings"
      options={OPTIONS}
      value={props.state.filter}
      onChange={props.state.setFilter}
      testID="sport-person-filter"
    />
  );
}

/** AC-033: „Nur ich“ with none of mine, while others have trainings. */
export function MineEmpty(props: { onShowAll: () => void; text?: string; testID: string }) {
  return (
    <EmptyState
      icon="dumbbell"
      title="Du hast noch keine Trainings"
      text={
        props.text ?? 'Hier stehen nur deine Trainings. Die der anderen siehst du unter „Alle“.'
      }
      testID={props.testID}
    >
      <Button
        label="Alle zeigen"
        variant="secondary"
        onPress={props.onShowAll}
        testID={`${props.testID}-all`}
      />
    </EmptyState>
  );
}
