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
import { useSettings } from '@/lib/settings';

/**
 * "Auswahl" at the top right of a row, tile or a page's photo (spec 0070, REQ-002), next to heart
 * and bookmark: a tap puts the item into the household's selection or takes it out, without
 * opening it. Only in the "Auswahlmodus" (AC-036), so tiles stay calm otherwise.
 */
export function SelectionToggle(props: {
  kind: SelectionKind;
  itemId: Id;
  /** Read before the state: a list has many of these buttons. */
  name: string;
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
      label={`${props.name}: ${selected ? 'In der Auswahl' : 'Zur Auswahl'}`}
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
 * ⋯ of a recipe, restaurant or activity page outside the "Auswahlmodus" (spec 0070, AC-042):
 * "Zur Auswahl hinzufügen" adds it and switches the mode on, so the ⊕/✓ appear at once; already
 * picked, "Auswahlmodus einschalten". In the mode the menu has no entry (the photo has ✓).
 */
export function useSelectionMenuOption(
  kind: SelectionKind,
  itemId: Id,
): { option: MenuOption<'selection'> | undefined; run: () => void } {
  const online = useOnlineOnly();
  const items = useSelectionItems();
  const settings = useSettings();
  const selected = isSelected(items, kind, itemId);
  return {
    option: settings.selectionMode
      ? undefined
      : {
          value: 'selection',
          label: selected ? 'Auswahlmodus einschalten' : 'Zur Auswahl hinzufügen',
          disabled: !selected && online.disabled,
          hint: selected ? undefined : online.hint,
        },
    run: () => {
      try {
        if (!selected) toggleSelection(kind, itemId);
        settings.update({ selectionMode: true });
        toast.show({
          message: selected ? 'Auswahlmodus an' : 'Zur Auswahl hinzugefügt · Auswahlmodus an',
        });
      } catch (caught) {
        toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
      }
    },
  };
}
