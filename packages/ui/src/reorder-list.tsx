import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  PanResponder,
  Platform,
  Pressable,
  View,
  type AccessibilityActionEvent,
  type HostInstance,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { announce } from './announce';
import { IconButton, keyboardFocusRing, keyboardFocus } from './controls';
import { Menu } from './choice';
import { haptic } from './haptics';
import { List, ListRow } from './lists';
import { Icon, Text } from './primitives';
import { reorderScroll, type ReorderScroll } from './reorder-scroll';
import { useBreakpoint, useTheme } from './theme-context';
import { ariaRef, mergeRefs } from './hint';

export interface ReorderListItem {
  key: string;
  name: string;
  subtitle?: string;
  /** Shown muted, e.g. a hidden area. */
  muted?: boolean;
}

/** The words of the list; they live with the feature, not here. */
export interface ReorderListLabels {
  /** The drag handle ≡, e.g. "Getränke verschieben". */
  handle: (name: string) => string;
  up: (name: string) => string;
  down: (name: string) => string;
  /** Phones: the button that opens `up` and `down`, e.g. "Platz von Getränke ändern". */
  move: (name: string) => string;
  /** Said after every move: "Getränke, Position 1 von 14" (index 0-based). */
  position: (name: string, index: number, total: number) => string;
  /** With `onPress`: the accessible name of a row, e.g. "Badehose 2× bearbeiten". */
  open?: (name: string) => string;
}

export interface ReorderListProps<T extends ReorderListItem> {
  items: readonly T[];
  /** Moves the entry to `toIndex` (0-based, counted without the entry itself). */
  onMove: (key: string, toIndex: number) => void;
  labels: ReorderListLabels;
  /** Offline: no dragging, the arrows are greyed out with `disabledHint`. */
  disabled?: boolean;
  disabledHint?: string;
  /** More buttons at the end of a row, e.g. "Ausblenden" or ⋯. */
  trailing?: (item: T, index: number) => ReactNode;
  /**
   * The ⋯ of `trailing` offers "Nach oben" and "Nach unten": on phones the row then needs no button
   * of its own for it.
   */
  trailingMoves?: boolean;
  /**
   * A tap on the row (name and subtitle; handle, arrows and `trailing` stay buttons of their
   * own), e.g. to open the details. Disabled together with the list, with `disabledHint`.
   */
  onPress?: (key: string) => void;
  /**
   * Prefix of the test ids: rows `${testID}-row-${key}`, handle `-handle-`, arrows `-up-` and
   * `-down-`, position `-pos-`, the press area `-open-`; the list itself is `${testID}-list`.
   */
  testID?: string;
}

// A drag starts on the handle only; the rows around make room in 150 ms (on-screen movement).
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const MAKE_ROOM_MS = 150;
const SETTLE_MS = 150;
const RESET_FALLBACK_MS = 120;
// react-native-web passes these through to the DOM; native has no such props and ignores them.
type KeyEvent = { key: string; preventDefault: () => void };
const WEB_HANDLE: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ cursor: 'grab', touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
    : null;

interface Layout {
  y: number;
  height: number;
}

interface DragState {
  /** Index of the dragged row, -1 while nothing is dragged. */
  from: SharedValue<number>;
  /** Where it would land (index without the dragged row). */
  to: SharedValue<number>;
  dy: SharedValue<number>;
  /** The room the dragged row takes in the list: its height and the theme's gap to the next. */
  room: SharedValue<number>;
}

/**
 * Final index of the row at `from` moved by `offset`, from the rows' measured layouts: a row makes
 * room once the dragged one covers half of it, so the gap is always where the dragged row is.
 */
function dropIndex(layouts: readonly Layout[], from: number, offset: number): number {
  const own = layouts[from];
  if (!own) return from;
  const top = own.y + offset;
  const bottom = top + own.height;
  let index = 0;
  layouts.forEach((layout, other) => {
    const center = layout.y + layout.height / 2;
    if (other !== from && center < (other < from ? top : bottom)) index++;
  });
  return index;
}

/** How far the dragged row travels to its new place, up to the far edge of the row it passes. */
function travel(layouts: readonly Layout[], from: number, to: number): number {
  const own = layouts[from];
  const target = layouts[to];
  if (!own || !target) return 0;
  return to > from ? target.y + target.height - own.y - own.height : target.y - own.y;
}

/** The distance the theme leaves between two rows ("Frisch" lays them out as tiles). */
function gapOf(layouts: readonly Layout[]): number {
  const [first, second] = layouts;
  return first && second ? Math.max(0, second.y - first.y - first.height) : 0;
}

/**
 * Where a row stands now. On the web onLayout reports a new size but not a new place, so after a
 * reorder the stored one is old (spec 0076, REQ-014): the element itself knows, without the offsets
 * of an animation that still runs. Native reports every move.
 */
