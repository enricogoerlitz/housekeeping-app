import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Text } from './primitives';
import { space } from './theme-context';
import type { TextVariant } from './themes';

export interface TextListItem {
  /** "1." of a numbered list; none: a bullet. */
  marker?: string;
  /** The item's text or blocks, a nested `TextList` too. */
  content: ReactNode;
}

export interface TextListProps {
  items: readonly TextListItem[];
  /** The type of the marker, as the text beside it. */
  variant?: TextVariant;
  testID?: string;
}

/**
 * A list in a text, e.g. an answer of the agent (spec 0214, REQ-009, Y14-07): for screen readers a
 * list of items, nested lists inside their item, so count and level are read. A bullet is only
 * drawn; a number is read as it is written.
 */
export function TextList(props: TextListProps) {
  return (
    <View role="list" testID={props.testID} style={{ gap: space.s }}>
      {props.items.map((item, at) => (
        <View key={at} role="listitem" style={{ flexDirection: 'row', gap: space.s }}>
          <View aria-hidden={item.marker === undefined} style={{ minWidth: space.xl }}>
            <Text
              variant={props.variant}
              color={item.marker ? 'muted' : 'text'}
              align={item.marker ? 'right' : 'center'}
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {item.marker ?? '•'}
            </Text>
          </View>
          <View style={{ flex: 1 }}>{item.content}</View>
        </View>
      ))}
    </View>
  );
}
