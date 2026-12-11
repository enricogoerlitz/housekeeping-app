import { originLine, type ShoppingItem } from '@housekeeping/core';
import { Text } from '@housekeeping/ui';

/**
 * The muted line under an item that says which dishes it is for, "Lasagne (Mo) · Pancakes (Di)",
 * cut after one line; nothing for an item only "von Hand". One look in "Einkaufen" (spec 0107,
 * REQ-001) and on "Liste" (spec 0147, REQ-001).
 */
export function OriginLine(props: { item: ShoppingItem; testID: string }) {
  const origins = originLine(props.item);
  if (!origins) return null;
  return (
    <Text variant="small" color="muted" numberOfLines={1} testID={props.testID}>
      {origins}
    </Text>
  );
}
