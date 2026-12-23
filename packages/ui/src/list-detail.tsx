import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Platform, ScrollView, View, type HostInstance } from 'react-native';

import { useBackLayer } from './back-layer';
import { EmptyState } from './display';
import { isTextField } from './dom-input';
import type { IconName } from './icons';
import { focusQuietly, lastFocused, returnFocusWhenShown, type FocusMark } from './return-focus';
import { useBreakpoint } from './theme-context';

export interface ListDetailProps {
  /**
   * The list column. It scrolls on its own: an InfiniteList or a ScrollView that fills the column.
   */
  list: ReactNode;
  /** What is chosen in the list; undefined shows the placeholder. */
  detail?: ReactNode;
  /**
   * Which entry the detail shows, e.g. its id (spec 0107, REQ-005): another one starts at the top
   * of the column, the same one changing keeps its place.
   */
  detailKey?: string;
  /** Placeholder while nothing is chosen, e.g. "Wähl eine Aufgabe aus". */
  placeholder: { icon: IconName; title: string; text?: string };
  /** Widest list column in points; it takes 40 % of the width below that. Default 400. */
  listWidth?: number;
  /** Parts get `${testID}-list`, `-detail`, `-placeholder`. */
  testID?: string;
  /**
   * Spec 0203 (D12-01, D12-02): what the detail's ✕ does. With it the detail beside the list is a
   * layer while it shows: the browser's Back and Escape close it and the page stays, its address
   * kept by `replace` (one entry, however many entries were looked at). Opened, the focus goes to
   * its ✕ (`useListDetailClose`) or else its heading; closed, back to the button that opened it.
   * Without it the detail just stands there (a store is always shown).
   */
  onClose?: () => void;
  /**
   * Spec 0220, REQ-007 (C15-05): from `useListDetailGuard`; the page opens another row through
   * its `leave`, so a detail with something typed asks first.
   */
  guard?: ListDetailGuard;
}

/** Leaves the detail: asks first where it holds something typed, then runs `then`. */
export type LeaveDetail = (then: () => void) => void;

export interface ListDetailGuard {
  /** Runs `then` (open another row) once the detail beside the list let go. */
  leave: LeaveDetail;
  /** `ListDetail` hands over the detail's own way; the returned function takes it back. */
  attach: (leave: LeaveDetail) => () => void;
}

/**
 * Spec 0220, REQ-007 (C15-05): for a page whose list opens rows beside it. Another row goes
 * through `guard.leave`, which asks the shown detail (`useListDetailClose(…, leave)`) first.
 */
export function useListDetailGuard(): ListDetailGuard {
  const [guard] = useState<ListDetailGuard>(() => {
    let attached: LeaveDetail | undefined;
    return {
      leave: (then) => (attached ? attached(then) : then()),
      attach: (leave) => {
        attached = leave;
        return () => {
          if (attached === leave) attached = undefined;
        };
      },
    };
  });
  return guard;
}

interface CloseSlot {
  ref: RefObject<HostInstance | null>;
  /** Sets the ✕'s own way, when it asks first ("Änderungen verwerfen?"). */
  setPress: (press: (() => void) | undefined) => void;
  /** Sets how the detail is left for another row or closed; undefined: at once. */
  setLeave: (leave: LeaveDetail | undefined) => void;
}

/** The ✕ of the detail registers here: the focus goes to it, Back and Escape go its way. */
const CloseContext = createContext<CloseSlot | undefined>(undefined);

/**
 * The `ref` for the ✕ of a detail in `ListDetail` (undefined elsewhere). `press`: what the ✕ does
 * when that is more than the list's `onClose` (asking first where something was typed); Back and
 * Escape then do the same. `leave` (spec 0220, REQ-007): how the detail is left, asking first
 * where something was typed; another row of the list goes this way, and so do ✕ (through the
 * list's `onClose`), Back and Escape when there is no `press`.
 */
export function useListDetailClose(
  press?: () => void,
  leave?: LeaveDetail,
): RefObject<HostInstance | null> | undefined {
  const slot = useContext(CloseContext);
  useLayoutEffect(() => {
    if (!slot) return undefined;
    slot.setPress(press);
    slot.setLeave(leave);
    return () => {
      slot.setPress(undefined);
      slot.setLeave(undefined);
    };
  });
  return slot?.ref;
}

const isWeb = Platform.OS === 'web' && typeof document !== 'undefined';

/**
 * Spec 0203 (D12-02): an opened detail takes the focus at its ✕, else its heading; once closed,
 * the focus goes back to its opener, when it was lost with the detail.
 */
