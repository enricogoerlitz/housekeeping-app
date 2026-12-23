import {
  useCurrentMemberId,
  useSportColors,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import { groupPartners, workoutGroupKey, type Id } from '@housekeeping/core';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import { firstName, useMemberNames } from './sport-labels';

// Spec 0151, REQ-002: a training of several people shows „Alle · Enrico · Nadja“. The choice holds
// for the page and „Im Studio“ of the group while the app runs (Entscheidung 9), not after a reload.

/** „all“ or the member shown alone. */
export type GroupFilter = 'all' | Id;

const chosen = new Map<string, GroupFilter>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export interface GroupPerson {
  memberId: Id;
  /** First name, as the filter and the tables show it. */
  name: string;
  /** The person's full name, for „Nadja Müller: …“ in the Mitschrift. */
  fullName: string;
  color?: string;
  workout: WorkoutListItem;
}

export interface TrainingGroup {
  /** The trainings of the group, mine first; undefined when nobody trains along. */
  workouts?: WorkoutListItem[];
  /** One per training of the group, in that order. */
  people: GroupPerson[];
  /** Spec 0230, REQ-007: partners of the group whose training is on another day: not entered here. */
  elsewhere: GroupPerson[];
  filter: GroupFilter;
  setFilter: (filter: GroupFilter) => void;
  /** The person the filter shows alone. */
  shown?: GroupPerson;
  /**
   * Entscheidung 8: where the Mitschrift and „Übung hinzufügen“ write: the person shown alone, else
   * my training of the group, else the training of the page.
   */
  target: WorkoutListItem;
}

/**
 * Spec 0151, REQ-002: the group of `workout`, its people and the filter of its page; undefined
 * while there is no training (deleted, not loaded).
 */
export function useTrainingGroup(workout: WorkoutListItem | undefined): TrainingGroup | undefined {
  const workouts = useWorkouts();
  const me = useCurrentMemberId();
  const names = useMemberNames();
  const colors = useSportColors();
  const key = workout ? workoutGroupKey(workout) : '';
  const stored = useSyncExternalStore(
    subscribe,
    () => chosen.get(key) ?? 'all',
    () => 'all',
  );
  const setFilter = useCallback(
    (filter: GroupFilter) => {
      chosen.set(key, filter);
      for (const listener of listeners) listener();
    },
    [key],
  );
  const group = useMemo(() => {
    if (!workout) return undefined;
    // Spec 0230, REQ-007: a plan that moved along with its Termin is not part of this day.
    const partners = groupPartners(workout, workouts).filter((item) => item.date === workout.date);
    if (partners.length === 0) return undefined;
    // Mine first, then in the order of the group (the page's training before its partners). A
    // group from before 0151 can hold two trainings of one person: the first one counts.
    const all = [workout, ...partners].filter(
      (item, at, list) => list.findIndex((other) => other.memberId === item.memberId) === at,
    );
    if (all.length < 2) return undefined;
    return [
      ...all.filter((item) => item.memberId === me),
      ...all.filter((item) => item.memberId !== me),
    ];
  }, [workout, workouts, me]);
  const personOf = useCallback(
    (item: WorkoutListItem): GroupPerson[] => {
      const id = item.memberId;
      if (id === null) return [];
      const fullName = names[id] ?? '';
      return [
        { memberId: id, name: firstName(fullName), fullName, color: colors[id], workout: item },
      ];
    },
    [names, colors],
  );
  const people = useMemo(() => (group ?? []).flatMap(personOf), [group, personOf]);
  const elsewhere = useMemo(
    () =>
      workout
        ? groupPartners(workout, workouts)
            .filter((item) => item.date !== workout.date && item.memberId !== workout.memberId)
            .flatMap(personOf)
        : [],
    [workout, workouts, personOf],
  );
  if (!workout) return undefined;
  const shown = stored === 'all' ? undefined : people.find((person) => person.memberId === stored);
  const target =
    shown?.workout ?? people.find((person) => person.memberId === me)?.workout ?? workout;
  return {
    workouts: group,
    people,
    elsewhere,
    // A person who left the group (deleted training) falls back to „Alle“.
    filter: shown ? stored : 'all',
    setFilter,
    shown,
    target,
  };
}
