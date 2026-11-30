import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from './theme-context';

const SIZE = 18;

/**
 * The red circle with a number (spec 0051, REQ-003): "9+" above nine. Hidden from the screen
 * reader; the button's own label names the count. Placed at the top right of its parent.
 */
export function CountBadge(props: { count: string; testID?: string }) {
  const theme = useTheme();
  return (
    <View
      testID={props.testID}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -2,
        right: -4,
        minWidth: SIZE,
        height: SIZE,
        paddingHorizontal: 4,
        borderRadius: SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.badge,
        borderWidth: 2,
        borderColor: theme.colors.bg,
        boxSizing: 'content-box',
      }}
    >
      <Text
        style={{
          ...theme.type.caption,
          fontSize: 11,
          lineHeight: 14,
          fontWeight: '700',
          color: theme.colors.onBadge,
        }}
      >
        {props.count}
      </Text>
    </View>
  );
}

/** A child (an icon button) with the CountBadge at its top right; without `count` only the child. */
export function WithBadge(props: {
  count: string | undefined;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View style={{ position: 'relative' }}>
      {props.children}
      {props.count === undefined ? null : <CountBadge count={props.count} testID={props.testID} />}
    </View>
  );
}
