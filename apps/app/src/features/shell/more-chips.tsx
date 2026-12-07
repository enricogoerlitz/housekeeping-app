import { shownChips } from '@housekeeping/core';
import { Button } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

/**
 * A long chip group of a filter folds (spec 0095, REQ-005): the chosen values and the first 20
 * others show (core shownChips), "Mehr anzeigen (n)" unfolds the rest, "Weniger anzeigen" folds
 * it again. `button` is undefined while the group fits; it goes below the chips. Folded again
 * whenever the filter opens anew.
 */
export function useMoreChips<T>(
  values: readonly T[],
  isChosen: (value: T) => boolean,
  testID: string,
): { shown: T[]; button: ReactNode } {
  const [expanded, setExpanded] = useState(false);
  const chips = shownChips(values, isChosen, expanded);
  const button = chips.collapsible ? (
    <View style={{ alignItems: 'flex-start' }}>
      <Button
        variant="link"
        icon={expanded ? 'chevron-up' : 'chevron-down'}
        label={expanded ? 'Weniger anzeigen' : `Mehr anzeigen (${String(chips.hidden)})`}
        onPress={() => setExpanded(!expanded)}
        testID={testID}
      />
    </View>
  ) : undefined;
  return { shown: chips.shown, button };
}
