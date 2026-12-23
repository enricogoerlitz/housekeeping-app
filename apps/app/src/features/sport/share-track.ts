import { shareTrackWith, useCurrentMemberId } from '@housekeeping/api';
import { joinNames, type Workout } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useCallback } from 'react';

import { firstName, useMemberNames } from './sport-labels';
import { tellRefusal } from './training-change';

/**
 * Spec 0232, REQ-008: „Auch für Nadja“ at a shared run, ride or hike. `label` names the button;
 * `share` fills the partners' trainings and offers „Rückgängig“, which also calls `undoFirst`: what
 * „Mit KI ausfüllen“ had just written into mine (AC-026).
 */
export function useShareTrack() {
  const names = useMemberNames();
  const me = useCurrentMemberId();
  const named = useCallback(
    (partners: readonly Workout[]) =>
      joinNames(
        partners.map(({ memberId }) =>
          memberId === me ? 'mich' : firstName(memberId === null ? '' : (names[memberId] ?? '')),
        ),
      ),
    [names, me],
  );
  const share = useCallback(
    (workoutId: string, partners: readonly Workout[], undoFirst?: () => void) => {
      try {
        const undo = shareTrackWith(
          workoutId,
          partners.map((partner) => partner.id),
        );
        toast.show({
          message: `Strecke auch für ${named(partners)} eingetragen`,
          place: 'bottom',
          actionLabel: 'Rückgängig',
          onAction: () => {
            undo();
            undoFirst?.();
          },
        });
      } catch (caught) {
        tellRefusal(caught, 'Das ließ sich nicht eintragen.');
      }
    },
    [named],
  );
  const label = useCallback(
    (partners: readonly Workout[]) => `Auch für ${named(partners)}`,
    [named],
  );
  return { label, share };
}
