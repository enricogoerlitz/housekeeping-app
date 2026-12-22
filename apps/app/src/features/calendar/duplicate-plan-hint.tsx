import {
  removePlanEntry,
  useCurrentMemberId,
  useHousehold,
  useMembers,
  useOffline,
  usePlanEntries,
} from '@housekeeping/api';
import { duplicatePlanHints, type Id } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useEffect, useRef } from 'react';

import { errorMessage } from '@/features/shell/error-message';

import { useEntryTitle } from './move-entry';

/**
 * Spec 0191, REQ-005 (Z11-06): two people planned the same dish in the same meal. Both entries
 * stay; whoever planned second reads "„Suppe“ hat Nadja schon am Do 24.12., Abend geplant" once
 * the sync brought the other one, wherever she is in the app. Mounted once, app-wide.
 */
export function DuplicatePlanHint() {
  const entries = usePlanEntries();
  const me = useCurrentMemberId();
  const members = useMembers();
  const household = useHousehold();
  const titleOf = useEntryTitle();
  const offline = useOffline();
  // What stood there when the app started is no news.
  const seen = useRef<Set<Id> | undefined>(undefined);
  seen.current ??= new Set(entries.map((entry) => entry.id));

  useEffect(() => {
    const known = seen.current;
    if (!known) return;
    const hints = duplicatePlanHints({
      entries,
      me,
      now: new Date().toISOString(),
      members,
      slots: household.mealSlots,
      seen: known,
      titleOf,
    });
    for (const hint of hints) {
      known.add(hint.entryId);
      // Spec 0202, REQ-013 (Z12-09): "Rückgängig" takes the own, second entry away again (with
      // what it put on the list); a write, so not offline.
      toast.show({
        message: hint.message,
        ...(offline
          ? {}
          : {
              actionLabel: 'Rückgängig',
              onAction: () => {
                try {
                  removePlanEntry(hint.entryId, { withList: true });
                } catch (caught) {
                  toast.show({ message: errorMessage(caught, 'Entfernen hat nicht geklappt.') });
                }
              },
            }),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checked when the entries change
  }, [entries]);
  return null;
}
