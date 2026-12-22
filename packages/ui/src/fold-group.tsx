import { useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ARRIVE } from './check';
import { keyboardFocusRing } from './controls';
import { expandableA11y } from './expandable';
import { Icon, Text } from './primitives';
import { useTheme } from './theme-context';

export interface FoldGroupProps {
  /** The group's own name, e.g. "Waffeln". */
  title: string;
  /** What is in it, e.g. "3 Zutaten": shown while folded, always read by screen readers. */
  note: string;
  /** 1 = top; groups inside a group are 2 and 3, each a little indented and quieter. */
  level: 1 | 2 | 3;
  /** The state lives outside, e.g. kept on the device. */
  expanded: boolean;
  onToggle: () => void;
  /** Screen-reader words for the state, e.g. "aufgeklappt" / "zugeklappt" (iOS only). */
  expandedLabel: string;
  collapsedLabel: string;
  /** A button of its own at the right end, e.g. ⋯. */
  action?: ReactNode;
  children?: ReactNode;
  /** The group; the name is `${testID}-toggle`, the content `${testID}-body`. */
  testID?: string;
}

const NAME = { 1: 'cardTitle', 2: 'bodyStrong', 3: 'smallStrong' } as const;
const SPACE_ABOVE = { 1: 8, 2: 4, 3: 0 } as const;
const INDENT = 16;

/**
 * A titled part of a page that folds, with groups inside it (spec 0077, REQ-002): the ingredients
 * of "Desserts" and below them "Waffeln" and "Kuchen". Unlike `Disclosure` it holds content, not
 * what is done: its name is a heading and the page keeps its state.
 */
export function FoldGroup(props: FoldGroupProps) {
  const theme = useTheme();
  // Only what a tap unfolds fades in; a page that opens shows everything at once.
  const [touched, setTouched] = useState(false);
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  const a11y = expandableA11y(`${props.title}, ${props.note}`, props.expanded, Platform.OS, {
    expanded: props.expandedLabel,
    collapsed: props.collapsedLabel,
  });
  return (
    <View
      testID={props.testID}
      style={{ marginTop: SPACE_ABOVE[props.level], marginLeft: props.level === 1 ? 0 : INDENT }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingLeft: theme.shape.list === 'grouped' ? 14 : 0,
        }}
      >
        {/* Spec 0205, REQ-003 (Y12-03): under a section's level 2, a group is 3, its subgroup 4. */}
        <View accessibilityRole="header" aria-level={props.level + 2} style={{ flexShrink: 1 }}>
          <Pressable
            testID={id('toggle')}
            accessibilityRole="button"
            {...a11y}
            onPress={() => {
              setTouched(true);
              props.onToggle();
            }}
            style={(state) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                minHeight: 44,
                borderRadius: 6,
                opacity: state.pressed ? 0.6 : 1,
              },
              keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
            ]}
          >
            <Text variant={NAME[props.level]} style={{ flexShrink: 1 }}>
              {props.title}
            </Text>
            <Icon
              name={props.expanded ? 'chevron-down' : 'chevron-right'}
              size={18}
              color="muted"
            />
            {props.expanded ? null : (
              <Text variant="small" color="muted">
                {props.note}
              </Text>
            )}
          </Pressable>
        </View>
        {props.action}
      </View>
      {props.expanded ? (
        <Animated.View entering={touched ? ARRIVE : undefined} testID={id('body')}>
          {props.children}
        </Animated.View>
      ) : null}
    </View>
  );
}
