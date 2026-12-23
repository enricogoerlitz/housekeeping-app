import { OfflineError, useToday, type MovedTraining } from '@housekeeping/api';
import { movedAlongMessage, type ISODate, type Workout } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useCallback } from 'react';

import { OFFLINE_UNDO_HINT } from '@/features/shell/offline';

import { firstName, useMemberNames } from './sport-labels';

/**
 * Spec 0229, REQ-005: after a shared plan moved, who went along and who stays because she trained
 * already, with „Rückgängig“. Says nothing about a training of one person.
 */
export function useTellMovedAlong(): (moved: MovedTraining | undefined, from: ISODate) => void {
  const names = useMemberNames();
  const today = useToday();
  return useCallback(
    (moved, from) => {
      if (!moved) return;
      const nameOf = ({ memberId }: Workout) =>
        memberId === null ? [] : [firstName(names[memberId] ?? '')];
      const message = movedAlongMessage(
        { along: moved.along.flatMap(nameOf), staying: moved.staying.flatMap(nameOf) },
        { from, to: moved.workout.date, today },
      );
      if (!message) return;
      toast.show({
        message,
        actionLabel: 'Rückgängig',
        onAction: () =>
          void moved.undo().catch((caught: unknown) => {
            toast.show({
              message:
                caught instanceof OfflineError
                  ? OFFLINE_UNDO_HINT
                  : 'Das ließ sich nicht zurücknehmen.',
            });
          }),
      });
    },
    [names, today],
  );
}
