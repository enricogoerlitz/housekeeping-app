import { useState } from 'react';
import { Pressable, type ViewStyle } from 'react-native';

import { keyboardFocusRing } from './controls';
import { Text } from './primitives';
import { linkEnter } from './space-key';
import { useTheme } from './theme-context';

/** The page shown now: a main landmark none of whose ancestors is hidden. */
function shownMain(): HTMLElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const mains = document.querySelectorAll<HTMLElement>('main, [role="main"]');
  return [...mains].find((main) => {
    for (let node: HTMLElement | null = main; node; node = node.parentElement) {
      if (getComputedStyle(node).display === 'none' || node.hasAttribute('inert')) return false;
    }
    return true;
  });
}

const HIDDEN: ViewStyle = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
};

/**
 * Spec 0194, REQ-013 (Y11-11, WCAG 2.4.1): „Zum Inhalt“, the first stop of the keyboard, unseen
 * until it has the focus; it hands the focus to the page shown, past the navigation. Web only.
 */
export function SkipLink(props: { label: string }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const toMain = () => shownMain()?.focus({ preventScroll: true });
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={props.label}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={toMain}
      {...linkEnter(toMain)}
      style={[
        focused
          ? {
              position: 'absolute',
              top: 8,
              left: 8,
              zIndex: 20,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: theme.shape.radius.button,
              backgroundColor: theme.colors.surface,
            }
          : HIDDEN,
        keyboardFocusRing(theme, focused),
      ]}
    >
      <Text variant="bodyStrong">{props.label}</Text>
    </Pressable>
  );
}
