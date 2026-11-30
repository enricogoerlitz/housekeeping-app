// "Auswahl" (spec 0070, REQ-002): the household's shared pick of recipes, restaurants and
// activities for planning. A tap sets or removes a pick (diff path, needs the network like the
// heart); "Auswahl leeren" removes all in one call and returns "Rückgängig".
import type { Id, SelectionItem } from '@housekeeping/core';

import {
  commit,
  commitConfirmed,
  getData,
  getState,
  isOffline,
  newId,
  OfflineError,
  updateData,
} from './store';

export type SelectionKind = SelectionItem['kind'];

/** Most ops one apply_changes call takes; "Rückgängig" of a large selection goes in steps. */
const MAX_OPS = 200;

export function isSelected(
  items: readonly SelectionItem[],
  kind: SelectionKind,
  itemId: Id,
): boolean {
  return items.some((item) => item.kind === kind && item.itemId === itemId);
}

/** AC-002: in the selection or out of it again; throws offline. */
export function toggleSelection(kind: SelectionKind, itemId: Id): void {
  if (isOffline()) throw new OfflineError();
  const existing = getData().selectionItems.find(
    (item) => item.kind === kind && item.itemId === itemId,
  );
  commit({ path: 'diff', maxDeletes: { selection_items: 1 } }, () =>
    updateData((data) => ({
      ...data,
      selectionItems: existing
        ? data.selectionItems.filter((item) => item.id !== existing.id)
        : [...data.selectionItems, { id: newId(), kind, itemId }],
    })),
  );
}

/**
 * AC-003: "Auswahl leeren" in one call (`clear_selection`); resolves with "Rückgängig", which puts
 * every pick back (an item deleted meanwhile is left out by the server).
 */
export async function clearSelection(): Promise<() => Promise<void>> {
  if (isOffline()) throw new OfflineError();
  const householdId = getState().activeHouseholdId;
  const before = getData().selectionItems;
  await commitConfirmed(
    { path: 'rpc', send: (transport) => transport.clearSelection(householdId) },
    () => updateData((data) => ({ ...data, selectionItems: [] })),
  );
  return async () => {
    for (let start = 0; start < before.length; start += MAX_OPS) {
      const chunk = before.slice(start, start + MAX_OPS);
      await commitConfirmed({ path: 'diff' }, () =>
        updateData((data) => ({
          ...data,
          selectionItems: [
            ...data.selectionItems,
            ...chunk.filter((item) => !isSelected(data.selectionItems, item.kind, item.itemId)),
          ],
        })),
      );
    }
  };
}
