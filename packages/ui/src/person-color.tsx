import { View } from 'react-native';

import { Text } from './primitives';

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
export function PersonDot(props: {
  color: string;
  size?: number;
  /** Spec 0150: a ring instead of a filled dot (a planned training). */
  hollow?: boolean;
  testID?: string;
}) {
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
        // Round with its border too (content-box adds the border outside the size).
        borderRadius: size,
        backgroundColor: props.hollow ? 'transparent' : value,
        borderWidth: props.hollow ? 2 : 1.5,
        borderColor: props.hollow ? value : theme.colors.surface,
        boxSizing: 'content-box',
      }}
    />
  );
}

const BADGE = 28;

/**
 * Spec 0143, REQ-007: a person's colour as a round badge with the initial, for the rows of several
 * people in the Trainingsmodus („E“, „N“). The page colour is the ink, so it reads on light and dark
 * person colours alike. Decoration: the row's label names the person.
 */
export function PersonBadge(props: {
  color: string;
  name: string;
  size?: number;
  testID?: string;
}) {
  const theme = useTheme();
  const value = personColor(props.color, theme.mode) ?? theme.colors.textMuted;
  const size = props.size ?? BADGE;
  return (
    <View
      testID={props.testID}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        // Round with its border too (content-box adds the border outside the size).
        borderRadius: size,
        backgroundColor: value,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant="smallStrong" style={{ color: theme.colors.bg }}>
        {props.name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}