function layoutOf(node: unknown, reported: Layout | undefined): Layout {
  if (Platform.OS === 'web' && node instanceof HTMLElement) {
    return { y: node.offsetTop, height: node.offsetHeight };
  }
  return reported ?? { y: 0, height: 0 };
}

/**
 * "Liste zum Ordnen" (spec 0007, REQ-009, REQ-010): a list whose order the user sets. Three ways,
 * all equal: drag the handle ≡ (the row follows the finger or mouse, the others make room, a
 * light haptic on the drop), the arrows "nach oben" / "nach unten" on every row, and on the web
 * the arrow keys on the focused handle. Every move is announced for screen readers
 * ("Getränke, Position 1 von 14"); screen readers also get the moves as row actions.
 */
export function ReorderList<T extends ReorderListItem>(props: ReorderListProps<T>) {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const dy = useSharedValue(0);
  const room = useSharedValue(0);
  const drag: DragState = { from, to, dy, room };
  // Measured rows by key and the shown order; the drag reads both when it starts.
  const layouts = useSharedValue<Record<string, Layout>>({});
  const keys = useSharedValue<string[]>([]);
  const handles = useRef(new Map<string, HostInstance>());
  const [rowNodes] = useState(() => new Map<string, HostInstance>());
  const [focusKey, setFocusKey] = useState<string | undefined>();
  const order = props.items.map((item) => item.key).join('\n');

  // The new order is on screen: the rows drop their offsets in the same frame.
  useLayoutEffect(() => {
    keys.set(order.split('\n'));
    from.set(-1);
    to.set(-1);
    dy.set(0);
  }, [order, keys, from, to, dy]);

  // A keyboard move re-renders the rows; the handle keeps the focus.
  useEffect(() => {
    if (focusKey === undefined) return;
    handles.current.get(focusKey)?.focus();
  }, [order, focusKey]);

  const shownOrder = useRef(order);
  useLayoutEffect(() => {
    shownOrder.current = order;
  }, [order]);

  const total = props.items.length;
  const move = (key: string, toIndex: number, via: 'drag' | 'button') => {
    const item = props.items.find((candidate) => candidate.key === key);
    const index = Math.max(0, Math.min(total - 1, toIndex));
    if (!item) return;
    const before = order;
    try {
      props.onMove(key, index);
    } finally {
      // Refused (e.g. offline or an error shown by the caller): the dragged row goes back.
      setTimeout(() => {
        if (shownOrder.current !== before) return;
        from.set(-1);
        to.set(-1);
        dy.set(0);
      }, RESET_FALLBACK_MS);
    }
    if (via === 'drag') haptic('drop');
    announce(props.labels.position(item.name, index, total));
  };

  return (
    <List testID={props.testID ? `${props.testID}-list` : undefined}>
      {props.items.map((item, index) => (
        <ReorderRow
          key={item.key}
          item={item}
          index={index}
          total={total}
          drag={drag}
          layouts={layouts}
          keys={keys}
          rowNodes={rowNodes}
          registerHandle={(node) => {
            if (node) handles.current.set(item.key, node);
            else handles.current.delete(item.key);
          }}
          onMove={(toIndex, via) => {
            if (via === 'key') setFocusKey(item.key);
            move(item.key, toIndex, via === 'drag' ? 'drag' : 'button');
          }}
          labels={props.labels}
          disabled={props.disabled}
          disabledHint={props.disabledHint}
          trailing={props.trailing?.(item, index)}
          trailingMoves={props.trailingMoves}
          onPress={props.onPress ? () => props.onPress?.(item.key) : undefined}
          testID={props.testID}
        />
      ))}
    </List>
  );
}

interface ReorderRowProps {
  item: ReorderListItem;
  index: number;
  total: number;
  drag: DragState;
  layouts: SharedValue<Record<string, Layout>>;
  keys: SharedValue<string[]>;
  rowNodes: Map<string, HostInstance>;
  registerHandle: (node: HostInstance | null) => void;
  onMove: (toIndex: number, via: 'drag' | 'button' | 'key') => void;
  labels: ReorderListLabels;
  disabled?: boolean;
  disabledHint?: string;
  trailing?: ReactNode;
  trailingMoves?: boolean;
  onPress?: () => void;
  testID?: string;
}

