import { useRef } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';

/**
 * A preselected chip further out in a row of chips is scrolled into view once (spec 0140; spec
 * 0204, AC-012 for the day of "Vorschlag prüfen"). Children report their layout before the row:
 * the row's `onLayout` gets `onRow`, the chosen chip's wrapper `onChip`.
 */
export function useRevealChip() {
  const scroller = useRef<ScrollViewInstance>(null);
  const revealed = useRef(false);
  const visibleWidth = useRef(0);
  const chosenAt = useRef<{ x: number; width: number } | undefined>(undefined);
  const reveal = () => {
    const chip = chosenAt.current;
    if (revealed.current || !chip || visibleWidth.current === 0) return;
    revealed.current = true;
    // Only when it is cut off; a little of the chip before it stays in view.
    if (chip.x + chip.width > visibleWidth.current) {
      scroller.current?.scrollTo({ x: chip.x - 96, animated: false });
    }
  };
  return {
    scroller,
    onRow: (event: LayoutChangeEvent) => {
      visibleWidth.current = event.nativeEvent.layout.width;
      reveal();
    },
    onChip: (event: LayoutChangeEvent) => {
      const { x, width } = event.nativeEvent.layout;
      chosenAt.current = { x, width };
      reveal();
    },
  };
}
