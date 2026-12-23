import {
  deleteActivity,
  deleteRestaurant,
  discardPlacePhoto,
  OfflineError,
  placeDeletionSummary,
} from '@housekeeping/api';
import { deletedNotice, recipeDeletionQuestion, type Id } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';

import { forgetNewComment } from '@/features/comments/item-comments';
import { confirmFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

/**
 * ⋯ → "Löschen" at a restaurant or an activity asks first: „„Bless“ löschen?“ (spec 0036, AC-020;
 * before spec 0024, REQ-010 deleted at once with "Rückgängig"). Only "Löschen" deletes: back to
 * the grid or list and the notice "Trattoria Da Enzo gelöscht · 1 geplanter Eintrag entfällt".
 * Once the server confirmed, the own photo goes; a refusal brings everything back.
 */
export function useDeletePlace(
  kind: 'restaurant' | 'activity',
  place: { id: Id; name: string },
  onDeleted: () => void,
): () => void {
  const online = useOnlineOnly();
  const run = () => {
    let deletion;
    try {
      deletion = kind === 'restaurant' ? deleteRestaurant(place.id) : deleteActivity(place.id);
    } catch (error) {
      if (!(error instanceof OfflineError)) throw error;
      return;
    }
    if (!deletion) return;
    const done = deletion;
    // Spec 0220 (Z15-02): deleted here, the text typed under it is no news to anyone.
    forgetNewComment(kind, place.id);
    onDeleted();
    toast.show({ message: deletedNotice(place.name, { entries: done.entries }) });
    void discardPlacePhoto(done);
  };
  return () => {
    if (online.disabled) return;
    // Spec 0218, REQ-003 (L15-03): the question names what goes and what stays, as for a recipe.
    const counts = placeDeletionSummary(kind, place.id);
    confirmFirst({
      title: `„${place.name}“ löschen?`,
      message: counts ? recipeDeletionQuestion(counts) : undefined,
      confirmLabel: 'Löschen',
      onConfirm: run,
      testID: `confirm-delete-${kind}`,
    });
  };
}
