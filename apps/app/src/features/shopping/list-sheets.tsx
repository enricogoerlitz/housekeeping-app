import { clearListQuestion } from '@housekeeping/core';
import { List, ListRow, Sheet, Text } from '@housekeeping/ui';

import { useOpenRecipe } from '@/features/recipes/navigation';

/**
 * "Einkaufsliste leeren?" (spec 0006, AC-035; spec 0025, AC-019): the small confirmation before
 * every item goes, open and checked named apart. The undo comes afterwards in the toast.
 */
export function ClearListSheet(props: {
  open: number;
  done: number;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      visible
      size="s"
      title="Einkaufsliste leeren?"
      onClose={props.onClose}
      testID="clear-list-sheet"
      // "Abbrechen" · question · named button, like every window that decides (spec 0054).
      actions={{
        cancel: { label: 'Abbrechen', onPress: props.onClose, testID: 'clear-list-cancel' },
        // Spec 0203, REQ-007 (Y12-07): it removes every item, so it starts on „Abbrechen“ and is
        // not in the accent, like every question that deletes (spec 0156, REQ-001).
        primary: {
          label: 'Liste leeren',
          destructive: true,
          onPress: props.onConfirm,
          testID: 'clear-list-confirm',
        },
      }}
    >
      <Text testID="clear-list-text">{clearListQuestion(props.open, props.done)}</Text>
    </Sheet>
  );
}

/**
 * "Aus diesen Gerichten" (spec 0025, AC-017): the dishes the open items come from, in the order
 * they were added, each with its number of items. A tap opens the dish's recipe (spec 0205,
 * REQ-017, L12-11b); `key` is its recipe's id.
 */
export function DishesSheet(props: {
  rows: { key: string; label: string }[];
  onClose: () => void;
}) {
  const openRecipe = useOpenRecipe();
  return (
    <Sheet
      visible
      size="s"
      title="Aus diesen Gerichten"
      onClose={props.onClose}
      testID="list-dishes-sheet"
    >
      <List>
        {props.rows.map((row, index) => (
          <ListRow
            key={row.key}
            title={row.label}
            onPress={() => {
              props.onClose();
              openRecipe(row.key);
            }}
            testID={`list-dish-${index}`}
          />
        ))}
      </List>
    </Sheet>
  );
}
