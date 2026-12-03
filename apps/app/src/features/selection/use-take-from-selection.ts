import { isSelected, toggleSelection, useSelectionItems } from '@housekeeping/api';
import type { Id, SelectionItem } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';

import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

/**
 * Takes picks out of the "Auswahl" that are still in it (a second device may have done it
 * already), e.g. because they were planned (spec 0070, AC-031; spec 0076, REQ-012).
 */
export function useTakeFromSelection(): (
  picks: readonly { kind: SelectionItem['kind']; itemId: Id }[],
) => void {
  const items = useSelectionItems();
  return (picks) => {
    try {
      for (const pick of picks) {
        if (isSelected(items, pick.kind, pick.itemId)) toggleSelection(pick.kind, pick.itemId);
      }
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
    }
  };
}