function ReorderRow(props: ReorderRowProps) {
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const reduced = useReducedMotion();
  const { from, to, dy, room } = props.drag;
  const { layouts, keys, rowNodes, registerHandle } = props;
  const ownIndex = useSharedValue(props.index);
  const enabled = useSharedValue(!props.disabled);
  const [focused, setFocused] = useState(false);
  const [pressFocused, setPressFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Set on release: where the row lands; the effect below commits the move once it glided there.
  const [landing, setLanding] = useState<number | undefined>();
  useEffect(() => {
    ownIndex.set(props.index);
    enabled.set(!props.disabled);
  }, [props.index, props.disabled, ownIndex, enabled]);

  const commit = useEffectEvent((toIndex: number) => props.onMove(toIndex, 'drag'));
  useEffect(() => {
    if (landing === undefined) return;
    const timer = setTimeout(
      () => {
        setLanding(undefined);
        commit(landing);
      },
      reduced ? 0 : SETTLE_MS,
    );
    return () => clearTimeout(timer);
  }, [landing, reduced]);

  const [{ responder, stopScroll }] = useState(() => {
    let rows: Layout[] = [];
    let scroll: ReorderScroll | undefined;
    let pulled = 0;
    // The row follows the pointer, also while the list scrolls under it.
    const follow = () => {
      const index = ownIndex.get();
      const offset = pulled + (scroll?.scrolled() ?? 0);
      dy.set(offset);
      to.set(dropIndex(rows, index, offset));
    };
    const stopScroll = () => {
      scroll?.stop();
      scroll = undefined;
    };
    const finish = () => {
      stopScroll();
      const index = ownIndex.get();
      const target = to.get();
      setDragging(false);
      if (target === index || target < 0) {
        dy.set(withTiming(0, { duration: SETTLE_MS, easing: EASE_OUT }, () => from.set(-1)));
        to.set(index);
        return;
      }
      // Glide into the gap, then commit; the list resets the offsets with the new order.
      dy.set(withTiming(travel(rows, index, target), { duration: SETTLE_MS, easing: EASE_OUT }));
      setLanding(target);
    };
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => enabled.get(),
      onStartShouldSetPanResponderCapture: () => enabled.get(),
      onMoveShouldSetPanResponderCapture: () => enabled.get(),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const index = ownIndex.get();
        const measured = layouts.get();
        const shown = keys.get();
        rows = shown.map((key) => layoutOf(rowNodes.get(key), measured[key]));
        room.set((rows[index]?.height ?? 0) + gapOf(rows));
        pulled = 0;
        scroll = reorderScroll(rowNodes.get(shown[index] ?? ''), follow);
        dy.set(0);
        to.set(index);
        from.set(index);
        setDragging(true);
      },
      onPanResponderMove: (_event, gesture) => {
        pulled = gesture.dy;
        scroll?.pointAt(gesture.moveY);
        follow();
      },
      onPanResponderRelease: () => finish(),
      // Taken over (e.g. by a scroll view): the row lands where it was last shown.
      onPanResponderTerminate: () => finish(),
    });
    return { responder, stopScroll };
  });
  // A row that goes mid-drag (a sync removed it) must not keep the page scrolling.
  useEffect(() => stopScroll, [stopScroll]);

  const rowStyle = useAnimatedStyle(() => {
    const dragged = from.get();
    const index = ownIndex.get();
    if (dragged < 0) return { transform: [{ translateY: 0 }], zIndex: 0 };
    if (index === dragged) return { transform: [{ translateY: dy.get() }], zIndex: 2 };
    const target = to.get();
    let shift = 0;
    if (dragged < target && index > dragged && index <= target) shift = -room.get();
    else if (target < dragged && index >= target && index < dragged) shift = room.get();
    return {
      transform: [
        {
          translateY: withTiming(shift, {
            duration: MAKE_ROOM_MS,
            easing: EASE_IN_OUT,
            reduceMotion: ReduceMotion.System,
          }),
        },
      ],
      zIndex: 0,
    };
  });

  const { item, index, total, labels } = props;
  const id = (part: string) => (props.testID ? `${props.testID}-${part}-${item.key}` : undefined);
  const first = index === 0;
  const last = index === total - 1;
  const onKeyDown = (event: KeyEvent) => {
    if (props.disabled) return;
    if (event.key === 'ArrowUp' && !first) {
      event.preventDefault();
      props.onMove(index - 1, 'key');
    } else if (event.key === 'ArrowDown' && !last) {
      event.preventDefault();
      props.onMove(index + 1, 'key');
    }
  };
  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (props.disabled) return;
    if (event.nativeEvent.actionName === 'moveUp' && !first) props.onMove(index - 1, 'button');
    if (event.nativeEvent.actionName === 'moveDown' && !last) props.onMove(index + 1, 'button');
  };

  return (
    <Animated.View
      ref={(node: HostInstance | null) => {
        if (node) rowNodes.set(item.key, node);
        else rowNodes.delete(item.key);
      }}
      testID={id('row')}
      onLayout={(event: LayoutChangeEvent) => {
        const { y, height: rowHeight } = event.nativeEvent.layout;
        const key = props.item.key;
        layouts.set((measured) => ({ ...measured, [key]: { y, height: rowHeight } }));
      }}
      style={[
        rowStyle,
        dragging
          ? {
              backgroundColor: theme.colors.surface,
              borderRadius: theme.shape.radius.control,
              outlineWidth: 1,
              outlineColor: theme.colors.border,
              outlineStyle: 'solid',
            }
          : null,
      ]}
      accessibilityActions={[
        { name: 'moveUp', label: labels.up(item.name) },
        { name: 'moveDown', label: labels.down(item.name) },
      ]}
      onAccessibilityAction={onAccessibilityAction}
    >
      <ListRow
        title={
          props.onPress ? (
            // Only name and subtitle press: buttons inside a button would not work on the web.
            <Pressable
              testID={id('open')}
              accessibilityRole="button"
              accessibilityLabel={labels.open?.(item.name) ?? item.name}
              accessibilityHint={props.disabled ? props.disabledHint : undefined}
              accessibilityState={{ disabled: !!props.disabled }}
              // react-native-web drops accessibilityHint.
              ref={ariaRef({
                'aria-description': props.disabled ? props.disabledHint : undefined,
              })}
              disabled={props.disabled}
              onPress={props.onPress}
              onFocus={(event) => setPressFocused(keyboardFocus(event))}
              onBlur={() => setPressFocused(false)}
              style={(state) => [
                {
                  minHeight: 44,
                  justifyContent: 'center',
                  borderRadius: theme.shape.radius.control,
                  opacity: state.pressed ? 0.6 : 1,
                },
                keyboardFocusRing(theme, pressFocused),
              ]}
            >
              <Text variant="rowTitle" color={item.muted ? 'muted' : 'text'} numberOfLines={2}>
                {item.name}
              </Text>
              {item.subtitle ? (
                <Text variant="small" color="muted" style={{ marginTop: 1 }}>
                  {item.subtitle}
                </Text>
              ) : null}
            </Pressable>
          ) : (
            <Text variant="rowTitle" color={item.muted ? 'muted' : 'text'} numberOfLines={2}>
              {item.name}
            </Text>
          )
        }
        subtitle={props.onPress ? undefined : item.subtitle}
        leading={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View
              ref={mergeRefs(
                registerHandle,
                ariaRef({ 'aria-description': props.disabled ? props.disabledHint : undefined }),
              )}
              {...responder.panHandlers}
              testID={id('handle')}
              accessibilityRole="button"
              accessibilityLabel={labels.handle(item.name)}
              accessibilityHint={props.disabled ? props.disabledHint : undefined}
              accessibilityState={{ disabled: !!props.disabled }}
              // react-native-web ignores accessibilityState.
              aria-disabled={!!props.disabled}
              focusable={!props.disabled}
              onFocus={(event) => setFocused(keyboardFocus(event))}
              onBlur={() => setFocused(false)}
              {...({ onKeyDown } as object)}
              style={[
                {
                  width: 44,
                  height: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: theme.shape.radius.control,
                  opacity: props.disabled ? 0.4 : 1,
                },
                props.disabled ? null : WEB_HANDLE,
                keyboardFocusRing(theme, focused),
              ]}
            >
              <Icon name="grip-vertical" size={20} color="muted" />
            </View>
            <Text
              variant="smallStrong"
              color="muted"
              testID={id('pos')}
              style={{ minWidth: 20, textAlign: 'right' }}
            >
              {String(index + 1)}
            </Text>
          </View>
        }
        trailing={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* Phones: two arrows per row left the name 72 px at 360 (click-through 03.12.). */}
            {isPhone && props.trailingMoves ? null : isPhone ? (
              <Menu<'up' | 'down'>
                trigger="icon"
                icon="arrow-up-down"
                label={labels.move(item.name)}
                accessibilityLabel={labels.move(item.name)}
                options={[
                  {
                    value: 'up',
                    label: labels.up(item.name),
                    disabled: props.disabled || first,
                    hint: props.disabled ? props.disabledHint : undefined,
                  },
                  {
                    value: 'down',
                    label: labels.down(item.name),
                    disabled: props.disabled || last,
                    hint: props.disabled ? props.disabledHint : undefined,
                  },
                ]}
                onChange={(way) => props.onMove(index + (way === 'up' ? -1 : 1), 'button')}
                testID={id('move')}
              />
            ) : (
              <>
                <IconButton
                  icon="chevron-up"
                  label={labels.up(item.name)}
                  hint={props.disabled ? props.disabledHint : undefined}
                  disabled={props.disabled || first}
                  onPress={() => props.onMove(index - 1, 'button')}
                  testID={id('up')}
                />
                <IconButton
                  icon="chevron-down"
                  label={labels.down(item.name)}
                  hint={props.disabled ? props.disabledHint : undefined}
                  disabled={props.disabled || last}
                  onPress={() => props.onMove(index + 1, 'button')}
                  testID={id('down')}
                />
              </>
            )}
            {props.trailing}
          </View>
        }
      />
    </Animated.View>
  );
}
