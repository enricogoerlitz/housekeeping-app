import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  ScrollView,
  View,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { FOCUS_RING_ROOM, IconButton } from './controls';
import { useFinePointer } from './pointer';
import {
  pageOffset,
  revealOffset,
  scrollFade,
  scrollFadeMask,
  ScrollRowRevealContext,
} from './scroll-fade';

/** The round arrows over the edges of a row of cards. */
const ARROW = 36;
/** An arrow and its distance to the edge, kept clear around an item scrolled in (REQ-009). */
const ARROW_ROOM = ARROW + 12;

export interface ScrollRowProps {
  children?: ReactNode;
  gap?: number;
  /** Extra style of the content row, e.g. its own side padding. */
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * Names of the arrows a mouse gets at an edge where more follows (review 03.12.: cards in the
   * chat, cut at the right edge). Without them only the fade shows it.
   */
  arrows?: { previous: string; next: string };
  testID?: string;
}

/**
 * A row of chips or tiles that scrolls sideways. It leaves room for the focus ring on all four
 * sides, also around the first and the last item, without moving the row (spec 0019, AC-005). On
 * the web it fades out at an edge where more follows, so the item there is not cut hard; a chip
 * chosen there scrolls in whole (iN-08, review 0004).
 */
export function ScrollRow(props: ScrollRowProps) {
  const [row, setRow] = useState({ offset: 0, content: 0, view: 0 });
  const fade = scrollFade(row);
  const mask = Platform.OS === 'web' ? scrollFadeMask(fade) : undefined;
  const scroller = useRef<ScrollViewInstance>(null);
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  // The ScrollView's own call (on the web it replaces the element's `scrollTo`): `x`, not `left`.
  const go = (direction: 1 | -1) =>
    scroller.current?.scrollTo({ x: pageOffset(row, direction), animated: !reduced });
  const arrow = (direction: 1 | -1) =>
    props.arrows ? (
      <View
        style={{
          position: 'absolute',
          top: '50%',
          marginTop: -ARROW / 2,
          ...(direction === 1 ? { right: 4 } : { left: 4 }),
        }}
      >
        <IconButton
          icon={direction === 1 ? 'chevron-right' : 'chevron-left'}
          label={direction === 1 ? props.arrows.next : props.arrows.previous}
          variant="soft"
          size={ARROW}
          // Spec 0208, REQ-009 (Y13-02): the keyboard reaches every chip itself.
          focusable={false}
          onPress={() => go(direction)}
          testID={
            props.testID ? `${props.testID}-${direction === 1 ? 'next' : 'previous'}` : undefined
          }
        />
      </View>
    ) : null;
  // With the arrows shown, an item scrolled in keeps clear of them, not only of the fade.
  const margin = props.arrows && fine ? ARROW_ROOM : undefined;
  // On the web the ScrollView's ref is its element; the chip hands over its own.
  const reveal = useCallback(
    (item: unknown) => {
      const node = scroller.current as unknown;
      if (typeof HTMLElement === 'undefined') return;
      if (!(node instanceof HTMLElement) || !(item instanceof HTMLElement)) return;
      const left = node.getBoundingClientRect().left - node.scrollLeft;
      const box = item.getBoundingClientRect();
      const next = revealOffset(
        { offset: node.scrollLeft, content: node.scrollWidth, view: node.clientWidth },
        { start: box.left - left, end: box.right - left },
        margin,
      );
      // The ScrollView's own call, like `go`: with `left` it scrolled to 0 (review 03.12., iN-08).
      if (next !== undefined) scroller.current?.scrollTo({ x: next, animated: !reduced });
    },
    [reduced, margin],
  );
  // Spec 0208, REQ-009 (Y13-02): an item that takes the focus scrolls in whole; the browser
  // would leave it under the arrow while a few pixels of it show.
  useEffect(() => {
    const node = scroller.current as unknown;
    if (!margin || typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
    // A frame later: Safari's own scroll to the focused element would stop a smooth scroll begun
    // in the same task.
    const onFocus = (event: FocusEvent) => requestAnimationFrame(() => reveal(event.target));
    node.addEventListener('focusin', onFocus);
    return () => node.removeEventListener('focusin', onFocus);
  }, [margin, reveal]);
  const scrolling = (
    <ScrollView
      ref={scroller}
      testID={props.testID}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={32}
      onLayout={(event) => {
        const view = event.nativeEvent.layout.width;
        setRow((current) => (current.view === view ? current : { ...current, view }));
      }}
      onContentSizeChange={(content) =>
        setRow((current) => (current.content === content ? current : { ...current, content }))
      }
      onScroll={(event) => {
        const offset = event.nativeEvent.contentOffset.x;
        setRow((current) => (current.offset === offset ? current : { ...current, offset }));
      }}
      style={[
        { flexGrow: 0, margin: -FOCUS_RING_ROOM },
        mask ? ({ maskImage: mask, WebkitMaskImage: mask } as unknown as ViewStyle) : null,
      ]}
      contentContainerStyle={[
        { gap: props.gap ?? 8, alignItems: 'center', padding: FOCUS_RING_ROOM },
        props.contentStyle,
      ]}
    >
      {props.children}
    </ScrollView>
  );
  return (
    <ScrollRowRevealContext.Provider value={Platform.OS === 'web' ? reveal : undefined}>
      {props.arrows && fine ? (
        <View>
          {scrolling}
          {fade.start ? arrow(-1) : null}
          {fade.end ? arrow(1) : null}
        </View>
      ) : (
        scrolling
      )}
    </ScrollRowRevealContext.Provider>
  );
}
