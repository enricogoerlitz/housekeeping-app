import { useCurrentMemberId, type WorkoutListItem } from '@housekeeping/api';
import { plannedTrainingsText } from '@housekeeping/core';

import { confirmFirst, type ConfirmRequest } from '@/features/shell/confirm-dialog';

import { firstName, useMemberNames } from './sport-labels';

/** What is removed, in the words of the question („Termin“, „Serie“). */
interface TerminRemoval extends Omit<ConfirmRequest, 'onConfirm' | 'alternative'> {
  /** Everything that hangs at it; only the planned ones may go along. */
  trainings: readonly WorkoutListItem[];
  /** „Termin und Trainings entfernen“, „Nur den Termin entfernen“. */
  labels: { both: (what: string) => string; only: string };
  /** Removes it with these trainings (none: only the Termin, or it has none). */
  remove: (trainings: readonly WorkoutListItem[]) => void;
}

/**
 * Spec 0229, REQ-004: asks before a Termin goes, and when planned trainings hang at it, whether they
 * go too. What is done always stays. Without planned trainings the question is as before.
 */
export function useConfirmTerminRemoval(): (removal: TerminRemoval) => void {
  const names = useMemberNames();
  const me = useCurrentMemberId();
  return ({ trainings, labels, remove, ...request }) => {
    // Mine first, as everywhere in Sport.
    const planned = trainings
      .filter((workout) => workout.status === 'planned' && workout.memberId !== null)
      .sort((a, b) => Number(b.memberId === me) - Number(a.memberId === me));
    if (planned.length === 0) {
      confirmFirst({ ...request, onConfirm: () => remove([]) });
      return;
    }
    const text = plannedTrainingsText(
      planned.map((workout) => firstName(names[workout.memberId ?? ''] ?? '')),
      trainings.length - planned.length,
    );
    confirmFirst({
      ...request,
      message: [text, request.message].filter(Boolean).join(' '),
      confirmLabel: labels.both(planned.length === 1 ? 'Training' : 'Trainings'),
      onConfirm: () => remove(planned),
      alternative: { label: labels.only, onConfirm: () => remove([]) },
    });
  };
}

/** „ und 2 Trainings“ in the hint after it; nothing without. */
export function withTrainingsText(count: number): string {
  return count === 0 ? '' : count === 1 ? ' und 1 Training' : ` und ${count} Trainings`;
}
