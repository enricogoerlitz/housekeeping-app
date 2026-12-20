import { pagedList } from '@housekeeping/core';
import { Button } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

/**
 * A long list of rows shows 5 and "Mehr anzeigen" below shows 5 more per tap (spec 0162, REQ-007).
 * `button` is undefined while nothing is left behind it; its testID is `<testID>-more`.
 */
export function useMoreRows<T>(
  items: readonly T[],
  testID: string,
): { shown: T[]; button: ReactNode } {
  const [taps, setTaps] = useState(0);
  const { shown, hasMore } = pagedList(items, taps);
  const button = hasMore ? (
    <View style={{ alignItems: 'flex-start' }}>
      <Button
        variant="link"
        icon="chevron-down"
        label="Mehr anzeigen"
        onPress={() => setTaps(taps + 1)}
        testID={`${testID}-more`}
      />
    </View>
  ) : undefined;
  return { shown, button };
}
