import { Platform, type AccessibilityRole, type GestureResponderEvent } from 'react-native';

interface ClickLike {
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  button?: number;
}

/**
 * A pressable entry that is a real link on the web (spec 0074, AC-007): the browser offers "In
 * neuem Tab öffnen" and Cmd/Ctrl/Shift or the middle button open the page in a new tab; a plain
 * click opens it in the app as before. Native: only `onPress`.
 */
export function linkPress(
  href: string,
  onPress: () => void,
): {
  href?: string;
  accessibilityRole?: AccessibilityRole;
  onPress: (event: GestureResponderEvent) => void;
} {
  if (Platform.OS !== 'web') return { onPress: () => onPress() };
  return {
    href,
    // Only a link renders as `<a>`, the element the browser's "open in new tab" works on.
    accessibilityRole: 'link',
    onPress: (event) => {
      const click = event.nativeEvent as unknown as ClickLike;
      if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey || click.button === 1) {
        return;
      }
      event.preventDefault();
      onPress();
    },
  };
}

/**
 * The press of a button inside a `linkPress` entry (the heart of a list row): the button keeps the
 * click to itself, so the browser would follow the entry's link.
 */
export function pressInLink(onPress: () => void): (event: GestureResponderEvent) => void {
  return (event) => {
    if (Platform.OS === 'web') event.preventDefault();
    onPress();
  };
}
