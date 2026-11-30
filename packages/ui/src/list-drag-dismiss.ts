import { useRef } from 'react';
import { Keyboard, Platform, type GestureResponderEvent } from 'react-native';

/** How far a finger moves the list before the keyboard goes (spec 0070, AC-011: typing keeps it). */
const DISMISS_DRAG = 12;

/** Puts the keyboard away: on the web the field with the cursor loses it. */
function dismissKeyboard(): void {
  if (Platform.OS !== 'web') {
    Keyboard.dismiss();
    return;
  }
  const active = typeof document === 'undefined' ? null : document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) active.blur();
}

/**
 * Spec 0070, REQ-010: a finger dragging a list puts the keyboard away (its search on phones); only
 * a real drag, so a tap or the list moving by itself while one types keeps it. Spread the
 * handlers on the list's container.
 */
export function useListDragDismiss(): {
  onTouchStart: (event: GestureResponderEvent) => void;
  onTouchMove: (event: GestureResponderEvent) => void;
} {
  const touchStart = useRef<number | undefined>(undefined);
  return {
    onTouchStart: (event) => {
      touchStart.current = event.nativeEvent.touches[0]?.pageY;
    },
    onTouchMove: (event) => {
      const start = touchStart.current;
      const y = event.nativeEvent.touches[0]?.pageY;
      if (start === undefined || y === undefined || Math.abs(y - start) < DISMISS_DRAG) return;
      touchStart.current = undefined;
      dismissKeyboard();
    },
  };
}
