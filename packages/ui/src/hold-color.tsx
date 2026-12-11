import { View } from 'react-native';

import { useTheme } from './theme-context';

// Griff-Farben of a gym (spec 0144, Entscheidung 4): the keys are those of ROUTE_COLORS in
// packages/core; the values are the hold colours themselves, the same in light and dark. A ring in
// the muted text colour keeps white on a light card and black on a dark one visible (WCAG 1.4.11).
export const HOLD_COLORS: Record<string, string> = {
  yellow: '#F5D90A',
  green: '#2FA84F',
  blue: '#2563EB',
  red: '#DC2626',
  black: '#111111',
  white: '#FFFFFF',
  purple: '#8B3FD9',
  orange: '#F97316',
  pink: '#EC4899',
  grey: '#8A8F98',
};

export function holdColor(key: string | undefined): string | undefined {
  return key !== undefined && Object.hasOwn(HOLD_COLORS, key) ? HOLD_COLORS[key] : undefined;
}

const DOT = 14;

/**
 * A route's hold colour as a round dot with a ring. Decoration: the colour's name next to it is what
 * the screen reader says. Nothing for an unknown colour (one of a newer app version).
 */
export function HoldDot(props: { color: string | undefined; size?: number; testID?: string }) {
  const theme = useTheme();
  const value = holdColor(props.color);
  if (!value) return null;
  const size = props.size ?? DOT;
  return (
    <View
      testID={props.testID}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: value,
        borderWidth: 1.5,
        borderColor: theme.colors.textMuted,
      }}
    />
  );
}
