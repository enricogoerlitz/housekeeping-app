import {
  restoreWorkout,
  useCurrentMemberId,
  useMembers,
  useWorkouts,
  workoutDeletedElsewhere,
  type Workout,
  type WorkoutListItem,
} from '@housekeeping/api';
import { genitive, workoutDeletedMessage, type Id } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';

import { confirmFirst } from '@/features/shell/confirm-dialog';

import { firstName } from './sport-labels';
import type { TrainingGroup } from './training-group';
import { takeTypedValues } from './typed-values';

/** Said once, though the page and „Im Studio“ of a training may both be there. */
const told = new Set<Id>();

/**
 * Spec 0230, REQ-005: a training of this page, mine or one of the group, was deleted on another
 * device: says who did it, closes its sheets, and asks before values typed into one are gone.
 */
export function useGoneTraining(input: {
  workout: WorkoutListItem | undefined;
  group: TrainingGroup | undefined;
  /** Opens the training again after „Zurückholen und speichern“. */
  onRestored: (id: Id) => void;
}): void {
  const { workout, group, onRestored } = input;
  const workouts = useWorkouts();
  const members = useMembers();
  const me = useCurrentMemberId();
  const focused = useIsFocused();
  const before = useRef<{ page?: Id; shown: Map<Id, Workout> }>({ shown: new Map() });
  useEffect(() => {
    const last = before.current;
    const shown = new Map<Id, Workout>();
    for (const item of [...(workout ? [workout] : []), ...(group?.workouts ?? [])]) {
      shown.set(item.id, item);
      told.delete(item.id);
    }
    before.current = { page: workout?.id ?? last.page, shown };
    for (const [id, was] of last.shown) {
      if (workouts.some((item) => item.id === id)) {
        // REQ-007: hers moved to another day meanwhile; what was typed for this one is not entered
        // there by itself.
        const typed = last.page === workout?.id && !shown.has(id) ? takeTypedValues(id) : [];
        if (typed.length === 0) continue;
        const name = firstName(members.find((member) => member.id === was.memberId)?.name ?? '');
        confirmFirst({
          title: `${genitive(name)} Training ist nicht mehr hier`,
          message: `Noch nicht gespeichert: ${typed.map((item) => item.text).join(', ')}`,
          confirmLabel: 'Training öffnen',
          cancelLabel: 'Verwerfen',
          needsNetwork: false,
          onConfirm: () => onRestored(id),
          testID: 'training-moved',
        });
        continue;
      }
      // Undefined: deleted on this device, whose own hint offers „Rückgängig“ (AC-020).
      const gone = workoutDeletedElsewhere(id);
      if (!gone) continue;
      const ofPage = id === last.page;
      const typed = takeTypedValues(id);
      if (told.has(id) || (!focused && typed.length === 0)) continue;
      told.add(id);
      const name = firstName(members.find((member) => member.id === gone.by)?.name ?? '');
      const message = workoutDeletedMessage(
        was,
        gone.by === me ? 'me' : name ? { name } : undefined,
      );
      if (typed.length === 0) {
        toast.show({ message });
        continue;
      }
      const values = `Noch nicht gespeichert: ${typed.map((item) => item.text).join(', ')}`;
      confirmFirst({
        title: message,
        message: values,
        confirmLabel: 'Zurückholen und speichern',
        cancelLabel: 'Verwerfen',
        needsNetwork: false,
        onConfirm: () => {
          restoreWorkout(was);
          for (const item of typed) item.save();
          if (ofPage) onRestored(id);
        },
        testID: 'training-gone',
      });
    }
  }, [workout, group, workouts, members, me, focused, onRestored]);
}
