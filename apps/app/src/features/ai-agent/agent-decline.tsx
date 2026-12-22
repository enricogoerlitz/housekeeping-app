import { Button, keyboardAwayFirst, Surface, Text } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

// Spec 0069, REQ-024 (AC-073): "Ablehnen" of something the agent proposes. Nothing was changed, so
// nothing is written: the card folds to one line for as long as the chat is open, "Zurückholen"
// brings it back.

/**
 * The "Ablehnen" of a card and, once declined, the line that takes the card's place. The agent is
 * not told: what was not taken over is open for it anyway.
 */
export function useDecline(title: string, testID: string): { button: ReactNode; line?: ReactNode } {
  const [declined, setDeclined] = useState(false);
  return {
    button: (
      <Button
        label="Ablehnen"
        variant="link"
        quiet
        size="sm"
        // Spec 0185 (S10-05, S10-11): a finger leaves the cursor in the field, the keyboard
        // goes first and the card folds after its first frame, so the chat sinks with it.
        keepsField
        onPress={() => keyboardAwayFirst(() => setDeclined(true))}
        accessibilityLabel={`${title} ablehnen`}
        testID={`${testID}-decline`}
      />
    ),
    line: declined ? (
      <Surface testID={`${testID}-declined`} style={{ paddingVertical: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text variant="small" color="muted" numberOfLines={1} style={{ flex: 1 }}>
            {`${title} · Abgelehnt`}
          </Text>
          <Button
            label="Zurückholen"
            variant="link"
            size="sm"
            onPress={() => setDeclined(false)}
            accessibilityLabel={`${title} zurückholen`}
            testID={`${testID}-undecline`}
          />
        </View>
      </Surface>
    ) : undefined,
  };
}
