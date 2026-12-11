import { View } from 'react-native';

import { useTheme } from './theme-context';
import type { ColorMode } from './themes';

// Personenfarben of Sport (spec 0130, REQ-007, Entscheidung 11): the keys are the ones of
// household_members.sport_color; the values stand out 3:1 against the Volt pages and cards, so a
// dot names its person in light and dark (WCAG 1.4.11). Limette is the darker olive in light mode:
// lime itself is a fill, never a mark on a light ground (volt.ts).
export const PERSON_COLORS: Record<string, Record<ColorMode, string>> = {
  lime: { light: '#5F8A00', dark: '#C9F03A' },
  blue: { light: '#2563EB', dark: '#6EA2FF' },
  orange: { light: '#D0530A', dark: '#FF9A52' },
  pink: { light: '#CC2F78', dark: '#FF7AB8' },
  violet: { light: '#7A4BDB', dark: '#B39BFF' },
  cyan: { light: '#0B8290', dark: '#3FD0DF' },
};

export function personColor(key: string, mode: ColorMode): string | undefined {
  return Object.hasOwn(PERSON_COLORS, key) ? PERSON_COLORS[key]?.[mode] : undefined;
}

const DOT = 10;

/**
 * A person's colour as a round dot, with a thin ring of the card colour so it shows on a chosen
 * chip too. Decoration: the name next to it is what the screen reader says.
 */
export function PersonDot(props: { color: string; size?: number; testID?: string }) {
  const theme = useTheme();
  const value = personColor(props.color, theme.mode);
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
        borderColor: theme.colors.surface,
        boxSizing: 'content-box',
      }}
    />
  );
}
