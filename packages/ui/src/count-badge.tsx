import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from './theme-context';

const SIZE = 18;
const FAB_SIZE = 24;

/**
 * The red circle with a number (spec 0051, REQ-003): "9+" above nine. Hidden from the screen
 * reader; the button's own label names the count. Placed at the top right of its parent.
 */
export function CountBadge(props: {
  count: string;
  /** "fab": a larger round circle that sits half over the corner of a floating button. */
  placement?: 'icon' | 'fab';
  testID?: string;
}) {
  const theme = useTheme();
  const fab = props.placement === 'fab';
  const size = fab ? FAB_SIZE : SIZE;
  return (
    <View
      testID={props.testID}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: fab ? -size / 2 + 4 : -2,
        right: fab ? -size / 2 + 4 : -4,
        minWidth: size,
        height: size,
        paddingHorizontal: fab ? 0 : 4,
        borderRadius: size / 2,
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
          fontSize: fab ? 13 : 11,
          lineHeight: fab ? 16 : 14,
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
