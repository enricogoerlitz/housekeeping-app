import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';

import { announce } from './announce';
import {
  checkWindowActions,
  createCheckWindow,
  doneRows,
  openRows,
  shownChecked,
  type CheckWindowActions,
} from './check-window';

export interface UseCheckWindowOptions<T> {
  /** All rows of the list in display order, open and checked, as the cache has them. */
  items: readonly T[];
  getId: (item: T) => string;
  /** The saved check state of a row. */
  isChecked: (item: T) => boolean;
  /** Runs at once on every tap and `set`, e.g. to save a shopping item (spec 0006). */
  onToggle?: (item: T, checked: boolean) => void;
  /**
   * Runs when the window closes or the screen is left, with the rows checked in it; for screens
   * that save only then, e.g. chores (spec 0011).
   */
  onSettle?: (checkedIds: string[]) => void;
  /** Screen-reader text after a tap or `set`, e.g. "Milch abgehakt" or "Milch wieder offen". */
  announce?: (item: T, checked: boolean) => string;
  /**
   * A row taken back inside the checked group (e.g. "Gepackt (n)") stays there until the window
   * closes, then moves to the open list (spec 0012, AC-021). Without it, it moves back at once.
   */
  keepInDone?: boolean;
}

export interface CheckWindowState<T> extends CheckWindowActions<T> {
  /** Rows to show in the open list: open ones and those checked in the running window. */
  rows: T[];
  /** Rows to show in the checked group: all others, in the order of `items`. */
  doneRows: T[];
  /** The check state to show: a tap in the running window wins over the data. */
  isChecked: (item: T) => boolean;
}

/**
 * Checking with a "Sammel-Fenster" (spec 0005, REQ-005, D3): a tap checks and strikes through at
 * once, a second tap takes it back, and all checked rows leave together 2 s after the last tap.
 * Unmounting settles at once; a screen that stays mounted when it loses focus (tabs) calls
 * `settle` from `useFocusEffect`. `set` marks a row without flipping it, e.g. on every tap on the
 * stars of "Wie war's?" (spec 0011). `doneRows` is the checked group; with `keepInDone` a row taken
 * back there waits for the window too (spec 0012). Wrap each row in `RowTransition` for the motion.
 */
export function useCheckWindow<T>(options: UseCheckWindowOptions<T>): CheckWindowState<T> {
  const [checkWindow] = useState(() => createCheckWindow());
  const settled = useEffectEvent((ids: string[]) => options.onSettle?.(ids));
  useEffect(() => {
    const stop = checkWindow.onSettle((ids) => settled(ids));
    return () => {
      // Leaving the screen tidies up at once (AC-029).
      checkWindow.settle();
      stop();
    };
  }, [checkWindow]);
  const snapshot = useSyncExternalStore(
    checkWindow.subscribe,
    checkWindow.getSnapshot,
    checkWindow.getSnapshot,
  );

  const { getId } = options;
  const rowsOptions = { keepInDone: options.keepInDone };
  const rows = openRows(options.items, getId, options.isChecked, snapshot, rowsOptions);
  const done = doneRows(options.items, getId, options.isChecked, snapshot, rowsOptions);
  const isChecked = (item: T) => shownChecked(snapshot, getId(item), options.isChecked(item));
  const actions = checkWindowActions({
    window: checkWindow,
    rows,
    getId,
    isChecked,
    changed: (item, checked) => {
      options.onToggle?.(item, checked);
      const message = options.announce?.(item, checked);
      if (message) announce(message);
    },
  });
  return { rows, doneRows: done, isChecked, ...actions };
}

// Leaving rows fade (exit), the rows below close the gap (on-screen movement); 200 ms each.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
/** Also the folding body of `Disclosure`: fades stay with reduced motion, only movement goes. */
export const LEAVE = FadeOut.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
export const ARRIVE = FadeIn.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const CLOSE_GAP = LinearTransition.duration(200).easing(EASE_IN_OUT);
/** How long a new row stands before it glides along with changes (the page's build-up is over). */
const ROW_SETTLE_MS = 600;

/** False where rows go with their page instead of on their own (a swiped item, spec 0090 U-33). */
export const RowExitsContext = createContext(true);

/** The exit of the rows inside a `RowExitGate`, which turns it off when they go as a whole. */
export interface RowExitGateHandle {
  leave: typeof LEAVE;
  /** Rows taken away from now on leave without a fade: their list goes with its page. */
  shut: () => void;
  /** Rows taken away leave with a fade again. */
  open: () => void;
}

/** A gate of its own, e.g. for a swipe that changes a page's tab (see `RowExitGate`). */
export function createRowExitGate(): RowExitGateHandle {
  const leave = FadeOut.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
  return {
    leave,
    shut: () => leave.reduceMotion(ReduceMotion.Always),
    open: () => leave.reduceMotion(ReduceMotion.Never),
  };
}

const RowExitGateContext = createContext<typeof LEAVE | undefined>(undefined);

/**
 * Spec 0169, REQ-001 (WN-01, BL-01): on the web Reanimated lays a copy of a leaving row on its
 * nearest positioned ancestor and fades it there, also when the whole list goes with its page;
 * that ancestor often stays, and the rows' pale picture lay over the page coming. Rows inside
 * leave with a fade only on their own: the gate shuts as it is taken away, before its rows are
 * (React takes a parent's layout effects away before its children's).
 */
export function RowExitGate(props: { gate?: RowExitGateHandle; children?: ReactNode }) {
  const [own] = useState(createRowExitGate);
  const gate = props.gate ?? own;
  useLayoutEffect(() => {
    gate.open();
    return gate.shut;
  }, [gate]);
  return (
    <RowExitGateContext.Provider value={gate.leave}>{props.children}</RowExitGateContext.Provider>
  );
}

/**
 * A row that can leave its list, e.g. when the check window closes: it fades out and the rows
 * below move up. With reduced motion it only fades (AC-030). Give it the row's key.
 */
export function RowTransition(props: { children?: ReactNode }) {
  const reduced = useReducedMotion();
  const exits = useContext(RowExitsContext);
  const gated = useContext(RowExitGateContext);
  // Spec 0089, REQ-008: while a page builds up, rows change places several times; they glide only
  // once they stood for a moment, so only real changes (a row leaving) move them.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), ROW_SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Animated.View
      exiting={exits ? (gated ?? LEAVE) : undefined}
      layout={reduced || !settled ? undefined : CLOSE_GAP}
    >
      {props.children}
    </Animated.View>
  );
}
