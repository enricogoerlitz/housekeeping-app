import {
  isSelected,
  toggleSelection,
  useSelectionItems,
  type SelectionKind,
} from '@housekeeping/api';
import type { Id } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';

import { CornerToggle } from './corner-toggle';
import { errorMessage, FAILED_MESSAGE } from './error-message';
import { useOnlineOnly } from './offline';
import { useSettings } from '@/lib/settings';

/**
 * "Auswahl" at the top right of a row, tile or a page's photo (spec 0070, REQ-002), next to heart
 * and bookmark: a tap puts the item into the household's selection or takes it out, without
 * opening it. Only in the "Auswahlmodus" (AC-036), so tiles stay calm otherwise.
 */
export function SelectionToggle(props: {
  kind: SelectionKind;
  itemId: Id;
  overlay?: boolean;
  testID: string;
}) {
  const online = useOnlineOnly();
  const items = useSelectionItems();
  const { selectionMode } = useSettings();
  const selected = isSelected(items, props.kind, props.itemId);
  if (!selectionMode) return null;
  return (
    <CornerToggle
      icon={selected ? 'circle-check' : 'circle-plus'}
      fillActive={false}
      label={selected ? 'In der Auswahl' : 'Zur Auswahl'}
      active={selected}
      disabled={online.disabled}
      hint={online.hint}
      overlay={props.overlay}
      onPress={() => {
        try {
          toggleSelection(props.kind, props.itemId);
        } catch (caught) {
          toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
        }
      }}
      testID={props.testID}
    />
  );
}
