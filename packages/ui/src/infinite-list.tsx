import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  FlatList,
  View,
  type HostInstance,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';

import { FOCUS_RING_ROOM } from './controls';
import { columnsFor, gridRows, type GridRow } from './grid-columns';
import { pageEnd } from './header-motion';
import { useListDragDismiss } from './list-drag-dismiss';
import { revealInScrollParent } from './scroll-reveal';
import { scrollableNode, useTopScroller } from './scroll-top';
import { PageScrollContext } from './shell';
import { BarEnd } from './tab-bar-room';
import { TabPreviewContext } from './tab-preview';

// Scroll positions of lists that were left, per `restoreKey`, while the app runs.
const positions = new Map<string, number>();
// How many rows a list had drawn when it was left, per `restoreKey`: coming back draws as many at
// once, so the remembered place is there in one jump instead of a visible run down (spec 0071,
// AC-016).
const drawnRows = new Map<string, number>();
// The width a grid was last measured at, per `restoreKey`: the same list drawn again (after a tab
// swipe that showed it beside the content, spec 0034, REQ-007) has no empty first frame.
const widths = new Map<string, number>();

export interface InfiniteListProps<T> {
  data: readonly T[];
  keyExtractor: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactElement;
  /** Group headings among the items; each sticks to the top until the next one comes (AC-010). */
  isGroupHeader?: (item: T) => boolean;
  /** Remembers the scroll position under this key, e.g. across view tabs and detail pages. */
  restoreKey?: string;
  /**
   * The item open beside the list (spec 0076, REQ-005): a list that appears with one starts where
   * it is, instead of at the place of `restoreKey`. Later ones do not move it.
   */
  revealKey?: string;
  /** Items drawn per step while scrolling; default 20. */
  batchSize?: number;
  /**
   * Turns the list into a grid of tiles: as many columns of at least this width as the list is
   * wide (spec 0008, REQ-004). Group headings span the whole width.
   */
  minColumnWidth?: number;
  /** Fewest columns of the grid, also when they get narrower; default 1 (e.g. 2 on phones). */
  minColumns?: number;
  /** Space between the tiles of the grid, across and down; default 12. */
  gap?: number;
  ListHeaderComponent?: ReactElement;
  ListEmptyComponent?: ReactElement;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * A long list without pages (spec 0005, REQ-007): the data is local, so this only draws the
 * visible rows plus a small reserve and draws more while scrolling. Inside a Screen with
 * `scroll={false}` it scrolls the page: header and toolbar react to it. With `minColumnWidth` it
 * is a grid that draws whole rows of tiles.
 */
export function InfiniteList<T>(props: InfiniteListProps<T>) {
  const page = useContext(PageScrollContext);
  // Beside a tab swipe (spec 0034, REQ-007) the list shows its place but never moves it.
  const preview = useContext(TabPreviewContext) !== undefined;
  const list = useRef<FlatList<GridRow<T>>>(null);
  const offset = useSharedValue(0);
  const [revealKey] = useState(props.revealKey);
  const saved =
    props.restoreKey && revealKey === undefined ? (positions.get(props.restoreKey) ?? 0) : 0;
  // The place to return to; 0 once it was reached (or there is none), so scrolling stays free.
  const target = useSharedValue(saved);
  const attempts = useRef(0);
  const pageScroll = page?.onScroll;
  // Spec 0089, REQ-006 (Enrico: „Ich will den Scroll nicht verlieren!“): coming back, also by a
  // swipe and beside one, the list stands at its place from the first frame, not at its top for a
  // frame; the page puts header and toolbar where they stand at that place.
  const [start] = useState(saved);
  const startPage = page?.onStart;
  useLayoutEffect(() => {
    if (start > 0) scrollInstantly(scrollableNode(list.current), start);
    startPage?.(start);
    // Once, where the list starts; later places come with its scroll events.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reported once, on mount
  }, []);
  // A list that scrolls the page goes to the top on a second tap on the active tab (spec 0057).
  useTopScroller(
    {
      node: () => scrollableNode(list.current),
      toTop: (animated) => list.current?.scrollToOffset({ offset: 0, animated }),
    },
    page !== undefined && !preview,
  );
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      offset.set(event.contentOffset.y);
      if (target.get() > 0 && event.contentOffset.y >= target.get() - 1) target.set(0);
      if (pageScroll) {
        // Spec 0118, REQ-002 (V-11): the bounce below the end is no scroll up for the header.
        const end = event.contentSize.height - event.layoutMeasurement.height;
        pageScroll(pageEnd(event.contentOffset.y, end > 0 ? end : undefined));
      }
    },
  });

  const { restoreKey } = props;
  const drawn = useRef(0);
  useEffect(
    () => () => {
      if (restoreKey && !preview) {
        positions.set(restoreKey, offset.get());
        drawnRows.set(restoreKey, drawn.current);
      }
    },
    [offset, restoreKey, preview],
  );

  // Spec 0070, REQ-010: a finger dragging the list puts the keyboard away.
  const { onTouchStart, onTouchMove } = useListDragDismiss();

  const grid = props.minColumnWidth !== undefined;
  const gap = props.gap ?? 12;
  // The grid needs its own width; it stays invisible for the one frame before it is measured.
  const [width, setWidth] = useState(() =>
    props.restoreKey ? widths.get(props.restoreKey) : undefined,
  );
  // Web: a screen left in a stack stays mounted but hidden (display: none), which loses the scroll
  // position. The place it had when it was hidden comes back once it shows again (spec 0008,
  // AC-015).
  const hiddenAt = useRef<number | undefined>(undefined);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width: measured, height } = event.nativeEvent.layout;
    if (height === 0) {
      if (hiddenAt.current === undefined) hiddenAt.current = offset.get();
      return;
    }
    // The tiles share the width inside the focus ring's room.
    if (grid) {
      const inner = Math.max(0, measured - 2 * FOCUS_RING_ROOM);
      setWidth(inner);
      if (restoreKey) widths.set(restoreKey, inner);
    }
    const back = hiddenAt.current;
    hiddenAt.current = undefined;
    if (back !== undefined && back > 0)
      list.current?.scrollToOffset({ offset: back, animated: false });
  };
  const columns = grid
    ? columnsFor(width ?? 0, {
        minColumnWidth: props.minColumnWidth ?? 0,
        gap,
        minColumns: props.minColumns,
      })
    : 1;
  const { data, isGroupHeader, keyExtractor, renderItem } = props;
  const rows = useMemo(
    () => gridRows(data, columns, isGroupHeader),
    [data, columns, isGroupHeader],
  );

  const batch = Math.max(1, Math.ceil((props.batchSize ?? 20) / columns));
  const [revealRow] = useState(() =>
    rows.findIndex(
      (row) =>
        row.kind === 'cells' &&
        row.cells.some((cell) => keyExtractor(cell.item, cell.index) === revealKey),
    ),
  );
  const firstDrawn =
    saved > 0 && restoreKey
      ? Math.max(batch, drawnRows.get(restoreKey) ?? 0)
      : batch + Math.max(0, revealRow);
  const revealNode = useRef<HostInstance>(null);
  const measured = !grid || width !== undefined;
  useLayoutEffect(() => {
    if (measured) revealInScrollParent(revealNode.current, { align: 'nearest' });
  }, [measured]);
  const headerShift = props.ListHeaderComponent ? 1 : 0;
  const sticky = isGroupHeader
    ? rows.flatMap((row, index) => (row.kind === 'header' ? [index + headerShift] : []))
    : undefined;

  const rowKey = (row: GridRow<T>) =>
    row.kind === 'header'
      ? keyExtractor(row.item, row.index)
      : row.cells[0]
        ? keyExtractor(row.cells[0].item, row.cells[0].index)
        : 'empty';
  const renderRow = (row: GridRow<T>) => {
    if (row.kind === 'header') return renderItem(row.item, row.index);
    const reveals =
      revealKey !== undefined &&
      row.cells.some((cell) => keyExtractor(cell.item, cell.index) === revealKey);
    const [only] = row.cells;
    if (!grid && only) {
      const item = renderItem(only.item, only.index);
      return reveals ? <View ref={revealNode}>{item}</View> : item;
    }
    return (
      <View
        ref={reveals ? revealNode : undefined}
        style={{ flexDirection: 'row', gap, paddingBottom: gap }}
      >
        {row.cells.map((cell) => (
          <View key={keyExtractor(cell.item, cell.index)} style={CELL}>
            {renderItem(cell.item, cell.index)}
          </View>
        ))}
        {/* The last row keeps the column width of the others. */}
        {Array.from({ length: columns - row.cells.length }, (_, index) => (
          <View key={`filler-${index}`} style={CELL} />
        ))}
      </View>
    );
  };

  return (
    <Animated.FlatList
      ref={list}
      testID={props.testID}
      data={rows}
      keyExtractor={rowKey}
      renderItem={({ item, index }) => {
        drawn.current = Math.max(drawn.current, index + 1);
        return renderRow(item);
      }}
      extraData={columns}
      stickyHeaderIndices={sticky}
      initialNumToRender={firstDrawn}
      maxToRenderPerBatch={batch}
      windowSize={7}
      ListHeaderComponent={props.ListHeaderComponent}
      ListEmptyComponent={props.ListEmptyComponent}
      // Spec 0227: the end of the page stands clear of the floating tab bar.
      ListFooterComponent={page ? <BarEnd /> : undefined}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
      onLayout={onLayout}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      // The list reaches past its place by the room of the focus ring and its content comes back
      // by as much, so the ring of an item at the edge is not cut (spec 0031, REQ-034).
      style={[
        { flex: 1, margin: -FOCUS_RING_ROOM },
        grid && width === undefined ? { opacity: 0 } : null,
        props.style,
      ]}
      contentContainerStyle={
        page
          ? [
              {
                paddingTop: page.inset + FOCUS_RING_ROOM,
                paddingBottom: 24 + FOCUS_RING_ROOM,
                paddingHorizontal: FOCUS_RING_ROOM,
              },
              page.touch,
            ]
          : { padding: FOCUS_RING_ROOM }
      }
      onContentSizeChange={() => {
        const goal = target.get();
        if (goal <= 0) return;
        // The list only grows while it draws rows near its end: jump as far as it goes, and
        // again after each growth, until the saved place is reached.
        attempts.current += 1;
        if (attempts.current > 40) target.set(0);
        else list.current?.scrollToOffset({ offset: goal, animated: false });
      }}
    />
  );
}

/**
 * Scrolls at once. Not `scrollTo`: react-native-web gives a scroll view's element its own
 * `scrollTo({ x, y, animated })`, which reads `{ top }` as "to 0, animated".
 */
function scrollInstantly(node: unknown, top: number): void {
  if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
  node.scrollTop = top;
}

const CELL: ViewStyle = { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 };
