import {
  isSelected,
  toggleSelection,
  useSelectionItems,
  type SelectionKind,
} from '@housekeeping/api';
import type { Id } from '@housekeeping/core';
import { toast, type MenuOption } from '@housekeeping/ui';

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

/**
 * "Zur Auswahl hinzufügen" / "Aus der Auswahl nehmen" in ⋯ of a recipe, restaurant or activity
 * page (spec 0070, AC-036), with a short notice, since the menu closes over the change.
 */
export function useSelectionMenuOption(
  kind: SelectionKind,
  itemId: Id,
): { option: MenuOption<'selection'>; run: () => void } {
  const online = useOnlineOnly();
  const items = useSelectionItems();
  const selected = isSelected(items, kind, itemId);
  return {
    option: {
      value: 'selection',
      label: selected ? 'Aus der Auswahl nehmen' : 'Zur Auswahl hinzufügen',
      disabled: online.disabled,
      hint: online.hint,
    },
    run: () => {
      try {
        toggleSelection(kind, itemId);
        toast.show({ message: selected ? 'Aus der Auswahl genommen' : 'Zur Auswahl hinzugefügt' });
      } catch (caught) {
        toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
      }
    },
  };
}
