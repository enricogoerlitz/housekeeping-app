import { changeTraining, hasTraining } from '@housekeeping/api';
import type { Workout } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useCallback } from 'react';

import type { TrainingChange } from './workout-exercises';

/** Our own refusals are plain errors with German text; a schema error is not for people. */
export function tellRefusal(caught: unknown, fallback: string): void {
  toast.show({
    message: caught instanceof Error && caught.name === 'Error' ? caught.message : fallback,
  });
}

/**
 * Saves a change of the training as a whole document through the offline queue (spec 0132,
 * REQ-013): at once on the device, never locked offline. A refused change (a former member's
 * training, an invalid document) says why instead of failing silently. Spec 0143: also the
 * training of another person in the group.
 */
export function changeOrTell(id: string, change: (workout: Workout) => Workout): void {
  try {
    // Spec 0230, REQ-005: gone meanwhile; saying nothing would look like saved.
    if (!changeTraining(id, change) && !hasTraining(id)) {
      toast.show({ message: 'Dieses Training gibt es nicht mehr. Nicht gespeichert.' });
    }
  } catch (caught) {
    tellRefusal(caught, 'Die Änderung ließ sich nicht speichern.');
  }
}

export function useTrainingChange(id: string | undefined): TrainingChange {
  return useCallback(
    (change: (workout: Workout) => Workout) => {
      if (id) changeOrTell(id, change);
    },
    [id],
  );
}
