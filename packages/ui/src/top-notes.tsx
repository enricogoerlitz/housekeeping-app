import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** How long the notes above the pages glide in or out (spec 0171, REQ-009). */
export const NOTES_GLIDE_MS = 220;

const GLIDE = (
  Platform.OS === 'web'
    ? {
        transitionProperty: 'height',
        transitionDuration: `${NOTES_GLIDE_MS}ms`,
        transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
      }
    : null
) as ViewStyle | null;

/**
 * Whether the notes above the pages ("Offline – …", the update, the install tip) are drawn and
 * open (spec 0171, REQ-009, BL-03): coming ones are drawn closed for a frame and then open, going
 * ones close and stay drawn until their glide is over, so the page below moves with them instead
 * of jumping in one frame. Notes there from the start stand at once; reduced motion changes at once.
 */
export function useNotesPresence(shown: boolean): { present: boolean; open: boolean } {
  const reduced = useReducedMotion();
  const [present, setPresent] = useState(shown);
  const [open, setOpen] = useState(shown);
  if (shown && !present) setPresent(true);
  if (reduced && open !== shown) setOpen(shown);
  if (reduced && present !== shown) setPresent(shown);
  if (!shown && open) setOpen(false);
  useEffect(() => {
    if (reduced) return undefined;
    if (shown && !open) {
      // Drawn closed first, so the height has a start to glide from.
      let second: number | undefined;
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setOpen(true));
      });
      return () => {
        cancelAnimationFrame(first);
        if (second !== undefined) cancelAnimationFrame(second);
      };
    }
    if (!shown && present) {
      const timer = setTimeout(() => setPresent(false), NOTES_GLIDE_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [shown, open, present, reduced]);
  return { present, open };
}

/**
 * The area of the notes above the pages: closed as high as `collapsedHeight` (the room the page
 * kept free above itself, the status bar), open as high as its content; the height glides.
 */
export function NotesArea(props: {
  open: boolean;
  collapsedHeight: number;
  children: ReactNode;
  testID?: string;
}) {
  const [height, setHeight] = useState<number>();
  const reduced = useReducedMotion();
  return (
    <View
      testID={props.testID}
      style={[
        { overflow: 'hidden', height: props.open ? height : props.collapsedHeight },
        reduced ? null : GLIDE,
      ]}
    >
      <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>{props.children}</View>
    </View>
  );
}
