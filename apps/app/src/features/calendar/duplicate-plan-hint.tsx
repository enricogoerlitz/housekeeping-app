import { useCurrentMemberId, useHousehold, useMembers, usePlanEntries } from '@housekeeping/api';
import { duplicatePlanHints, type Id } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useEffect, useRef } from 'react';

import { useEntryTitle } from './move-entry';

/**
 * Spec 0191, REQ-005 (Z11-06): two people planned the same dish in the same meal. Both entries
 * stay; whoever planned second reads "„Suppe“ steht schon am Do 24.12., Abend (von Nadja)" once
 * the sync brought the other one, wherever she is in the app. Mounted once, app-wide.
 */
export function DuplicatePlanHint() {
  const entries = usePlanEntries();
  const me = useCurrentMemberId();
  const members = useMembers();
  const household = useHousehold();
  const titleOf = useEntryTitle();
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
      toast.show({ message: hint.message });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checked when the entries change
  }, [entries]);
  return null;
}
