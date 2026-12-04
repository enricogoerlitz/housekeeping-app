import { useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ARRIVE } from './check';
import { keyboardFocusRing } from './controls';
import { expandableA11y } from './expandable';
import { Icon } from './primitives';
import { useTheme } from './theme-context';

export interface TextDetailsProps {
  /** The head, text or nested `Text`. */
  summary: ReactNode;
  /** The head as plain words for screen readers. */
  label: string;
  /** Screen-reader words for the state, e.g. "aufgeklappt" / "zugeklappt" (iOS only). */
  expandedLabel: string;
  collapsedLabel: string;
  children?: ReactNode;
  /** The head is `${testID}-toggle`, the content `${testID}-body`. */
  testID?: string;
}

/**
 * A part of a text that folds (spec 0075, REQ-025), e.g. `<details>` in an answer of the agent:
 * folded at first, a tap on its head shows the content below it.
 */
export function TextDetails(props: TextDetailsProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  const a11y = expandableA11y(props.label, expanded, Platform.OS, {
    expanded: props.expandedLabel,
    collapsed: props.collapsedLabel,
  });
  return (
    <View testID={props.testID}>
      <Pressable
        testID={id('toggle')}
        accessibilityRole="button"
        {...a11y}
        onPress={() => setExpanded((open) => !open)}
        style={(state) => [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            borderRadius: 6,
            alignSelf: 'flex-start',
            opacity: state.pressed ? 0.6 : 1,
          },
          keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
        ]}
      >
        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color="muted" />
        <View style={{ flexShrink: 1 }}>{props.summary}</View>
      </Pressable>
      {expanded ? (
        <Animated.View entering={ARRIVE} testID={id('body')} style={{ paddingLeft: 24 }}>
          {props.children}
        </Animated.View>
      ) : null}
    </View>
  );
}