function useDetailFocus(
  openKey: string | undefined,
  detail: RefObject<HostInstance | null>,
  close: RefObject<HostInstance | null>,
): void {
  const opener = useRef<FocusMark | undefined>(undefined);
  useLayoutEffect(() => {
    if (!isWeb || openKey === undefined) return undefined;
    const node = detail.current as unknown;
    const from = lastFocused();
    if (from && !(node instanceof HTMLElement && node.contains(from.element)))
      opener.current = from;
    // A field being typed in keeps the focus (the search above the list).
    if (isTextField(document.activeElement)) return undefined;
    let frame = 0;
    let tries = 0;
    const move = () => {
      const target =
        (close.current as unknown) ??
        (node instanceof HTMLElement ? node.querySelector('[role="heading"]') : null);
      if (target instanceof HTMLElement) focusQuietly(target);
      else if ((tries += 1) < 10) frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [openKey, detail, close]);

  const closed = openKey === undefined;
  const restore = useEffectEvent(() => {
    const from = opener.current;
    opener.current = undefined;
    if (!from) return;
    // After the list was built anew without the detail (spec 0209, REQ-008: the shared search).
    returnFocusWhenShown(from);
  });
  useEffect(() => {
    if (closed) restore();
  }, [closed]);
  // Unmounted with the detail open (the page shows only the list again).
  useEffect(() => () => restore(), []);
}

/** Spec 0203 (D12-01): Escape closes the detail when nothing stands above it and no field types. */
function useEscapeCloses(
  active: boolean,
  isTop: () => boolean,
  root: RefObject<HostInstance | null>,
  onClose: () => void,
): void {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!active || !isWeb) return undefined;
    let pressed = false;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (!isTop() || isTextField(document.activeElement)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      // A page standing over this one (or a tab beside it) hides it.
      const node = root.current as unknown;
      if (node instanceof HTMLElement && node.checkVisibility?.() === false) return;
      event.preventDefault();
      pressed = true;
    };
    // Spec 0215, REQ-005 (Y14-02): closed as the key goes up. Asked on its way down, "Änderungen
    // verwerfen?" opened and was closed by the same key going up (a window closes on Escape's
    // keyup), and the typed name stayed without a word.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !pressed) return;
      pressed = false;
      close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [active, isTop, root]);
}

/**
 * The layout "Liste und Detail" (spec 0005, concept 2.11) for tablets and desktops: the list on the
 * left, what is chosen in it on the right; both columns scroll on their own, so the list keeps its
 * place while the detail changes. On phones and below `SPLIT_MIN_WIDTH` only the list shows: the detail opens there as a
 * window or a page of its own, which the caller decides. Use it in a Screen with `scroll={false}`
 * and `style={{ flex: 1 }}`.
 */
export function ListDetail(props: ListDetailProps) {
  const { split } = useBreakpoint();
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  const root = useRef<HostInstance | null>(null);
  const detail = useRef<HostInstance | null>(null);
  const closeRef = useRef<HostInstance | null>(null);
  const closePress = useRef<(() => void) | undefined>(undefined);
  const leaveDetail = useRef<LeaveDetail | undefined>(undefined);
  const [slot] = useState<CloseSlot>(() => ({
    ref: closeRef,
    setPress: (press) => {
      closePress.current = press;
    },
    setLeave: (leave) => {
      leaveDetail.current = leave;
    },
  }));
  // Another row of the list leaves through the detail's own way, whatever it is at that moment.
  const { guard } = props;
  useLayoutEffect(
    () => guard?.attach((then) => (leaveDetail.current ? leaveDetail.current(then) : then())),
    [guard],
  );
  const { onClose } = props;
  const layer = split && props.detail !== undefined && onClose !== undefined;
  const close = () => {
    if (closePress.current) closePress.current();
    else if (onClose && leaveDetail.current) leaveDetail.current(onClose);
    else onClose?.();
  };
  const isTop = useBackLayer(layer, close);
  useEscapeCloses(layer, isTop, root, close);
  useDetailFocus(layer ? (props.detailKey ?? '') : undefined, detail, closeRef);
  // Spec 0197, REQ-001: below the split width the detail opens as on phones.
  if (!split) return <View style={{ flex: 1 }}>{props.list}</View>;
  return (
    <View ref={root} testID={props.testID} style={{ flex: 1, flexDirection: 'row', gap: 32 }}>
      <View testID={id('list')} style={{ width: '40%', maxWidth: props.listWidth ?? 400 }}>
        {props.list}
      </View>
      <ScrollView
        // Another entry builds a new column, so it starts at the top (spec 0107, REQ-005).
        key={props.detailKey}
        testID={id('detail')}
        style={{ flex: 1, minWidth: 0 }}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 96 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {props.detail !== undefined ? (
          <View ref={detail}>
            <CloseContext.Provider value={slot}>{props.detail}</CloseContext.Provider>
          </View>
        ) : (
          <EmptyState
            icon={props.placeholder.icon}
            title={props.placeholder.title}
            text={props.placeholder.text}
            testID={id('placeholder')}
          />
        )}
      </ScrollView>
    </View>
  );
}
