import { Text } from '@housekeeping/ui';
import { useState } from 'react';
import { Pressable } from 'react-native';

/**
 * Spec 0231, REQ-004: the notes of last time under „Zuletzt am …“, quiet and cut to two lines; a
 * tap shows all of them, each in its own line, and cuts them again.
 */
export function LastNotes(props: { notes: readonly string[]; exercise: string; testID: string }) {
  const [open, setOpen] = useState(false);
  if (props.notes.length === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Notiz von letztem Mal zu ${props.exercise}: ${props.notes.join('. ')}`}
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen((before) => !before)}
      hitSlop={6}
      testID={props.testID}
      style={{ minHeight: 32, justifyContent: 'center' }}
    >
      <Text variant="small" color="muted" numberOfLines={open ? undefined : 2}>
        {props.notes.join(open ? '\n' : ' · ')}
      </Text>
    </Pressable>
  );
}
