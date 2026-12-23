import { useSportColors } from '@housekeeping/api';
import {
  Button,
  keyboardFocusRing,
  PersonDot,
  Row,
  Text,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { Children, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { firstName } from './sport-labels';

// What the parts of „Fortschritt“ share (spec 0233): cards side by side on wide screens, a
// person's name with her colour, and a list that grows on request.

/** Cards below each other on a phone, side by side by `weights` on wider screens. */
export function Columns(props: { weights?: number[]; children: ReactNode }) {
  const { isPhone } = useBreakpoint();
  const children = Children.toArray(props.children);
  return (
    <View
      style={{
        flexDirection: isPhone ? 'column' : 'row',
        gap: isPhone ? 14 : 20,
        alignItems: isPhone ? 'stretch' : 'flex-start',
      }}
    >
      {children.map((child, index) => (
        <View
          key={index}
          style={{ flex: isPhone ? undefined : (props.weights?.[index] ?? 1), minWidth: 0 }}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

/** „● Enrico“. */
export function PersonName(props: { memberId: string; names: Record<string, string> }) {
  const colors = useSportColors();
  return (
    <Row gap={6} align="center" style={{ flexShrink: 1, minWidth: 0 }}>
      <PersonDot color={colors[props.memberId] ?? ''} />
      <Text variant="smallStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
        {firstName(props.names[props.memberId] ?? '')}
      </Text>
    </Row>
  );
}

/** A line of a table that opens something, 44 pt high, with the rule above it. */
export function TableRow(props: {
  label: string;
  onPress: () => void;
  first?: boolean;
  expanded?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      aria-expanded={props.expanded}
      onPress={props.onPress}
      style={(state) => [
        {
          minHeight: 44,
          justifyContent: 'center',
          paddingVertical: 6,
          borderTopWidth: props.first ? 0 : 1,
          borderTopColor: theme.colors.border,
          opacity: state.pressed ? 0.7 : 1,
        },
        keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
      ]}
      testID={props.testID}
    >
      {props.children}
    </Pressable>
  );
}

const MORE_ROWS = 30;

/** AC-017: the first rows, and „Mehr zeigen“ until all are there. */
export function useMoreRows<T>(rows: readonly T[], first: number, testID: string) {
  const [limit, setLimit] = useState(first);
  const left = rows.length - limit;
  return {
    rows: rows.slice(0, limit),
    more:
      left > 0 ? (
        <Button
          label={`Mehr zeigen · ${left} weitere`}
          variant="link"
          size="sm"
          onPress={() => setLimit(limit + MORE_ROWS)}
          testID={testID}
        />
      ) : null,
  };
}
