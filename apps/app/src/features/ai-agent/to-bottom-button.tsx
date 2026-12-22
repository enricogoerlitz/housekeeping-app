import { IconButton, useTheme } from '@housekeeping/ui';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, View, type HostInstance } from 'react-native';

// Spec 0069, REQ-015: back to the end of the chat, floating over its bottom edge at the right, clear
// of the buttons of the cards under it ("Absenden", AC-077). Review 03.12.: it never lies on
// something to press — the card/list switch of a set, a card's buttons: while one is under it, it
// steps aside (fades out) until the chat has scrolled on.

/** Stepping aside is a change of state: 150 ms (DESIGN.md, Bewegung). */
const FADE = { transitionProperty: 'opacity', transitionDuration: '150ms' } as object;

const PRESSABLE =
  'button, a[href], input, textarea, select, [role="button"], [role="link"], [role="tab"], ' +
  '[role="switch"], [role="checkbox"], [role="radio"]';
/**
 * Wider than this a control is a row (an answer of a survey, a list entry): it stays reachable
 * beside the button, which then keeps its place (AC-077).
 */
const ROW_WIDE = 200;

/** The control of the chat at this point, if it is one the button could hide. */
function controlAt(x: number, y: number, button: HTMLElement): boolean {
  return document.elementsFromPoint(x, y).some((under) => {
    if (button.contains(under) || !under.closest('[data-testid="agent-messages"]')) return false;
    const control = under.closest(PRESSABLE);
    return control !== null && control.getBoundingClientRect().width < ROW_WIDE;
  });
}

/** True while one of the chat's controls lies under `node` (web; elsewhere never). */
function useOverPressable(node: RefObject<HostInstance | null>, shown: boolean): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!shown || Platform.OS !== 'web' || typeof document === 'undefined') return;
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = node.current as unknown;
        if (!(element instanceof HTMLElement)) return;
        const box = element.getBoundingClientRect();
        const points = [
          [box.left + box.width / 2, box.top + box.height / 2],
          [box.left + 4, box.top + 4],
          [box.right - 4, box.top + 4],
          [box.left + 4, box.bottom - 4],
          [box.right - 4, box.bottom - 4],
        ] as const;
        setOver(points.some(([x, y]) => controlAt(x, y, element)));
      });
    };
    check();
    document.addEventListener('scroll', check, { capture: true, passive: true });
    window.addEventListener('resize', check);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', check, { capture: true });
      window.removeEventListener('resize', check);
    };
  }, [node, shown]);
  // A stale "over" from before it was hidden does not count once it shows again: checked anew.
  return shown && over;
}

export function ToBottomButton(props: { shown: boolean; onPress: () => void }) {
  const theme = useTheme();
  const node = useRef<HostInstance>(null);
  const over = useOverPressable(node, props.shown);
  if (!props.shown) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', top: -60, left: 0, right: 0, alignItems: 'flex-end' }}
    >
      <View
        ref={node}
        pointerEvents={over ? 'none' : 'auto'}
        aria-hidden={over}
        testID={over ? 'agent-to-bottom-aside' : undefined}
        style={{
          ...FADE,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surfaceRaised,
          boxShadow: theme.colors.shadowRaised,
          opacity: over ? 0 : 1,
        }}
      >
        <IconButton
          icon="arrow-down"
          label="Nach unten"
          onPress={props.onPress}
          // Spec 0181, REQ-004 (S9-14): it only scrolls; the cursor and the keyboard stay.
          keepsField
          testID="agent-to-bottom"
        />
      </View>
    </View>
  );
}
