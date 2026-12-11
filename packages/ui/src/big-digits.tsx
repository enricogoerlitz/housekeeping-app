import { Text } from 'react-native';

import { useBreakpoint, useTheme } from './theme-context';

/**
 * The size of the timer's digits (spec 0131, REQ-007): as large as „0:00“ fits across the window
 * and a third of its height, readable from the floor of the gym; never below the display size.
 */
export function bigDigitsSize(width: number, height: number): number {
  return Math.round(Math.max(72, Math.min(width * 0.36, height * 0.3, 260)));
}

/**
 * Numbers as the stage (DESIGN.md, „Sport“): huge tabular digits that do not jump while counting.
 * `color` is a token, e.g. a phase of `TIMER_PHASE_COLORS`.
 */
export function BigDigits(props: {
  children: string;
  color: string;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const theme = useTheme();
  const { width, height } = useBreakpoint();
  const size = bigDigitsSize(width, height);
  return (
    <Text
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
      // The digits change every second; screen readers hear them only when asked.
      accessibilityLiveRegion="none"
      allowFontScaling={false}
      style={{
        color: props.color,
        fontSize: size,
        lineHeight: Math.round(size * 1.05),
        fontWeight: theme.type.display.fontWeight ?? '800',
        fontVariant: ['tabular-nums'],
        letterSpacing: -size * 0.03,
        textAlign: 'center',
      }}
    >
      {props.children}
    </Text>
  );
}
