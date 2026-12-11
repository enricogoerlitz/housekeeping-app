import { changeTraining } from '@housekeeping/api';
import type { Workout } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useCallback } from 'react';

import type { TrainingChange } from './workout-exercises';

/**
 * Saves a change of the training as a whole document through the offline queue (spec 0132,
 * REQ-013): at once on the device, never locked offline. A refused change (a former member's
 * training, an invalid document) says why instead of failing silently.
 */
export function useTrainingChange(id: string | undefined): TrainingChange {
  return useCallback(
    (change: (workout: Workout) => Workout) => {
      if (!id) return;
      try {
        changeTraining(id, change);
      } catch (caught) {
        toast.show({
          // Our own refusals are plain errors with German text; a schema error is not for people.
          message:
            caught instanceof Error && caught.name === 'Error'
              ? caught.message
              : 'Die Änderung ließ sich nicht speichern.',
        });
      }
    },
    [id],
  );
}
