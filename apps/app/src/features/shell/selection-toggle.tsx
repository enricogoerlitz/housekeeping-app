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

/**
 * "Auswahl" at the top right of a row or tile (spec 0070, REQ-002), next to heart and bookmark:
 * a tap puts the item into the household's selection or takes it out, without opening it.
 */
export function SelectionToggle(props: {
  kind: SelectionKind;
  itemId: Id;
  overlay?: boolean;
  testID: string;
}) {
  const online = useOnlineOnly();
  const items = useSelectionItems();
  const selected = isSelected(items, props.kind, props.itemId);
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
