import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  type HostInstance,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bottomInset } from './bottom-inset';

import { Button, IconButton, keyboardFocusRing } from './controls';
import type { IconName } from './icons';
import { Text } from './primitives';
import { sheetFrame, type SheetSize } from './sheet-size';
import { SHEET_OPEN_MS } from './sheet-timing';
import { PageScrollContext, PageScrollControlContext, useBottomInset } from './shell';
import { useTabBarRoom } from './tab-bar-room';
import { holdLayout, ToneContext, useBreakpoint, useTheme } from './theme-context';
import {
  fieldBox,
  keyboardLeaving,
  keyboardMotion,
  onKeyboardLayout,
  startsWithKeyboard,
  typedField,
  useKeyboard,
} from './keyboard';
import { motionAnimation, motionEnd } from './keyboard-motion';
import {
  keyboardSheetFrame,
  restingWhileTyping,
  sheetUnderQuestion,
  sheetWindowHeight,
} from './keyboard-state';
import {
  focusAfterChange,
  handOverKeyboard,
  holdHandOver,
  keyboardAskedRecently,
} from './keyboard-proxy';
import { isAppleTouchBrowser } from './field-autofill';
import { isTextField } from './dom-input';
import { finePointer } from './pointer';
import { devWarning } from './dev-warning';
import { requestsOpened } from './request-slot';
import { pageRestoring } from './page-exit';
import { underPage } from './under-page';
import { glideClamped } from './clamp-glide';
import { lockPageScroll } from './page-scroll-lock';
import { scrollableNode } from './scroll-top';
import type { Band } from './scroll-reveal';
import { ARRIVE_CURVE, cappedShare, cubicBezier, glide } from './glide';
import { dragAway, sheetDragOffset, sheetDragRelease, upwardShadow } from './sheet-drag';
import { useSheetDrag } from './sheet-drag-events';
import { fadeOutCopy, hurryLeavingCopies, type SheetFlight } from './sheet-exit';
import {
  FOCUS_SETTLE_MS,
  SheetFocusContext,
  SheetSubmitContext,
  focusQuietly,
} from './sheet-focus';
import { findAgain, focusMark, openerOfWindow, returnFocus, trackOpeners } from './return-focus';
import {
  keptFree,
  keptToastPlace,
  toastCovers,
  keyboardToastEdge,
  toastBottom,
  toastEdge,
  type Box,
} from './toast-place';
import { isUnfolding } from './unfold';
import { useTitleFit } from './use-title-fit';
import { avoidedBands } from './avoided-bands';
import { createToastStore, type ToastState } from './toast-state';
import { TopLayer } from './top-layer';
import { useBackLayer } from './back-layer';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /**
   * Spec 0215, REQ-008 (Y14-04): a question ("Einkauf beenden?"): it starts on its cancel answer,
   * as one that deletes does.
   */
  question?: boolean;
  children?: ReactNode;
  /** Fixed area between the title and the scrolling middle, e.g. view tabs or a search field. */
  header?: ReactNode;
  /** Fixed area below the scrolling content, e.g. the primary button. */
  footer?: ReactNode;
  /**
   * Fixed size (spec 0005, REQ-003): `s` confirm or pick one of a few, `m` forms, `l` search and
   * pick with tabs. The window keeps its size whatever it shows; only the middle scrolls.
   */
  size: SheetSize;
  /**
   * On phones a fixed share of the screen's height instead of the size's (0.75: the saved prompts,
   * spec 0101); the middle scrolls inside. Wider screens keep `size`.
   */
  phoneShare?: number;
  /**
   * The window's actions (spec 0032, REQ-003): on phones in the header ("Abbrechen" left, the
   * primary right; without `cancel`, "Abbrechen" closes like ✕), on wider screens at the bottom.
   * `cancel: null` for a window that keeps its changes on closing: no "Abbrechen" then.
   * Without `primary` a step where a tap on a row goes on: only "Zurück".
   * `footer` then holds only what comes besides them; on phones it ends the content.
   */
  actions?: SheetActions;
  /**
   * The step the window shows, 0 its first (spec 0090, REQ-008): a deeper step slides in from the
   * right, a step back from the left. Only windows with steps set it.
   */
  step?: number;
  /**
   * Spec 0220 (A15-04): a step deeper than the first whose "‹ Zurück" stands in the content: the
   * browser's Back (Android's back key) goes there instead of closing. A "‹ Zurück" in the head
   * (`actions.cancel` with `chevron-left`) is that way without it. ✕ and Escape still close.
   */
  stepBack?: () => void;
  /**
   * Spec 0104, REQ-003: the window stays open while another page stands above the one it belongs
   * to; meanwhile it is hidden at once and back at once, without sliding.
   */
  suspended?: boolean;
  /**
   * What the window shows, e.g. the article of "Artikel 1 von 3" (spec 0107, REQ-005): another one
   * starts at the top, the same one changing keeps its place.
   */
  contentKey?: string;
  testID?: string;
}

export interface SheetActions {
  primary?: SheetAction;
  cancel?: SheetAction | null;
}

export interface SheetAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Why it is greyed out (e.g. offline); screen readers hear it. */
  hint?: string;
  icon?: IconName;
  testID?: string;
  /**
   * The primary deletes ("Endgültig löschen"): never in the accent (DESIGN.md, "Akzent"), and the
   * window has "Abbrechen" instead of ✕ beside it (review 03.12., finding 41).
   */
  destructive?: boolean;
}

// Spec 0029, REQ-001: the scrim fades in place, only the sheet travels; 250 ms in. Out over 300 ms
// of frames on phones, 250 ms on wider screens, evenly (spec 0090, REQ-001, decision 1).
const OPEN_MS = SHEET_OPEN_MS;
const CLOSE_MS = 300;
const DIALOG_CLOSE_MS = 250;
/** A step sliding in, and the window's top edge gliding to a new height (spec 0090). */
const STEP_MS = 300;
const RESIZE_MS = 250;
/** A step comes in like a page pushed on iOS; a new place is reached a little more gently. */
const STEP_CURVE = cubicBezier(0.32, 0.72, 0, 1);
const RESIZE_CSS = 'cubic-bezier(0.2, 0.6, 0.35, 1)';
const RESIZE_CURVE = cubicBezier(0.2, 0.6, 0.35, 1);
/** How far a new step starts beside its place, as a share of the window's width. */
const STEP_SHIFT = 0.3;

// Spec 0114, REQ-008 (V-29): a window that takes the place of the one removed with it starts at
// that one's top edge and rises to its own place while its content fades in, instead of the two
// trading places in one frame ("Wie war's?" › the entry's window). `handOverWindow` arms it for the
// window removed next; the window mounting right after it takes over.
// Generous: a busy phone renders the swap well after the tap; only the next removal takes it.
const TAKE_OVER_ARMED_MS = 1000;
const TAKE_OVER_MS = 1000;
let takeOverArmed = 0;
let takenOver: { top: number; until: number } | undefined;

/** The window removed next is replaced by the one opened with it: that one grows from it. */
export function handOverWindow(): void {
  takeOverArmed = Date.now() + TAKE_OVER_ARMED_MS;
}

// Until when a window is still leaving: a toast shown meanwhile waits for it (spec 0090, AC-011).
let leavingUntil = 0;
function markLeaving(ms: number) {
  leavingUntil = Math.max(leavingUntil, Date.now() + ms);
}

// Whether a finger or the mouse is down on the page now, and what waits for it to lift.
let pressing = false;
let tracking = false;
const afterLift: (() => void)[] = [];
function trackPress() {
  if (typeof document === 'undefined' || tracking) return;
  tracking = true;
  const down = () => {
    pressing = true;
  };
  const up = () => {
    pressing = false;
    // After the click the lift makes.
    setTimeout(() => {
      for (const then of afterLift.splice(0)) then();
    }, 0);
  };
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
}

/** Runs `then` now, or once the finger or mouse pressed now has lifted. */
function afterPress(then: () => void) {
  trackPress();
  if (pressing) afterLift.push(then);
  else then();
}

/**
 * Runs `then` once the window closing now is out of sight (spec 0090, REQ-010): what changes the
 * page behind it waits, so it does not change under the leaving window. Call it right after the
 * window was told to close.
 */
export function afterSheetLeaves(then: () => void): void {
  // The window starts leaving as it renders closed, after the handler that closed it.
  setTimeout(() => {
    const wait = leavingUntil - Date.now();
    if (wait > 0) setTimeout(then, wait);
    else then();
  }, 0);
}
/**
 * How far a phone window's slide goes on at most per drawn frame (spec 0116, REQ-004): Safari draws
 * nothing for ~100 ms while iOS brings up a keyboard, and the slide goes on from where it was seen.
 */
const ENTRANCE_STEP_MS = 25;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/**
 * The phone window's slide in (spec 0116, REQ-005, V-45): the curve of an iOS sheet. The steeper
 * EASE_OUT had it 85 % of its way in on the first frame drawn.
 */
const ENTRANCE_CSS = 'cubic-bezier(0.32, 0.72, 0, 1)';
const ENTRANCE_CURVE = cubicBezier(0.32, 0.72, 0, 1);
/** LEAVE_CURVE (glide.ts) for the compositor. */
const LEAVE_CSS = 'cubic-bezier(0.4, 0, 0.2, 1)';
/**
 * A window still shown this long after the page was told counts as kept (AC-029): no page takes
 * that long to close it, and one that asks first opens its question long before.
 */
const KEPT_FALLBACK_MS = 1500;

// Windows coming up (spec 0090, N-07): a window leaving at the tap comes back when its page opens
// a question instead of closing it.
const openingListeners = new Set<() => void>();
function windowOpened() {
  for (const listener of [...openingListeners]) listener();
}
function onWindowOpened(listener: () => void): () => void {
  openingListeners.add(listener);
  return () => {
    openingListeners.delete(listener);
  };
}
// Spec 0033, decision 1: after a drag the window springs back with a little give, or leaves at the
// finger's speed.
const SNAP_BACK = { duration: 300, dampingRatio: 0.8 } as const;

/**
 * An iPhone or iPad used by touch, with no field holding the cursor: a focus now would give a
 * field the cursor without the keyboard.
 */
function touchWithoutKeyboard(): boolean {
  return (
    typeof document !== 'undefined' &&
    isAppleTouchBrowser(navigator) &&
    !finePointer() &&
    !isTextField(document.activeElement)
  );
}

/**
 * True when `node` lies in a window opened after the one of `panel` (react-native-web appends
 * every Modal to the body in opening order and marks it `aria-modal`; `role="dialog"` only stays
 * on the topmost): that window has the cursor now, not this one.
 */
function inLaterWindow(node: unknown, panel: unknown): boolean {
  if (typeof Element === 'undefined' || !(node instanceof Element)) return false;
  if (!(panel instanceof Element)) return false;
  const own = panel.parentElement?.closest('[aria-modal="true"]') ?? panel;
  if (own.contains(node) || !node.closest('[aria-modal="true"]')) return false;
  return (own.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

// Spec 0116, REQ-007: which windows are open, in opening order; a window under a later one is
// covered.
let openWindows: symbol[] = [];
const coverListeners = new Set<() => void>();
function setOpenWindows(next: symbol[]) {
  openWindows = next;
  for (const listener of [...coverListeners]) listener();
}
function useCovered(visible: boolean): { covered: boolean; id: symbol } {
  const [id] = useState(() => Symbol('window'));
  useLayoutEffect(() => {
    if (!visible) return undefined;
    setOpenWindows([...openWindows, id]);
    return () => setOpenWindows(openWindows.filter((open) => open !== id));
  }, [visible, id]);
  const covered = useSyncExternalStore(
    (listener) => {
      coverListeners.add(listener);
      return () => coverListeners.delete(listener);
    },
    () => openWindows.includes(id) && openWindows.at(-1) !== id,
    () => false,
  );
  return { covered, id };
}

// Spec 0167, REQ-003 (TF-17): per open window, the field that last had the cursor in it and
// whether the keyboard was up as a window opened on top of it.
const windowFields = new Map<symbol, { field: () => HTMLElement | null; typing: () => boolean }>();
// Spec 0184, AC-005 (C10-05; spec 0178, REQ-005): per window opened over a page, the page's field
// the keyboard was up for as it opened.
const pageFields = new Map<symbol, HTMLElement>();

/**
 * Call in the tap that closes a question to go on ("Weiter bearbeiten"): the window below gets
 * back the field it was typed in, with the keyboard, if the keyboard was up when the question came;
 * a question over a page gives the page's field back the same way.
 */
export function focusFieldBelow(): void {
  const below = openWindows.at(-2);
  const top = openWindows.at(-1);
  const entry = below === undefined ? undefined : windowFields.get(below);
  const onPage = below === undefined && top !== undefined ? pageFields.get(top) : undefined;
  if (!entry?.typing() && !onPage) return;
  const field = entry ? entry.field() : onPage;
  // Like a new field in the tap (spec 0055): the question's focus trap and its closing hand the
  // focus to its buttons meanwhile, which the held keyboard of the tap ignores.
  if (field?.isConnected)
    focusAfterChange(
      () => undefined,
      () => field,
    );
}

/**
 * A bottom sheet on phones and a centred dialog on wider screens. On phones the scrim fades while
 * only the sheet slides up; with reduced motion, and from tablet width on, both only fade. The
 * window stays mounted until it has faded out.
 */

export function Sheet(given: SheetProps) {
  const props = useShownWhileLeaving(given);
  const theme = useTheme();
  const { isPhone, width, height } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const c = theme.colors;
  // With the keyboard open a phone window sits on it and fills the visible area (spec 0032).
  const keyboardNow = useKeyboard();
  // Leaving at the tap with the keyboard open, the window keeps its place on the keyboard while
  // both go down; the flight takes it from there (spec 0090, U-06).
  const [frozen, setFrozen] = useState<typeof keyboardNow | null>(null);
  // Spec 0116, REQ-007 (R-22): under a window opened on top ("Entwurf verwerfen?") and while it
  // goes, a window keeps the keyboard it last had as the top one: the tap that opened the question
  // took the cursor, and the window slid down behind it as the keyboard went.
  const { covered, id: windowId } = useCovered(props.visible);
  const titleId = useId();
  const ownKeyboard = useRef(keyboardNow);
  if (props.visible && !covered) ownKeyboard.current = keyboardNow;
  const keyboard = frozen ?? ownKeyboard.current;
  const lastField = useRef<HTMLElement | null>(null);
  // Spec 0174, REQ-003 (F6-14): taken by the finger with the keyboard open, the drag takes the
  // cursor and the keyboard goes before the question comes; "Weiter bearbeiten" still gives the
  // field back.
  const draggedTyping = useRef(false);
  useEffect(() => {
    if (!props.visible || typeof document === 'undefined') return undefined;
    const remember = (event: FocusEvent) => {
      const box = panel.current as unknown;
      if (isTextField(event.target) && box instanceof Node && box.contains(event.target)) {
        lastField.current = event.target;
        draggedTyping.current = false;
      }
    };
    document.addEventListener('focusin', remember, true);
    const onPage = openWindows[0] === windowId ? typedField() : null;
    if (onPage && !onPage.closest('[aria-modal="true"]')) pageFields.set(windowId, onPage);
    windowFields.set(windowId, {
      field: () => lastField.current,
      typing: () =>
        draggedTyping.current ||
        (ownKeyboard.current.open && ownKeyboard.current.expected !== true),
    });
    return () => {
      document.removeEventListener('focusin', remember, true);
      windowFields.delete(windowId);
      pageFields.delete(windowId);
    };
  }, [props.visible, windowId]);
  // Spec 0167, REQ-005 (TF-03, TF-02): the keyboard going, a phone window renders at once and
  // sinks with it; the page behind hears of it 200 ms later (spec 0117, REQ-011). Waiting with the
  // page, the window stood 230 ms on the keyboard's place over an empty area, its content cut off.
  const [, followKeyboard] = useState(0);
  useLayoutEffect(() => {
    if (!props.visible || !isPhone) return undefined;
    return onKeyboardLayout(() => followKeyboard((count) => count + 1));
  }, [props.visible, isPhone]);
  // Spec 0167, REQ-006 (TF-04, R-22): a window opening while no field has the cursor any more
  // ("Abbrechen" took it) takes the keyboard as going; it does not first ride up onto it.
  // Spec 0173 (E6-11): it slides in by drawn frames then, see `byFrames`.
  const keyboardGoingAtOpen = useRef(false);
  // Spec 0182, REQ-005 (S9-13): with the keyboard staying up, WebKit draws nothing while it
  // builds the window (45-66 ms); a slide by the clock from the screen bottom ran its visible
  // part out unseen and stood there in one frame. By drawn frames too, see `byFrames`.
  const keyboardUpAtOpen = useRef(false);
  useLayoutEffect(() => {
    keyboardGoingAtOpen.current = false;
    keyboardUpAtOpen.current = false;
    if (!props.visible || !isPhone || typeof document === 'undefined') return;
    if (keyboardNow.leaving) keyboardGoingAtOpen.current = true;
    if (!keyboardNow.open || keyboardNow.expected) return;
    keyboardUpAtOpen.current = true;
    if (isTextField(document.activeElement)) return;
    keyboardGoingAtOpen.current = true;
    keyboardLeaving(true);
    followKeyboard((count) => count + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only as it opens
  }, [props.visible]);
  // Spec 0091, N-16: a window taller than the room above a keyboard only expected (a field tapped
  // in it) stays whole until the keyboard comes; riding up at once it had to shorten with the tap,
  // and the part below the field stood empty until the keyboard covered it. Spec 0184, REQ-001,
  // REQ-002 (F10-03, E10-01, F10-02, E10-03): not with the keyboard foreseen from the tap; the
  // window rides up with it on the compositor then. Waiting, it climbed only after the keyboard
  // had arrived, and under "Weiter bearbeiten" it first sagged to its resting place.
  const [restingHeight, setRestingHeight] = useState<number>();
  const keyboardRoom = keyboard.visibleHeight - (insets.top + TOP_GAP_TYPING);
  const tall = restingHeight !== undefined && restingHeight > keyboardRoom;
  const tallForExpected = keyboard.expected === true && keyboard.foreseen !== true && tall;
  const typing = isPhone && keyboard.open && !tallForExpected;
  // Opened in the tap that asks for the keyboard (spec 0116, REQ-004): read when it starts.
  const awaitsKeyboard = useRef(false);
  awaitsKeyboard.current = isPhone && keyboard.expected === true;
  // Spec 0177, AC-003 (E7-04): sized by the keyboard there is now. React Native Web takes what the
  // keyboard leaves as the window; a window under one whose field took the keyboard kept its own
  // state without it, shrank to that height and stood low behind it, out of sight as the keyboard
  // went, and rode up again once Safari reported it.
  const fixedFrame = sheetFrame(
    props.size,
    {
      width,
      height: sheetWindowHeight(
        height,
        keyboardNow.open || keyboardNow.leaving ? keyboardNow : keyboard,
      ),
    },
    props.phoneShare,
  );
  // Spec 0177, AC-004 (E7-07, F7-05): kept on its keyboard under a question while the keyboard
  // went, it shows its content down into the keyboard's room.
  // Measured at rest with its room above the home bar, which it has not on the keyboard.
  const restingContent =
    restingHeight === undefined ? undefined : restingHeight - bottomInset(insets.bottom, 12);
  // Spec 0212, REQ-004 (T14-03): riding up with a foreseen keyboard (spec 0184), a tall window
  // still shows its content down to its resting bottom until the keyboard has arrived; cut at the
  // keyboard's top with the tap, everything below the tapped field stood empty until the keyboard
  // covered it (the gap of spec 0091, N-16). Arrived, the cut lies under the keyboard.
  const riding = typing && keyboard.expected === true && keyboard.foreseen === true;
  const grown =
    riding || (typing && covered && !keyboardNow.open && !keyboard.expected)
      ? sheetUnderQuestion({ resting: restingContent, room: keyboardRoom, inset: keyboard.inset })
      : 0;
  const frame = typing
    ? keyboardSheetFrame(fixedFrame, keyboard.visibleHeight + grown, insets.top + TOP_GAP_TYPING)
    : fixedFrame;
  const slide = isPhone && !reduced;
  const headerActions = isPhone && props.actions !== undefined;

  // Opened by the tap's keyboard: the fields wait until the window stands (`holdHandOver`, I-04).
  // Before the children's effects, where react-native-web's modal focuses its first field.
  const [held, setHeld] = useState(false);
  if (props.visible && isPhone && !held) {
    setHeld(true);
    holdHandOver();
  }
  if (!props.visible && held) setHeld(false);
  const [mounted, setMounted] = useState(props.visible);
  // Mounted at once on opening; unmounted only once the fade-out has finished.
  if (props.visible && !mounted) setMounted(true);
  // Spec 0215, REQ-002 (D14-02): while it stands, a resize across the phone width keeps the page's
  // layout, so the page and the typed text in the window are not drawn anew.
  const widthNow = useRef(width);
  widthNow.current = width;
  useLayoutEffect(() => (mounted ? holdLayout(widthNow.current) : undefined), [mounted]);
  // Spec 0116, REQ-004 (R-09): opened in the tap that asks for the keyboard, the window slides in
  // at once and arrives with the keyboard. Waiting for it (spec 0044, AC-024) let the keyboard come
  // ~0.37 s first and the window after it; its slide goes by drawn frames instead (below).
  const progress = useSharedValue(0);
  // The sheet's own height once measured; until then the screen height keeps it out of sight.
  const travel = useSharedValue(height);
  // Dragged away, its own flight takes it out; the closing glide does not move it twice (U-07).
  const flight = useRef<(SheetFlight & { stop: () => void }) | null>(null);
  const closeMs = isPhone ? CLOSE_MS : DIALOG_CLOSE_MS;
  // U-27: on the web a phone window slides in by Web Animations, which run on the compositor:
  // iOS stalls the page while it brings up the keyboard, and a slide driven by JavaScript stood
  // still meanwhile, so the keyboard came first and the window after it. Caught by a finger or
  // closed while it slides, the window takes over from where it is seen.
  const entrance = useRef<Animation | null>(null);
  const endEntrance = () => {
    const running = entrance.current;
    entrance.current = null;
    if (!running) return;
    const node = panel.current as unknown;
    if (
      typeof HTMLElement !== 'undefined' &&
      node instanceof HTMLElement &&
      typeof DOMMatrixReadOnly !== 'undefined'
    ) {
      const seen = new DOMMatrixReadOnly(getComputedStyle(node).transform).m42;
      const height = travel.get();
      progress.set(height > 0 ? Math.min(1, Math.max(0, 1 - seen / height)) : 1);
      node.style.transform = `translateY(${seen}px)`;
    }
    running.cancel();
  };
  useEffect(() => {
    if (props.visible) {
      // Spec 0088, REQ-004: back on its page, the window stands at once, as it was left.
      if (pageRestoring()) {
        cancelAnimation(progress);
        progress.set(1);
        return undefined;
      }
      const takeOver = takenOver && Date.now() < takenOver.until ? takenOver : undefined;
      takenOver = undefined;
      // Opened again while it leaves on the compositor: it comes back from where it is seen.
      if (exit.current) {
        comeBack();
        return undefined;
      }
      // The window it replaces ("Neu" › "Rezept") does not stand beside it as a second sheet
      // (U-27); after the copy of that one is made (a microtask too).
      if (slide) queueMicrotask(hurryLeavingCopies);
      const node = panel.current as unknown;
      if (
        slide &&
        typeof HTMLElement !== 'undefined' &&
        node instanceof HTMLElement &&
        typeof node.animate === 'function'
      ) {
        cancelAnimation(progress);
        const height = node.offsetHeight || travel.get();
        // From below the screen's edge (U-27): a window standing on the keyboard has the keyboard's
        // height below it, and from its own height only it came in from the middle of the screen.
        // Opened again while leaving: from where it is.
        const screenBottom = document.documentElement.clientHeight || window.innerHeight;
        const below = Math.max(height, Math.round(screenBottom - placeOf(node)));
        const from = takeOver
          ? Math.max(0, Math.round(takeOver.top - placeOf(node)))
          : (1 - progress.get()) * below;
        travel.set(height);
        progress.set(1);
        const duration = takeOver ? STEP_MS : OPEN_MS;
        // Spec 0179, AC-011 (F8-01): with the keyboard's motion foreseen from the tap, it comes in
        // with the keyboard on the compositor, which goes on while WebKit draws nothing; by
        // frames it stood while the keyboard came, and then moved on.
        const engine = awaitsKeyboard.current && !takeOver ? keyboardMotion() : undefined;
        const now = performance.now();
        if (engine?.rising && motionEnd(engine) > now) {
          const ride = motionAnimation(from, 0, engine, now);
          const rideIn = node.animate(ride.keyframes, { ...ride.options, fill: 'none' });
          // Spec 0217, REQ-001 (T15-01): a keyboard reported before its prediction starts earlier.
          startsWithKeyboard(rideIn, engine.start - now);
          entrance.current = rideIn;
          rideIn.onfinish = () => {
            if (entrance.current === rideIn) entrance.current = null;
          };
          return endEntrance;
        }
        // Spec 0173, AC-012 (E6-11): Safari stands still as the keyboard goes too; a slide by the
        // clock opened by a list row with the keyboard up stood there in one frame.
        const byFrames =
          awaitsKeyboard.current || keyboardGoingAtOpen.current || keyboardUpAtOpen.current;
        // By frames the curve is drawn here (spec 0167, REQ-004): the animation only maps time
        // to place, evenly.
        const slideIn = node.animate(
          [{ transform: `translateY(${from}px)` }, { transform: 'translateY(0px)' }],
          { duration, easing: byFrames ? 'linear' : takeOver ? RESIZE_CSS : ENTRANCE_CSS },
        );
        if (takeOver) {
          // Its content fades in over the move; the skirt below stays the window's colour.
          for (const part of Array.from(node.children)) {
            if (part instanceof HTMLElement && part.getAttribute('aria-hidden') !== 'true')
              part.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: STEP_MS,
                easing: 'ease-out',
              });
          }
        }
        entrance.current = slideIn;
        slideIn.onfinish = () => {
          if (entrance.current === slideIn) entrance.current = null;
        };
        // Without a keyboard coming it runs on the compositor, smooth while the page builds the
        // window. With one coming it goes on by drawn frames, at most ENTRANCE_STEP_MS each (spec
        // 0116, REQ-004): while iOS brings up the keyboard Safari draws nothing for ~100 ms,
        // twice, and a slide by the clock had run out unseen by then (the window stood there at
        // once, the keyboard ~0.37 s before it, R-09).
        if (!byFrames) return endEntrance;
        slideIn.pause();
        const curve = takeOver ? RESIZE_CURVE : ENTRANCE_CURVE;
        let shown = 0;
        let drawn = 0;
        let last: number | undefined;
        let play = requestAnimationFrame(function step(now) {
          shown = Math.min(
            duration,
            shown + (last === undefined ? 0 : Math.min(now - last, ENTRANCE_STEP_MS)),
          );
          last = now;
          // After Safari stood still for the keyboard, never more than MAX_FRAME_MOVE a frame
          // (TF-01: 474 → 208 pt in one frame with the steep start of the curve).
          drawn = cappedShare(drawn, curve(shown / duration), from);
          slideIn.currentTime = drawn * duration;
          if (drawn < 1) play = requestAnimationFrame(step);
          else slideIn.finish();
        });
        return () => {
          cancelAnimationFrame(play);
          endEntrance();
        };
      }
      progress.set(
        withTiming(1, { duration: OPEN_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }),
      );
      return undefined;
    }
    if (flight.current) return undefined;
    // Closed by its page, it leaves on the compositor as after ✕ (REQ-002); never shown (it waited
    // for the keyboard), it simply goes.
    const leaving = exit.current ?? (progress.get() > 0 ? startExit() : null);
    if (leaving) {
      const gone = () => {
        // Spec 0116, REQ-001 (V-01): gone, it no longer counts as leaving: opened again and closed
        // by its page, it waited for this finished flight for good and covered the page. Opened
        // again, it slides in from below the screen, not from where it stood (AC-002).
        if (exit.current === leaving) exit.current = null;
        progress.set(0);
        setMounted(false);
        setFrozen(null);
      };
      // A page slower to close it than its flight (a long re-render): it is out already.
      if (leaving.playState === 'finished') gone();
      else leaving.onfinish = gone;
      return undefined;
    }
    cancelAnimation(progress);
    const from = progress.get();
    if (from > 0) markLeaving(closeMs);
    // Opened again while leaving (AC-004): the cleanup stops this glide, which then does not
    // unmount. Never shown (it waited for the keyboard), it goes on the next frame.
    return glide({
      duration: from > 0 ? closeMs : 0,
      onFrame: (share) => progress.set(from * (1 - share)),
      onDone: () => setMounted(false),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- endEntrance only reaches refs
  }, [props.visible, progress, closeMs, slide, travel]);

  useEffect(() => {
    if (props.visible) windowOpened();
  }, [props.visible]);

  // Spec 0033, REQ-001: on phones the window follows a finger dragging it down.
  const drag = useSharedValue(0);
  // Spec 0090, REQ-007: where the window's top edge still glides from after its place changed.
  const resize = useSharedValue(0);
  useEffect(() => {
    if (props.visible) drag.set(0);
  }, [props.visible, drag]);
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const sheetStyle = useAnimatedStyle(() => {
    if (!isPhone) return { opacity: progress.get() };
    const entering = slide ? (1 - progress.get()) * travel.get() : 0;
    return {
      // Before it starts it is out of sight: it waits under the place of the keyboard still to
      // come, where the page would show it (AC-024).
      opacity: slide ? (progress.get() > 0 ? 1 : 0) : progress.get(),
      transform: [{ translateY: entering + drag.get() + resize.get() }],
    };
  });
  // Spec 0090, AC-028: closed by a tap (✕, "Abbrechen", beside it), the window starts moving on
  // the compositor at once; the page hears of it one drawn frame later. Its close re-renders the
  // page (an address change), which held the window still for about 100 ms on the iPhone. A page
  // that keeps the window (a question first) gets it back where it stood.
  const exit = useRef<Animation | null>(null);
  // When the flight started, by the clock (N-07): an animation's own time stands still while the
  // page re-renders in one long task, and a copy resumed from it jumped back by that long.
  const exitStarted = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const comeBack = () => {
    const running = exit.current;
    exit.current = null;
    const node = panel.current as unknown;
    if (!running || typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
    const seen =
      typeof DOMMatrixReadOnly === 'undefined'
        ? 0
        : new DOMMatrixReadOnly(getComputedStyle(node).transform).m42;
    const height = travel.get();
    running.cancel();
    setFrozen(null);
    node.style.transform = `translateY(${seen}px)`;
    progress.set(height > 0 ? Math.min(1, Math.max(0, 1 - seen / height)) : 1);
    progress.set(
      withTiming(1, { duration: OPEN_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }),
    );
  };
  // Spec 0116, REQ-002 (R-19, R-21): on a phone the window leaves on the compositor whoever closes
  // it, ✕ or its page (a household chosen, an entry saved). Gliding by frames, it stood still half
  // way while the page re-rendered in one long task, and jumped on after it.
  const startExit = (): Animation | null => {
    const node = panel.current as unknown;
    if (
      !slide ||
      typeof HTMLElement === 'undefined' ||
      !(node instanceof HTMLElement) ||
      typeof node.animate !== 'function' ||
      typeof requestAnimationFrame === 'undefined'
    )
      return null;
    endEntrance();
    if (typing) {
      // The keyboard goes with the window from the tap on; the window rides down from its place on
      // it instead of first dropping to the bottom (U-06).
      setFrozen(keyboard);
      const active = document.activeElement;
      if (active instanceof HTMLElement && node.contains(active)) active.blur();
    }
    const box = node.getBoundingClientRect();
    const seen =
      typeof DOMMatrixReadOnly === 'undefined'
        ? 0
        : new DOMMatrixReadOnly(getComputedStyle(node).transform).m42;
    const screenBottom = document.documentElement.clientHeight || window.innerHeight;
    // Down past the bottom of the screen from where it is seen.
    const away = seen + Math.max(node.offsetHeight, Math.round(screenBottom - box.top));
    const leaving = node.animate(
      [{ transform: `translateY(${seen}px)` }, { transform: `translateY(${away}px)` }],
      { duration: CLOSE_MS, easing: LEAVE_CSS, fill: 'forwards' },
    );
    exit.current = leaving;
    exitStarted.current = performance.now();
    markLeaving(CLOSE_MS);
    return leaving;
  };
  const leaveNow = (then: () => void) => {
    const wasTyping = typing;
    const leaving = exit.current ? null : startExit();
    if (!leaving) {
      then();
      return;
    }
    // Spec 0167, REQ-006 (TF-04): with the keyboard open the page hears it within the tap (Safari
    // draws nothing while the keyboard goes anyway); a page that asks first then ("Änderungen
    // verwerfen?") keeps the window where it stands, before a frame showed it dipping.
    const asked = wasTyping ? requestsOpened() : undefined;
    if (asked !== undefined) {
      then();
      if (requestsOpened() !== asked) {
        comeBack();
        return;
      }
    }
    requestAnimationFrame(() =>
      setTimeout(() => {
        // Kept only when the page says so by opening a question (N-07); a page slow to close it
        // (an address change under load) must not bring it back half way.
        const kept = () => {
          stopWatching();
          if (alive.current && live.current.visible && exit.current === leaving) comeBack();
        };
        const stopOpening = onWindowOpened(kept);
        const fallback = setTimeout(kept, KEPT_FALLBACK_MS);
        const stopWatching = () => {
          stopOpening();
          clearTimeout(fallback);
        };
        leaving.addEventListener?.('finish', () => {
          if (!alive.current || !live.current.visible) stopWatching();
        });
        if (asked === undefined) then();
      }, 0),
    );
  };
  const closeNow = () => leaveNow(props.onClose);
  // Spec 0190, REQ-001/002: the browser's Back closes the window the way Escape does; in a step
  // it goes one step back as its "‹ Zurück" does (spec 0220, A15-04).
  const headBack =
    props.actions?.cancel?.icon === 'chevron-left' ? props.actions.cancel.onPress : undefined;
  useBackLayer(props.visible, props.stepBack ?? headBack ?? closeNow);
  // While fading out the window takes no taps, and a tap on the scrim closes nothing twice.
  const close = props.visible ? closeNow : undefined;
  // Dragged away it does what "Abbrechen" does (AC-004).
  const dismiss = props.actions?.cancel?.onPress ?? props.onClose;
  const live = useRef({ visible: props.visible, dismiss });
  useLayoutEffect(() => {
    live.current = { visible: props.visible, dismiss };
  });
  const panel = useRef<HostInstance>(null);
  const content = useRef<ScrollViewInstance>(null);
  // Spec 0212, REQ-006 (T14-06): opened with the tap's keyboard, a window never stood at rest, and
  // under "Änderungen verwerfen?" it stayed cut at the keyboard's old edge. As the question comes,
  // its height at rest is taken from what its content hides now.
  useLayoutEffect(() => {
    if (!covered || !typing || keyboard.expected || restingHeight !== undefined) return;
    const box = panel.current as unknown;
    const area = scrollableNode(content.current);
    if (!(box instanceof HTMLElement) || !(area instanceof HTMLElement)) return;
    setRestingHeight(
      restingWhileTyping({
        height: box.offsetHeight,
        hidden: area.scrollHeight - area.clientHeight,
        bottom: bottomInset(insets.bottom, 12),
        cap: fixedFrame.height ?? fixedFrame.maxHeight,
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only as the question comes
  }, [covered]);
  // Spec 0107, REQ-005: the next entry in the same window starts at the top.
  const shownKey = useRef(props.contentKey);
  useLayoutEffect(() => {
    if (shownKey.current === props.contentKey) return;
    shownKey.current = props.contentKey;
    content.current?.scrollTo({ y: 0, animated: false });
  }, [props.contentKey]);
  // Spec 0091, N-17: where the content was scrolled while the keyboard was open; growing as it goes,
  // the window cuts that place and the content glides there instead of jumping.
  const typedScroll = useRef<number | undefined>(undefined);
  useEffect(() => {
    const node = scrollableNode(content.current);
    if (!typing || !(node instanceof HTMLElement)) return undefined;
    const keep = () => {
      typedScroll.current = node.scrollTop;
    };
    keep();
    node.addEventListener('scroll', keep, { passive: true });
    return () => node.removeEventListener('scroll', keep);
  }, [typing]);
  useLayoutEffect(() => {
    const before = typedScroll.current;
    const node = scrollableNode(content.current);
    if (typing || before === undefined || !(node instanceof HTMLElement)) return;
    typedScroll.current = undefined;
    glideClamped(node, before, reduced);
  }, [typing, reduced]);
  const snapBack = (velocity = 0) =>
    drag.set(
      withSpring(0, { ...SNAP_BACK, velocity: velocity * 1000, reduceMotion: ReduceMotion.System }),
    );
  // Spec 0114, AC-005 (V-06): hidden under a page, the window's layer leaves the document; shown
  // again it is a new element, and the finger is bound to that one.
  useSheetDrag(
    isPhone && props.visible && !props.suspended,
    { panel, content },
    {
      onStart: () => {
        // Spec 0116, REQ-006 (R-24): taken with the keyboard open, the keyboard goes at once while
        // the window keeps its place on it under the finger. Kept up, the keyboard stood until the
        // finger lifted, the window slid under it and showed again below it as it went.
        if (typing && !frozen) {
          draggedTyping.current = true;
          setFrozen(keyboard);
          const node = panel.current as unknown;
          const active = document.activeElement;
          if (node instanceof Node && active instanceof HTMLElement && node.contains(active))
            active.blur();
        }
        endEntrance();
        cancelAnimation(drag);
        flight.current?.stop();
        flight.current = null;
      },
      onMove: (dy) => drag.set(sheetDragOffset(dy)),
      onRelease: (dy, velocity, sheetHeight) => {
        const offset = sheetDragOffset(dy);
        if (sheetDragRelease({ offset, height: sheetHeight, velocity }) === 'stay') {
          // Without the keyboard now it glides down to its place (followPlace).
          draggedTyping.current = false;
          setFrozen(null);
          snapBack(velocity);
          return;
        }
        if (slide) {
          // On the keyboard's place (frozen as the drag began) it flies past the screen's edge.
          const onKeyboard = typing ? keyboard.inset : 0;
          // Spec 0090, REQ-003: it flies on at the finger's speed and leaves by this flight alone.
          const to = Math.max(offset, sheetHeight + onKeyboard);
          const away = dragAway({ remaining: to - offset, velocity });
          const easing = cubicBezier(away.x1, away.y1, 0.6, 1);
          markLeaving(away.duration);
          const current: SheetFlight & { stop: () => void } = {
            duration: away.duration,
            easing,
            t: 0,
            stop: () => undefined,
          };
          let stopAsking: () => void = () => undefined;
          current.stop = glide({
            duration: away.duration,
            easing: (t) => t,
            onFrame: (t) => {
              current.t = t;
              drag.set(offset + (to - offset) * easing(t));
            },
            onDone: () => {
              stopAsking();
              if (flight.current !== current) return;
              flight.current = null;
              // The page may keep the window open (a question first, AC-004): it comes back.
              setFrozen(null);
              if (live.current.visible) snapBack();
              else setMounted(false);
            },
          });
          flight.current = current;
          // Spec 0167, REQ-010 (TF-13): a page that asks first ("Änderungen verwerfen?") stops the
          // flight at once; the window springs back from where it is instead of first flying out.
          stopAsking = onWindowOpened(() => {
            stopAsking();
            if (flight.current !== current || !live.current.visible) return;
            current.stop();
            flight.current = null;
            setFrozen(null);
            snapBack();
          });
        }
        live.current.dismiss();
      },
    },
  );

  // Spec 0090, REQ-007, U-30: a window whose place changes (its content grew, the keyboard came or
  // went) keeps its top edge where it was seen and glides it to the new place, in frames the page
  // cannot skip, instead of jumping there with the layout; under the finger and with reduced
  // motion it simply stands there. Spec 0167, REQ-007 (TF-05): also onto the keyboard, which a CSS
  // glide did by the clock and, after Safari stood still for the keyboard, in one jump; no frame
  // moves it more than MAX_FRAME_MOVE.
  const lastTop = useRef<number | null>(null);
  const stopResize = useRef<(() => void) | null>(null);
  const ride = useRef<Animation | null>(null);
  const seenShift = (node: HTMLElement) =>
    typeof DOMMatrixReadOnly === 'undefined'
      ? resize.get()
      : new DOMMatrixReadOnly(getComputedStyle(node).transform).m42;
  const placeOf = (node: HTMLElement) =>
    (node.offsetParent?.getBoundingClientRect().top ?? 0) + node.offsetTop;
  const followPlace = () => {
    const node = panel.current as unknown;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement) || !slide) return;
    const top = placeOf(node);
    const before = lastTop.current;
    lastTop.current = top;
    // Something folding open grows the window frame by frame itself (Unfold): nothing to glide.
    if (before === null || progress.get() === 0 || drag.get() !== 0 || isUnfolding()) return;
    const moved = before - top;
    if (Math.abs(moved) < 1) return;
    const entering = (1 - progress.get()) * travel.get();
    // Riding with the keyboard on the compositor, it is where that ride has it now.
    const riding = ride.current ? seenShift(node) - entering : resize.get();
    const from = riding + moved;
    stopResize.current?.();
    resize.set(from);
    // Before this frame is painted: the animated style follows only with the next one.
    node.style.transform = `translateY(${entering + from}px)`;
    let stopped = false;
    let stop: (() => void) | undefined;
    stopResize.current = () => {
      stopped = true;
      stop?.();
    };
    // A keyboard rising is foreseen only from the tap; one first heard of in its report keeps
    // the glide by frames (spec 0179, D-02).
    const foreseen = keyboard.expected === true;
    // Nothing moves under a pressed finger or mouse: a click on "Anlegen" that took the cursor
    // from a field (the keyboard goes) lands where it was aimed.
    afterPress(() => {
      if (stopped) return;
      // Spec 0179, AC-009/AC-010 (F8-02, F8-03): the keyboard coming or going moves it with the
      // keyboard on the compositor, held until the keyboard starts. By frames it stood while
      // WebKit drew nothing, the keyboard over it or an empty area below it, and then caught up.
      const engine = keyboardMotion();
      const now = performance.now();
      // Coming in, its entrance already moves with the keyboard and ends at the new place; a ride
      // made on top of it would take over and show the whole window at once.
      if (
        engine &&
        !entrance.current &&
        (foreseen || !engine.rising) &&
        motionEnd(engine) > now &&
        typeof node.animate === 'function'
      ) {
        const motion = motionAnimation(entering + from, entering, engine, now);
        resize.set(0);
        node.style.transform = `translateY(${entering}px)`;
        const animation = node.animate(motion.keyframes, { ...motion.options, fill: 'none' });
        if (engine.rising) startsWithKeyboard(animation, engine.start - now);
        ride.current = animation;
        const done = () => {
          if (ride.current === animation) ride.current = null;
        };
        animation.onfinish = done;
        stop = () => {
          done();
          // It stays where it was seen; the next place glides on from there.
          animation.cancel();
        };
        return;
      }
      stop = glide({
        duration: RESIZE_MS,
        easing: RESIZE_CURVE,
        distance: Math.abs(from),
        onFrame: (share) => resize.set(from * (1 - share)),
      });
    });
  };
  useLayoutEffect(followPlace);
  useEffect(
    () => () => {
      stopResize.current?.();
    },
    [],
  );

  // Spec 0090, REQ-008: a new step slides in from the side it lies on, as a page does.
  const step = props.step ?? 0;
  const [stepMove, setStepMove] = useState({ step, direction: 0 });
  if (step !== stepMove.step) setStepMove({ step, direction: step > stepMove.step ? 1 : -1 });
  const stepShift = useSharedValue(0);
  const stepFade = useSharedValue(1);
  const stepBox = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (stepMove.direction === 0) return undefined;
    // Spec 0167, TF-09: a step starts at its top. Where the field of the step before stood with the
    // keyboard open belongs to that step: the new one must not glide from there as the keyboard
    // goes (N-17), it stood shifted and pale until it jumped into place.
    typedScroll.current = undefined;
    content.current?.scrollTo({ y: 0, animated: false });
    const shift = slide ? stepMove.direction * Math.round(width * STEP_SHIFT) : 0;
    stepShift.set(shift);
    stepFade.set(0);
    const node = stepBox.current as unknown;
    if (typeof HTMLElement !== 'undefined' && node instanceof HTMLElement) {
      node.style.opacity = '0';
      node.style.transform = `translateX(${shift}px)`;
    }
    return glide({
      duration: STEP_MS,
      easing: STEP_CURVE,
      onFrame: (share) => {
        stepShift.set(shift * (1 - share));
        stepFade.set(share);
      },
    });
  }, [stepMove, slide, width, stepShift, stepFade]);
  const stepStyle = useAnimatedStyle(() => ({
    opacity: stepFade.get(),
    transform: [{ translateX: stepShift.get() }],
  }));

  // Spec 0033, REQ-004: the page behind stays where it is while the window is there.
  useEffect(() => {
    if (!mounted || !isPhone) return;
    const release = lockPageScroll();
    // Focus returning to the page as the window goes (in the same commit) would scroll it; the
    // release comes after it and puts the page back.
    return () => {
      queueMicrotask(release);
    };
  }, [mounted, isPhone]);

  // Review 03.12., findings 2/3: the control that opened the window gets the focus back once the
  // window has gone (closed, or removed with its page state).
  trackOpeners();
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (props.visible) opener.current = openerOfWindow();
  }, [props.visible]);
  const wasMounted = useRef(mounted);
  useEffect(() => {
    const gone = wasMounted.current && !mounted;
    wasMounted.current = mounted;
    if (!gone) return undefined;
    const back = setTimeout(() => returnFocus(opener.current), 0);
    return () => clearTimeout(back);
  }, [mounted]);

  // Spec 0044, REQ-003: closed with the cursor in one of its fields, the keyboard goes along with
  // the window instead of after it has gone.
  const wasVisible = useRef(props.visible);
  useEffect(() => {
    const closing = wasVisible.current && !props.visible;
    wasVisible.current = props.visible;
    if (!closing || typeof document === 'undefined') return;
    const box = panel.current as unknown;
    const active = document.activeElement;
    if (box instanceof Node && active instanceof HTMLElement && box.contains(active)) active.blur();
    // Dragged away, the field may lose the cursor without a blur event: the keyboard goes along
    // all the same (B-03).
    keyboardLeaving();
  }, [props.visible]);

  // Spec 0036, REQ-014: Enter in a one-line field presses the primary button, unless greyed out.
  const primary = props.actions?.primary;
  const submit = props.visible && primary && !primary.disabled ? primary.onPress : undefined;

  // Spec 0033, REQ-006: the field that asks for it gets the cursor once the window is in.
  const focusTarget = useRef<unknown>(null);
  // Spec 0167, REQ-001 (F-02, F-04): a field asking once the window stands (a second step,
  // "Menge") gets the cursor too; before, the window read the request only as it opened.
  const standing = useRef(false);
  const shownTitle = useRef(props.title);
  shownTitle.current = props.title;
  const claimFocus = useCallback((input: unknown) => {
    if (standing.current) {
      focusLate(input);
      return () => undefined;
    }
    focusTarget.current ??= input;
    return () => {
      if (focusTarget.current === input) focusTarget.current = null;
    };
  }, []);
  // Spec 0167, REQ-016 (SP-07): a window without a field to type in takes the focus itself as it
  // opens. Opened from a menu, the menu gives the focus back to its button once it has faded out;
  // react-native-web's focus trap then takes it into the window again, to its last control when
  // its first one had it already, and scrolled the window to its end. Holding the focus on the
  // window, the trap goes to its first control (the scrim) instead.
  useEffect(() => {
    if (!props.visible || !mounted || focusTarget.current) return;
    const node = panel.current as unknown;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
    const active = document.activeElement;
    const asks =
      props.actions?.primary?.destructive || props.question ? props.actions?.cancel : undefined;
    const safe = asks ? safeAnswer(node, asks.label) : undefined;
    // A field with the cursor (the tap's keyboard, the page's field) keeps it: the window's own
    // field or the field's leaving decide. Spec 0203, REQ-007 (Y12-07): a question asked then
    // ("Änderungen verwerfen?" by Escape) still starts on its safe answer once the focus comes in.
    // The window's own frame (taken by the focus trap as it opened) is no place to keep.
    const fieldKeeps =
      isTextField(active) || (active instanceof Node && active !== node && node.contains(active));
    if (fieldKeeps && !safe) return;
    if (!fieldKeeps) (safe ?? node).focus({ preventScroll: true });
    if (!safe) return undefined;
    // Over another window, its focus trap takes the focus back and this window's trap then hands
    // it to the panel: the safe answer takes it from there (spec 0194, AC-007). Spec 0203, REQ-007
    // (Y12-07): until the first key or tap, since a menu gives the focus back to its button only
    // once it has faded out, and the trap hands it to the panel a second time.
    const keep = (event: FocusEvent) => {
      if (event.target !== node) return;
      // Once the trap is done: focused within its run, the trap took the panel for refusing the
      // focus and went on to the window's last control.
      queueMicrotask(() => {
        if (safe.isConnected && document.activeElement === node)
          safe.focus({ preventScroll: true });
      });
    };
    const stop = () => {
      document.removeEventListener('focusin', keep, true);
      document.removeEventListener('keydown', stop, true);
      document.removeEventListener('pointerdown', stop, true);
    };
    document.addEventListener('focusin', keep, true);
    document.addEventListener('keydown', stop, true);
    document.addEventListener('pointerdown', stop, true);
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as it opens, with the actions then
  }, [props.visible, mounted]);
  // Spec 0215, REQ-008 (Y14-04): Tab past the last control goes round to the first, Shift+Tab
  // before the first to the last. react-native-web's focus trap tries every element in order and
  // took the window's own frame (focusable by script, REQ-016) as the first.
  useEffect(() => {
    if (!props.visible || !mounted) return undefined;
    const node = panel.current as unknown;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return undefined;
    let tab: { back: boolean } | undefined;
    // Only while the Tab key is down: the trap moves the focus as its default action.
    const onKey = (event: KeyboardEvent) => {
      tab = event.key === 'Tab' ? { back: event.shiftKey } : undefined;
    };
    const onKeyUp = () => {
      tab = undefined;
    };
    const round = () => {
      if (!tab) return;
      const { back } = tab;
      tab = undefined;
      // Once the trap is done with this focus.
      queueMicrotask(() => {
        if (document.activeElement !== node) return;
        const controls = tabbable(node);
        (back ? controls.at(-1) : controls[0])?.focus({ preventScroll: true });
      });
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('keyup', onKeyUp, true);
    node.addEventListener('focus', round);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('keyup', onKeyUp, true);
      node.removeEventListener('focus', round);
    };
  }, [props.visible, mounted]);
  function focusLate(input: unknown) {
    if (typeof document === 'undefined') {
      focusQuietly(input);
      return;
    }
    if (inLaterWindow(document.activeElement, panel.current)) return;
    // Outside a tap iOS gives a field the cursor but no keyboard, and the next tap pushes the
    // page up (spec 0117, decision 7): only from field to field, or within the tap.
    if (touchWithoutKeyboard()) {
      devWarning(
        `Sheet "${shownTitle.current}": a field with autoFocus appeared in the open window ` +
          'without the keyboard. Give it the cursor in the tap with ' +
          'focusAfterChange(change, field), or drop autoFocus.',
      );
      return;
    }
    focusQuietly(input);
  }
  useEffect(() => {
    if (!props.visible) {
      standing.current = false;
      return;
    }
    let settle: ReturnType<typeof setTimeout> | undefined;
    let reclaim: ((event: FocusEvent) => void) | undefined;
    // A field of its own (a search field with autoFocus) took the focus as the window mounted.
    const active = typeof document === 'undefined' ? null : document.activeElement;
    const box = panel.current as unknown;
    const mountedFocus =
      active instanceof HTMLElement &&
      /^(INPUT|TEXTAREA)$/.test(active.tagName) &&
      box instanceof Node &&
      box.contains(active)
        ? active
        : null;
    const opened = setTimeout(() => {
      standing.current = true;
      // Opened by a tap that opened the keyboard (iPhone, spec 0033 decision 10): the hidden field
      // kept it (and the focus) while the window slid in; the field takes it now that the window
      // stands, as iOS decides then which neighbours ˄ ˅ reach (only visible ones; I-04).
      // A window opened on top in the meantime (the magnifier tapped at once) keeps the cursor.
      if (inLaterWindow(document.activeElement, panel.current)) return;
      const handed = handOverKeyboard(focusTarget.current ?? mountedFocus);
      const input = focusTarget.current ?? mountedFocus ?? (handed ? document.activeElement : null);
      if (!input) return;
      // Spec 0167, REQ-002 (F-03, F-04): opened by a tap that did not call `openKeyboardNow`, the
      // field would have the cursor without the keyboard on an iPhone: the window opens calm.
      const asking = focusTarget.current !== null;
      if (!handed && asking && !keyboardAskedRecently() && !finePointer()) {
        devWarning(
          `Sheet "${shownTitle.current}": a field asks for the cursor, but the tap that opened ` +
            'the window did not call openKeyboardNow() first; on an iPhone it opens without ' +
            'the keyboard. Call it in the tap, or give the field autoFocus={finePointer}.',
        );
      }
      if (!handed && touchWithoutKeyboard()) return;
      if (!handed) focusQuietly(input);
      if (typeof document === 'undefined') return;
      // A menu closing behind the window hands the focus back to its button for a moment.
      reclaim = (event) => {
        const box = panel.current as unknown;
        // The window itself is where react-native-web's focus trap lands now that the scrim
        // takes no focus (spec 0194, REQ-003): that is not the field, so it is taken back too.
        if (
          box instanceof Node &&
          event.target instanceof Node &&
          event.target !== box &&
          box.contains(event.target)
        )
          return;
        if (inLaterWindow(event.target, box)) {
          if (reclaim) document.removeEventListener('focusin', reclaim, true);
          reclaim = undefined;
          return;
        }
        // Only once whoever moves the focus is done: react-native-web's focus trap answers the
        // menu's button by trying the elements of this window one after the other, and taken back
        // in between it went on to the next one, the ✕, and left the focus there.
        queueMicrotask(() => {
          if (reclaim && !inLaterWindow(document.activeElement, box)) focusQuietly(input);
        });
      };
      document.addEventListener('focusin', reclaim, true);
      settle = setTimeout(() => {
        if (reclaim) document.removeEventListener('focusin', reclaim, true);
        reclaim = undefined;
      }, FOCUS_SETTLE_MS);
    }, OPEN_MS);
    return () => {
      clearTimeout(opened);
      clearTimeout(settle);
      if (reclaim) document.removeEventListener('focusin', reclaim, true);
      reclaim = undefined;
    };
  }, [props.visible]);

  // Removed by its page while open: a copy fades out in its place (spec 0029, REQ-001).
  const layer = useRef<HostInstance>(null);
  const open = useRef({ shown: false, slide });
  useLayoutEffect(() => {
    open.current = { shown: props.visible && mounted, slide };
  });
  useLayoutEffect(
    () => () => {
      if (!open.current.shown) return;
      // Its field lets go of the cursor first: WebKit drops the focus of a removed field without
      // a blur event, and the keyboard stayed until it had gone (B-03).
      const box = layer.current as unknown;
      const active = typeof document === 'undefined' ? null : document.activeElement;
      if (box instanceof Node && active instanceof HTMLElement && box.contains(active)) {
        active.blur();
      }
      const flying = flight.current;
      flying?.stop();
      const panelNode = panel.current as unknown;
      if (
        Date.now() < takeOverArmed &&
        open.current.slide &&
        !flying &&
        typeof HTMLElement !== 'undefined' &&
        panelNode instanceof HTMLElement
      ) {
        // The window opened with it takes its place (REQ-008): no copy leaves.
        takeOverArmed = 0;
        takenOver = {
          top: panelNode.getBoundingClientRect().top,
          until: Date.now() + TAKE_OVER_MS,
        };
        exit.current?.cancel();
        exit.current = null;
        return;
      }
      const ms = open.current.slide ? CLOSE_MS : DIALOG_CLOSE_MS;
      markLeaving(flying ? flying.duration * (1 - flying.t) : ms);
      const leaving = exit.current;
      exit.current = null;
      fadeOutCopy(layer.current, {
        slide: open.current.slide,
        ms,
        flight: flying
          ? { duration: flying.duration, easing: flying.easing, t: flying.t }
          : undefined,
        exit: leaving ?? undefined,
        exitElapsed: leaving ? performance.now() - exitStarted.current : undefined,
      });
      leaving?.cancel();
      // Removed with its page state (the address closed it): the focus back all the same.
      const from = opener.current;
      setTimeout(() => returnFocus(from), 0);
    },
    [],
  );

  // Spec 0114, REQ-005 (V-07): a page opened over the window's page slides in over the window too.
  // Hidden at the tap, the window was gone a frame before the page came; it stays on its page,
  // moving with it, and is seen only left of the page coming, until that covers it.
  // REQ-006 (V-08): back, it stands under the page leaving in the same way.
  const anchor = useRef<HostInstance>(null);
  const [shownSuspended, setShownSuspended] = useState(props.suspended === true);
  const [goingUnder, setGoingUnder] = useState(false);
  const [comingBack, setComingBack] = useState(false);
  if ((props.suspended === true) !== shownSuspended) {
    setShownSuspended(props.suspended === true);
    const shown = mounted && props.visible && slide;
    setGoingUnder(props.suspended === true && shown);
    setComingBack(props.suspended !== true && shown);
  }
  useLayoutEffect(() => {
    if (!goingUnder && !comingBack) return undefined;
    return followPageAbove(anchor.current, layer.current, goingUnder, () => {
      setGoingUnder(false);
      setComingBack(false);
    });
  }, [goingUnder, comingBack]);

  const modal = (
    <Modal
      visible={mounted && (!props.suspended || goingUnder)}
      transparent
      animationType="none"
      onRequestClose={() => close?.()}
      statusBarTranslucent
      // Spec 0194, REQ-003 (Y11-03): react-native-web passes it on to its `role="dialog"`. Spec
      // 0205, REQ-006 (Y12-06): under a later window it loses that role but keeps `aria-modal`;
      // hidden from screen readers until it is the top one again.
      {...({ 'aria-labelledby': titleId, 'aria-hidden': covered || undefined } as object)}
    >
      <ToneContext.Provider value={undefined}>
        <PageScrollContext.Provider value={undefined}>
          <SheetFocusContext.Provider value={claimFocus}>
            <SheetSubmitContext.Provider value={submit}>
              <View
                ref={layer}
                testID={props.testID ? `${props.testID}-layer` : undefined}
                style={[
                  {
                    flex: 1,
                    justifyContent: isPhone ? 'flex-end' : 'center',
                    alignItems: isPhone ? 'stretch' : 'center',
                    // Clear of the status bar, the notch and, in landscape, the rounded corners (REQ-008).
                    paddingTop: insets.top,
                    paddingLeft: insets.left,
                    paddingRight: insets.right,
                    // The layer keeps the full height on iOS; the window stands on the keyboard.
                    paddingBottom: typing ? keyboard.inset - grown : 0,
                  },
                ]}
              >
                <Animated.View
                  {...SCRIM_PART}
                  style={[
                    { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
                    scrimStyle,
                  ]}
                >
                  <View
                    // Spec 0194, REQ-003 (Y11-03, D11-10): a tap or click closes, but the scrim is
                    // no control: no role, no tab stop (✕ and Escape close for the keyboard), so
                    // react-native-web's focus trap starts at the window, not on an invisible ring.
                    {...scrimPress(close)}
                    testID={props.testID ? `${props.testID}-scrim` : undefined}
                    // Spec 0033, REQ-002: on phones the page behind stays as it is.
                    style={[
                      {
                        flex: 1,
                        backgroundColor: isPhone ? 'transparent' : c.scrim,
                        outlineWidth: 0,
                      },
                      NO_PAN,
                    ]}
                  />
                </Animated.View>
                <Animated.View
                  // Where the window will stand on a coming keyboard (spec 0073, AC-032).
                  {...({
                    dataSet: { sheetPart: 'panel', keyboardTopGap: insets.top + TOP_GAP_TYPING },
                  } as object)}
                  ref={panel}
                  testID={props.testID}
                  // Focusable by script only, without a ring (REQ-016).
                  {...({ tabIndex: -1 } as object)}
                  accessibilityViewIsModal
                  pointerEvents={props.visible ? 'auto' : 'none'}
                  onLayout={(event) => {
                    travel.set(event.nativeEvent.layout.height);
                    if (!typing) setRestingHeight(event.nativeEvent.layout.height);
                    followPlace();
                  }}
                  style={[
                    {
                      backgroundColor: c.bg,
                      outlineWidth: 0,
                      // Spec 0175, AC-008 (S6-06): WebKit draws its ring for `auto` at any width;
                      // `none` is a web value React Native's types do not list.
                      ...({ outlineStyle: 'none' } as object),
                      borderTopLeftRadius: theme.shape.radius.sheet,
                      borderTopRightRadius: theme.shape.radius.sheet,
                      borderBottomLeftRadius: isPhone ? 0 : theme.shape.radius.sheet,
                      borderBottomRightRadius: isPhone ? 0 : theme.shape.radius.sheet,
                      maxHeight: frame.maxHeight,
                      height: frame.height,
                      width: frame.width,
                      maxWidth: '100%',
                      // Above the home bar with its gap (spec 0029, AC-007); on the keyboard none.
                      paddingBottom: typing ? 0 : isPhone ? bottomInset(insets.bottom, 12) : 0,
                    },
                    // Without the scrim the window stands out by its edge and shadow (decision 2).
                    isPhone
                      ? {
                          borderTopWidth: 1,
                          borderTopColor: c.border,
                          boxShadow: upwardShadow(c.shadowRaised),
                        }
                      : null,
                    sheetStyle,
                  ]}
                >
                  {isPhone ? (
                    // Below the window its colour goes on, out of sight: while the keyboard and
                    // the window move apart for a moment (Safari's keyboard leaves a little ahead),
                    // the gap shows the window, not the page behind (iPhone click-through 27.11.).
                    // Spec 0173, REQ-001: on the keyboard it is the window's own room above
                    // Safari's address bar; a tap there is a tap on the window, not on the scrim
                    // that closes it.
                    <View
                      testID={props.testID ? `${props.testID}-skirt` : undefined}
                      aria-hidden
                      pointerEvents={typing ? 'auto' : 'none'}
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        height: SKIRT,
                        backgroundColor: c.bg,
                      }}
                    />
                  ) : null}
                  <View {...SHEET_HEAD} style={isPhone ? NO_PAN : null}>
                    {isPhone ? (
                      <View
                        testID={props.testID ? `${props.testID}-grabber` : undefined}
                        aria-hidden
                        style={{ alignItems: 'center', paddingTop: 6 }}
                      >
                        <View
                          style={{
                            width: 36,
                            height: 5,
                            borderRadius: 3,
                            backgroundColor: c.border,
                          }}
                        />
                      </View>
                    ) : null}
                    {headerActions && props.actions ? (
                      <SheetActionsHeader
                        title={props.title}
                        titleId={titleId}
                        actions={props.actions}
                        onClose={closeNow}
                        testID={props.testID}
                      />
                    ) : (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingLeft: 20,
                          paddingRight: 10,
                          paddingTop: 14,
                          paddingBottom: 6,
                        }}
                      >
                        <Text
                          variant="heading"
                          heading
                          nativeID={titleId}
                          style={{ flex: 1 }}
                          testID={props.testID ? `${props.testID}-title` : undefined}
                        >
                          {props.title}
                        </Text>
                        {props.actions?.primary?.destructive && props.actions.cancel ? null : (
                          <IconButton
                            icon="x"
                            label="Schließen"
                            onPress={closeNow}
                            testID={props.testID ? `${props.testID}-close` : undefined}
                          />
                        )}
                      </View>
                    )}
                  </View>
                  {props.header ? (
                    <View style={{ paddingHorizontal: 20 }}>{props.header}</View>
                  ) : null}
                  <ScrollView
                    ref={content}
                    testID={props.testID ? `${props.testID}-content` : undefined}
                    keyboardShouldPersistTaps="handled"
                    // Scrolled to the end, a drag does not move the page behind (AC-027).
                    style={[frame.height ? { flex: 1 } : null, OVERSCROLL_CONTAIN]}
                    contentContainerStyle={{
                      paddingHorizontal: 20,
                      paddingBottom: 20,
                      paddingTop: 6,
                      // A window of fixed height: content that grows (TabSwipeContent) reaches its
                      // bottom (Nachklick 27.11., iN-07).
                      ...(frame.height ? { flexGrow: 1 } : null),
                    }}
                  >
                    {/* A drag inside the sheet must not switch the page below. */}
                    <PageScrollControlContext.Provider value={undefined}>
                      {props.step === undefined ? (
                        props.children
                      ) : (
                        <Animated.View
                          ref={stepBox}
                          testID={props.testID ? `${props.testID}-step` : undefined}
                          style={[frame.height ? { flexGrow: 1 } : null, stepStyle]}
                        >
                          {props.children}
                        </Animated.View>
                      )}
                    </PageScrollControlContext.Provider>
                    {headerActions && props.footer ? (
                      <View style={{ marginTop: 20 }}>{props.footer}</View>
                    ) : null}
                  </ScrollView>
                  {!headerActions && (props.footer || props.actions) ? (
                    <View
                      testID={props.testID ? `${props.testID}-footer` : undefined}
                      style={{
                        paddingHorizontal: 20,
                        paddingTop: 10,
                        paddingBottom: isPhone ? 4 : 18,
                        borderTopWidth: 1,
                        borderTopColor: c.border,
                        gap: 10,
                      }}
                    >
                      {props.footer}
                      {props.actions ? (
                        <SheetActionsFooter actions={props.actions} onClose={props.onClose} />
                      ) : null}
                    </View>
                  ) : null}
                </Animated.View>
              </View>
            </SheetSubmitContext.Provider>
          </SheetFocusContext.Provider>
        </PageScrollContext.Provider>
      </ToneContext.Provider>
    </Modal>
  );
  if (Platform.OS !== 'web') return modal;
  return (
    <>
      {/* Moves with the page the window belongs to: fixed inside a moving page, it stands at
          that page's left edge (REQ-005). */}
      <View
        ref={anchor}
        aria-hidden
        pointerEvents="none"
        style={ANCHOR}
        {...({ dataSet: { sheetAnchor: '' } } as object)}
      />
      {modal}
    </>
  );
}

/**
 * Spec 0167, REQ-011 (TF-15): leaving, a window shows what it showed last. A page that empties its
 * form as it closes the window ("Anlegen", "Verwerfen") showed the empty field in the leaving
 * window for a frame or two.
 */
function useShownWhileLeaving(props: SheetProps): SheetProps {
  // The props of the last render while shown, kept without rendering again for them.
  const [memory] = useState(() => new Map<'shown', SheetProps>());
  if (props.visible) {
    memory.set('shown', props);
    return props;
  }
  const last = memory.get('shown') ?? props;
  const { title, children, header, footer, actions, step, contentKey } = last;
  return { ...props, title, children, header, footer, actions, step, contentKey };
}

const ANCHOR = { position: 'fixed', left: 0, top: 0, width: 0, height: 0 } as unknown as ViewStyle;
/** The longest a window waits for the page above to move before it goes or stands as it is. */
const UNDER_WAIT_MS = 1500;

/**
 * Moves the window's `layer` with the page of `anchor` frame by frame and clips it at the edge of
 * the page above (spec 0114, REQ-005, REQ-006); `going`: that page slides in and covers it, else
 * it slides out and leaves it standing. Calls `done` at the end; the returned function stops it.
 */
function followPageAbove(
  anchor: unknown,
  layer: unknown,
  going: boolean,
  done: () => void,
): () => void {
  if (
    typeof HTMLElement === 'undefined' ||
    !(anchor instanceof HTMLElement) ||
    !(layer instanceof HTMLElement) ||
    typeof requestAnimationFrame === 'undefined'
  ) {
    done();
    return () => undefined;
  }
  const width = document.documentElement.clientWidth || window.innerWidth;
  const started = performance.now();
  let moved = false;
  let still = 0;
  let frame = 0;
  let hidden = false;
  const clear = () => {
    layer.style.transform = '';
    layer.style.clipPath = '';
    layer.style.pointerEvents = '';
  };
  const place = () => {
    const shift = anchor.getBoundingClientRect().left;
    const seen = underPage(shift, width);
    layer.style.pointerEvents = 'none';
    layer.style.transform = shift < 0 ? `translateX(${shift}px)` : '';
    layer.style.clipPath =
      shift < 0 ? `inset(0px ${Math.max(0, width - seen.visible)}px 0px 0px)` : '';
    return { shift, covered: seen.covered };
  };
  // Every time a page moves, in the same frame: the movers write their transforms in their own
  // animation frame callbacks, before or after a callback of ours; read once a frame, the window
  // showed a strip right of the page coming, a frame behind it.
  const watch =
    typeof MutationObserver === 'undefined'
      ? undefined
      : new MutationObserver((records) => {
          if (records.some((record) => !layer.contains(record.target))) place();
        });
  watch?.observe(document.body, { attributes: true, attributeFilter: ['style'], subtree: true });
  const stop = () => {
    watch?.disconnect();
    cancelAnimationFrame(frame);
  };
  const ended = (): boolean => {
    const { shift, covered } = place();
    if (shift < -0.5) moved = true;
    still = shift < -0.5 ? 0 : still + 1;
    const late = performance.now() - started > UNDER_WAIT_MS;
    // Coming: until the page above covers it. Going back: until its page stands again.
    if (going) return covered || late;
    return (moved && still >= 2) || (!moved && still >= 3) || late;
  };
  const finish = () => {
    stop();
    // Covered, it stays clipped away until it is gone; shown again only when it stands.
    if (going) hidden = true;
    else clear();
    done();
  };
  const tick = () => {
    if (ended()) finish();
    else frame = requestAnimationFrame(tick);
  };
  if (ended()) {
    finish();
    return () => undefined;
  }
  frame = requestAnimationFrame(tick);
  return () => {
    stop();
    if (!hidden) clear();
  };
}

/** How far a phone window's colour goes on below it: more than any keyboard. */
const SKIRT = 600;

/** Room above a phone window while the keyboard is open (spec 0032, AC-004). */
const TOP_GAP_TYPING = 12;

const HEADER_PADDING = 12;
const HEADER_GAP = 8;

/**
 * A phone window's header with its actions: "Abbrechen" · title · primary (spec 0032). When the
 * actions leave the title too little room ("Am Do 26.11. Vormittag einplanen"), the title goes
 * on its own line below them instead of shrinking to "Einplan…" (review 0003).
 */
function SheetActionsHeader(props: {
  title: string;
  /** The title's id, which names the window (spec 0194, REQ-003). */
  titleId: string;
  actions: SheetActions;
  onClose: () => void;
  testID?: string;
}) {
  const id = (suffix: string) => (props.testID ? `${props.testID}-${suffix}` : undefined);
  const {
    ownLine: titleBelow,
    balance,
    onRow,
    titleRef,
    onTitle,
    onAction,
  } = useTitleFit({
    padding: 2 * HEADER_PADDING,
    gap: HEADER_GAP,
    actions: 2,
    // The title sits in the middle of the head, off centre where only that leaves it whole
    // (spec 0183, F9-14), else on its own line; once below, it stays below while the window is
    // open (spec 0167, TF-14 and BL-16: a chip that makes "Einplanen" longer or a changing count
    // must not move the head back and forth).
    centred: true,
    keepBelow: props.title,
  });
  const [cancelWidth, setCancelWidth] = useState(0);
  const cancel =
    props.actions.cancel === null
      ? null
      : (props.actions.cancel ?? {
          label: 'Abbrechen',
          onPress: props.onClose,
          testID: id('close'),
        });
  const title = (
    // Keyed by the text: a new title is measured anew, even where its box keeps its size.
    // In the row, the narrower side is padded towards the wider one, so the title is centred on
    // the head, not between buttons of different widths (spec 0167, TF-14), as far as it stays
    // whole (spec 0183, REQ-007).
    <View
      key={`title-${props.title}`}
      style={
        titleBelow
          ? { flex: 1, minWidth: 0 }
          : { flex: 1, minWidth: 0, paddingLeft: balance.left, paddingRight: balance.right }
      }
      onLayout={onTitle}
    >
      <Text
        ref={titleRef}
        variant="rowTitle"
        heading
        level={2}
        nativeID={props.titleId}
        numberOfLines={1}
        style={{ textAlign: 'center' }}
        testID={id('title')}
      >
        {props.title}
      </Text>
    </View>
  );
  return (
    <View testID={id('header')} style={{ paddingTop: 6 }}>
      <View
        onLayout={onRow}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: HEADER_GAP,
          minHeight: 52,
          paddingHorizontal: HEADER_PADDING,
        }}
      >
        <View
          onLayout={(event) => {
            onAction(0)(event);
            setCancelWidth(event.nativeEvent.layout.width);
          }}
        >
          {cancel ? (
            // "‹ Zurück" of a step keeps its arrow (spec 0090, REQ-008).
            <HeaderAction
              action={cancel}
              withIcon
              muted={props.actions.primary?.destructive === true}
            />
          ) : (
            // Without "Abbrechen" the title is centred by the balance of `useTitleFit` (spec 0183,
            // REQ-007), as far as it stays whole: the empty side is no second button that would
            // push "Artikel bearbeiten" below a long "Erneut versuchen" (spec 0209, REQ-002).
            <View testID={id('balance')} style={{ width: 8 }} />
          )}
        </View>
        {titleBelow ? <View key="spacer" style={{ flex: 1 }} /> : title}
        <View onLayout={onAction(1)}>
          {props.actions.primary ? (
            <HeaderAction action={props.actions.primary} />
          ) : (
            <View style={{ width: cancelWidth }} />
          )}
        </View>
      </View>
      {titleBelow ? (
        <View style={{ flexDirection: 'row', paddingHorizontal: 20, paddingBottom: 4 }}>
          {title}
        </View>
      ) : null}
    </View>
  );
}

function HeaderAction(props: { action: SheetAction; withIcon?: boolean; muted?: boolean }) {
  const { action } = props;
  // A Button aligns itself to the start; the wrapper centres it on the title's line.
  return (
    <View>
      <Button
        label={action.label}
        icon={props.withIcon ? action.icon : undefined}
        variant="link"
        // Spec 0171, REQ-007 (TS-13): deleting in ink, never red; its "Abbrechen" grey.
        quiet={action.destructive}
        muted={props.muted}
        size="sm"
        disabled={action.disabled}
        hint={action.hint}
        onPress={action.onPress}
        testID={action.testID}
      />
    </View>
  );
}

/**
 * The actions at the bottom of a window on wider screens, as before (spec 0032, AC-009). Without
 * its own `cancel` a window that confirms has "Abbrechen" beside the main action, closing like ✕,
 * as in the phone's head (DESIGN.md, "Fensterkopf"; review 03.12., finding 42).
 */
function SheetActionsFooter(props: { actions: SheetActions; onClose: () => void }) {
  const { primary } = props.actions;
  const cancel =
    props.actions.cancel === undefined && primary
      ? { label: 'Abbrechen', onPress: props.onClose }
      : props.actions.cancel;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {cancel ? (
        <View style={{ flex: 1 }}>
          <Button
            label={cancel.label}
            // Spec 0171, REQ-007: beside "Löschen" the way back is the quiet one.
            variant={primary?.destructive ? 'ghost' : 'secondary'}
            muted={primary?.destructive}
            full
            disabled={cancel.disabled}
            hint={cancel.hint}
            onPress={cancel.onPress}
            testID={cancel.testID}
          />
        </View>
      ) : null}
      {primary ? (
        <View style={{ flex: 1 }}>
          <Button
            label={primary.label}
            icon={primary.icon}
            variant={primary.destructive ? 'secondary' : 'primary'}
            full
            disabled={primary.disabled}
            hint={primary.hint}
            onPress={primary.onPress}
            testID={primary.testID}
          />
        </View>
      ) : null}
    </View>
  );
}

// The parts the copy of a dropped window animates (sheet-exit.web.ts).
const SCRIM_PART = { dataSet: { sheetPart: 'scrim' } } as object;

/**
 * The scrim's press without a control (spec 0194, REQ-003): a click on the web, the responder on
 * native, where a View takes a touch once it asks for it.
 */
function scrimPress(close: (() => void) | undefined): object {
  if (Platform.OS === 'web') return { onClick: () => close?.() };
  return { onStartShouldSetResponder: () => true, onResponderRelease: () => close?.() };
}

/**
 * Spec 0194, REQ-003 (Y11-03): a window that asks before it deletes starts on its safe answer, so
 * Enter or a screen reader never lands on „Löschen“ first.
 */
function safeAnswer(panel: HTMLElement, label: string): HTMLElement | undefined {
  const buttons = panel.querySelectorAll<HTMLElement>('button, [role="button"]');
  return [...buttons].find(
    (button) => button.getAttribute('aria-label') === label || button.textContent?.trim() === label,
  );
}

// The window's head, where a drag takes the whole window (sheet-drag-events.web.ts).
const SHEET_HEAD = { dataSet: { sheetHead: 'true' } } as object;
/** On the web: a swipe here moves nothing of the browser's own (spec 0033, AC-013). */
const NO_PAN = (Platform.OS === 'web' ? { touchAction: 'none' } : null) as ViewStyle | null;

/** On the web: a scrolling panel keeps its scroll to itself (spec 0019, REQ-009). */
const OVERSCROLL_CONTAIN = { overscrollBehavior: 'contain' } as object;

// ---------- Toast with "Rückgängig" ----------

const store = createToastStore();

// Where the buttons the toast must not cover (avoided-bands.ts, spec 0033, REQ-009) stood as it
// appeared: a store, so React (and its compiler) sees the change.
interface Obstacles {
  avoid: Band[];
  /** Everything to press on screen (decision 12): the toast goes to the top rather than on it. */
  pressable: Box[];
  /** The text field with the cursor, kept free while the keyboard is open. */
  focused?: Band;
}
let obstacles: Obstacles = { avoid: [], pressable: [] };
const obstacleListeners = new Set<() => void>();
function setObstacles(next: Obstacles) {
  if (JSON.stringify(next) === JSON.stringify(obstacles)) return;
  obstacles = next;
  for (const listener of obstacleListeners) listener();
}
function subscribeObstacles(listener: () => void): () => void {
  obstacleListeners.add(listener);
  return () => obstacleListeners.delete(listener);
}
const obstaclesSnapshot = () => obstacles;

// Spec 0205, REQ-004 (Y12-04): the focus as the toast was asked for, still on the row the press
// removes (its "⊘ nicht da"), before the screen moves it on.
let focusAtShow: HTMLElement | null = null;

/** Shows one short message at the bottom of the screen; a new toast replaces the previous one. */
export const toast = {
  show: (options: Parameters<typeof store.show>[0]) => {
    // Where the page's buttons stand as it appears; it keeps its place while shown (AC-025).
    setObstacles(measureObstacles());
    const active = typeof document === 'undefined' ? null : document.activeElement;
    focusAtShow = active instanceof HTMLElement && active !== document.body ? active : null;
    store.show(options);
  },
  /** Ends the toast without its action; its `onExpire` runs. */
  hide: store.hide,
};

// A page without the tab bar (store mode, cooking mode) names the height of its own bottom bar,
// so the toast stands above it (spec 0019, AC-024).
let clearance: number | undefined;
const clearanceListeners = new Set<() => void>();
function setClearance(next: number | undefined) {
  clearance = next;
  for (const listener of clearanceListeners) listener();
}
function subscribeClearance(listener: () => void): () => void {
  clearanceListeners.add(listener);
  return () => clearanceListeners.delete(listener);
}
const clearanceSnapshot = () => clearance;

/**
 * Keeps the toast above this page's own bottom bar of `height` points (above the home bar) while
 * the page is shown; undefined gives the default (above the tab bar on phones).
 */
export function useToastClearance(height: number | undefined): void {
  useEffect(() => {
    if (height === undefined) return;
    setClearance(height);
    return () => setClearance(undefined);
  }, [height]);
}

const PRESSABLE =
  'button, a[href], input, textarea, select, [role="button"], [role="link"], [role="tab"], ' +
  '[role="switch"], [role="checkbox"], [role="radio"], [role="slider"]';

/**
 * What can be pressed on screen now, outside the toast and outside inert pages (web only); with a
 * window open only what is in the top one, without its scrim (spec 0178, REQ-006): the page behind
 * and the scrim are no control the toast hides.
 */
function pressableBoxes(): Box[] {
  if (typeof document === 'undefined' || typeof window === 'undefined') return [];
  const boxes: Box[] = [];
  const top = [...document.querySelectorAll('[aria-modal="true"]')].at(-1);
  const clips = new Map<Element, Box | null>();
  for (const node of document.querySelectorAll(PRESSABLE)) {
    if (node.closest('[inert], [data-testid="toast"], [data-sheet-part="scrim"]')) continue;
    if (top && !top.contains(node)) continue;
    const box = shownPart(node, clips);
    if (!box || box.bottom <= 0 || box.top >= window.innerHeight) continue;
    boxes.push(box);
  }
  return boxes;
}

/**
 * The part of `node` on screen: cut to every scrolling or clipping box around it (spec 0178,
 * REQ-006), so a control scrolled out of a window's top does not hold the toast at the bottom.
 */
function shownPart(node: Element, clips: Map<Element, Box | null>): Box | undefined {
  const rect = node.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return undefined;
  const box: Box = { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
  for (let around = node.parentElement; around; around = around.parentElement) {
    let clip = clips.get(around);
    if (clip === undefined) {
      const style = getComputedStyle(around);
      const cuts = style.overflowX !== 'visible' || style.overflowY !== 'visible';
      const edge = cuts ? around.getBoundingClientRect() : undefined;
      clip = edge
        ? { top: edge.top, bottom: edge.bottom, left: edge.left, right: edge.right }
        : null;
      clips.set(around, clip);
    }
    if (!clip) continue;
    box.top = Math.max(box.top, clip.top);
    box.bottom = Math.min(box.bottom, clip.bottom);
    box.left = Math.max(box.left, clip.left);
    box.right = Math.min(box.right, clip.right);
    if (box.top >= box.bottom || box.left >= box.right) return undefined;
  }
  return box;
}

/** The text field with the cursor (web only). */
function focusedField(): Band | undefined {
  if (typeof document === 'undefined') return undefined;
  const field = document.activeElement;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement))
    return undefined;
  const rect = fieldBox(field);
  return rect.height > 0 ? { top: rect.top, bottom: rect.bottom } : undefined;
}

function measureObstacles(): Obstacles {
  const focused = focusedField();
  return { avoid: avoidedBands(), pressable: pressableBoxes(), ...(focused ? { focused } : {}) };
}

/** Mount once near the root: above the tab bar and the home bar on phones (AC-024). */
const WEB_TOAST_LAYER = { position: 'fixed', zIndex: 10000 } as unknown as ViewStyle;
const TOAST_MIN_HEIGHT = 48;
const TOAST_REMEASURE_MS = 400;
// Spec 0090, REQ-005: in over 200 ms rising 8 pt, out over 150 ms.
const TOAST_IN_MS = 200;
const TOAST_OUT_MS = 150;
const TOAST_RISE = 8;

export function ToastHost() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottomEdge = useBottomInset();
  const barRoom = useTabBarRoom();
  const { isPhone, width, height } = useBreakpoint();
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const bar = useSyncExternalStore(subscribeClearance, clearanceSnapshot, clearanceSnapshot);
  const keyboard = useKeyboard();
  // Until measured, the widest the toast can be.
  const [toastWidth, setToastWidth] = useState<number>();
  // The page may still change as the toast appears (a "wird gespeichert" line goes): once it has
  // drawn, the buttons are measured again.
  const measured = useSyncExternalStore(subscribeObstacles, obstaclesSnapshot, obstaclesSnapshot);
  const shownId = state?.id;
  useEffect(() => {
    if (shownId === undefined || typeof requestAnimationFrame === 'undefined') return;
    const frame = requestAnimationFrame(() => setObstacles(measureObstacles()));
    // A toast shown while leaving a page ("Fertig" in "Einkaufen") measures the page it lands on
    // once that has come in (iPhone click-through, review 0003).
    const later = setTimeout(() => setObstacles(measureObstacles()), TOAST_REMEASURE_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
    };
  }, [shownId]);

  // Spec 0090, REQ-005: the toast fades in (after a window still leaving) and out; the one going
  // stays drawn, without its role and its buttons, until it has faded.
  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState<ToastState | null>(null);
  const [last, setLast] = useState(state);
  if (state !== last) {
    setLast(state);
    setLeaving(state ? null : last);
  }
  const card = useRef<HostInstance>(null);
  const appear = useRef(0);
  const paint = (value: number) => {
    appear.current = value;
    const node = card.current as unknown;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
    // Written straight to the element: a render of the toast (its place measured again) must not
    // set it back.
    node.style.opacity = String(value);
    node.style.transform = reduced ? 'none' : `translateY(${(1 - value) * TOAST_RISE}px)`;
  };
  const leavingId = leaving?.id;
  useLayoutEffect(() => {
    if (shownId !== undefined) {
      const from = appear.current;
      paint(from);
      if (from === 1) return undefined;
      let stop: (() => void) | undefined;
      const start = () => {
        stop = glide({
          duration: TOAST_IN_MS * (1 - from),
          easing: ARRIVE_CURVE,
          onFrame: (share) => paint(from + (1 - from) * share),
        });
      };
      // Spec 0167, REQ-012 (TF-16): a window closed in the same render as the toast came starts
      // leaving only in its effects, after this one: asked a task later, the toast waits for it
      // too, and takes its place then, without the keyboard and the window's buttons; shown at
      // once it stood above the keyboard, sank with the window and jumped to the top after it.
      let waited = false;
      let timer = setTimeout(function check() {
        const wait = leavingUntil - Date.now();
        if (wait > 0) {
          waited = true;
          timer = setTimeout(check, wait);
          return;
        }
        if (waited) setObstacles(measureObstacles());
        start();
      }, 0);
      return () => {
        clearTimeout(timer);
        stop?.();
      };
    }
    if (leavingId === undefined) return undefined;
    const from = appear.current;
    paint(from);
    return glide({
      duration: TOAST_OUT_MS,
      onFrame: (share) => paint(from * (1 - share)),
      onDone: () => setLeaving(null),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a toast coming or going starts it
  }, [shownId, leavingId]);

  const holdFocus = useToastFocus(shownId, card);
  useToastHover(shownId, card);

  // Spec 0183, REQ-005 (E9-04): where the shown toast stood, with the keyboard's state then.
  const [pinned, setPinned] = useState<Parameters<typeof keptToastPlace>[0]>();
  const shown = state ?? leaving;
  if (!shown) return null;
  const c = theme.colors;
  const below = bar === undefined && isPhone ? barRoom : bottomEdge + (bar ?? 0);
  // On the keyboard, which hides the tab bar (spec 0032, REQ-002); else above the bottom bar and
  // the page's buttons, or at the top when that would cover something to press (decision 12).
  // A field with the cursor right above the keyboard (an input bar) stays free.
  const bottom = toastBottom({
    bottom: below + (isPhone ? 12 : 24),
    windowHeight: height,
    toastHeight: TOAST_MIN_HEIGHT,
    gap: 12,
    obstacles: measured.avoid,
  });
  const toastBox = {
    toastWidth: toastWidth ?? Math.min(440, width - insets.left - insets.right - 32),
    toastHeight: TOAST_MIN_HEIGHT,
    top: insets.top + (isPhone ? 8 : 24),
    pressable: measured.pressable,
  };
  // Spec 0178, REQ-006 (F7-08, E7-11): with the keyboard too, never on the next control.
  const placed = keyboard.open
    ? keyboardToastEdge({
        ...toastBox,
        windowWidth: width,
        windowHeight:
          typeof document === 'undefined'
            ? height
            : document.documentElement.clientHeight || height,
        inset: keyboard.inset,
        field: keptFree(focusedField() ?? measured.focused, avoidedBands()),
      })
    : shown.place === 'bottom'
      ? { bottom }
      : toastEdge({ ...toastBox, windowWidth: width, windowHeight: height, bottom });
  const now = { id: shown.id, keyboard: keyboard.open, place: placed };
  const place = keptToastPlace(pinned, now, (top, align) =>
    toastCovers({ ...toastBox, windowWidth: width }, top, align),
  );
  // Spec 0184, REQ-004 (F10-04): beside the head's buttons at the top edge.
  const { align, ...edge } = 'align' in place ? place : { ...place, align: undefined };
  // Spec 0215, REQ-001 (A14-01): standing over the head's buttons ("Beenden" in "Einkaufen") the
  // toast takes a tap on its message itself; let through, it pressed the button no one saw.
  const overButtons =
    'top' in place && toastCovers({ ...toastBox, windowWidth: width }, place.top, place.align);
  if (
    place === placed &&
    (pinned?.id !== now.id ||
      pinned.keyboard !== now.keyboard ||
      JSON.stringify(pinned.place) !== JSON.stringify(placed))
  ) {
    setPinned(now);
  }
  return (
    <TopLayer>
      <View
        pointerEvents="box-none"
        style={{
          // Above react-native-web's Modal layers (z-index 9999) beside it in the body.
          ...(Platform.OS === 'web' ? WEB_TOAST_LAYER : { position: 'absolute' }),
          left: insets.left,
          right: insets.right,
          ...edge,
          alignItems: align === 'start' ? 'flex-start' : align === 'end' ? 'flex-end' : 'center',
          paddingHorizontal: 16,
        }}
      >
        <ToneContext.Provider value={{ fg: c.bg }}>
          <View
            ref={card}
            testID={state ? 'toast' : 'toast-leaving'}
            accessibilityRole={state ? 'alert' : undefined}
            // Spec 0075, AC-004: only its button takes touches; a finger that starts scrolling on
            // the message moves the page below, which else stood still for as long as it showed.
            // Over buttons the whole toast takes them (spec 0215, REQ-001).
            pointerEvents={state ? (overButtons ? 'auto' : 'box-none') : 'none'}
            onLayout={(event) => setToastWidth(event.nativeEvent.layout.width)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: TOAST_MIN_HEIGHT,
              maxWidth: 440,
              paddingLeft: 16,
              paddingRight: shown.actionLabel || shown.secondary ? 6 : 16,
              paddingVertical: 6,
              borderRadius: theme.shape.radius.control + 2,
              // Inverted surface: stands out on every theme without a new colour.
              backgroundColor: c.text,
            }}
          >
            <Text
              variant="small"
              style={{ flexShrink: 1, pointerEvents: 'none' }}
              testID="toast-message"
            >
              {shown.message}
            </Text>
            {shown.secondary ? (
              <ToastButton
                label={shown.secondary.label}
                onFocus={(on) => holdFocus(shown.id, on)}
                onPress={() => store.second(shown.id)}
                testID="toast-secondary"
              />
            ) : null}
            {shown.actionLabel ? (
              <ToastButton
                label={shown.actionLabel}
                onFocus={(on) => holdFocus(shown.id, on)}
                onPress={() => store.act(shown.id)}
                testID="toast-action"
              />
            ) : null}
          </View>
        </ToneContext.Provider>
      </View>
    </TopLayer>
  );
}

/**
 * Spec 0194, REQ-001 (Y11-01): the focus on a toast's button holds its time; when the toast goes
 * with the focus in it (its action, its time up), the focus goes back to where it was before the
 * toast, or else to the page's content: never to the body.
 */
function useToastFocus(shownId: number | undefined, card: { current: unknown }) {
  const inside = useRef(false);
  useEffect(() => {
    if (shownId === undefined || typeof document === 'undefined') return undefined;
    const outside = (node: unknown): node is HTMLElement =>
      node instanceof HTMLElement &&
      node !== document.body &&
      !(card.current instanceof Node && card.current.contains(node));
    // Spec 0205, REQ-004 (Y12-04): where the focus was as the toast was asked for, then where it
    // went; the first one counts, not the field the keyboard passed last on its way to the toast.
    const visited: HTMLElement[] = [];
    if (outside(focusAtShow)) visited.push(focusAtShow);
    if (outside(document.activeElement) && document.activeElement !== focusAtShow) {
      visited.push(document.activeElement);
    }
    const follow = (event: FocusEvent) => {
      if (outside(event.target) && !visited.includes(event.target)) visited.push(event.target);
    };
    document.addEventListener('focusin', follow, true);
    return () => {
      document.removeEventListener('focusin', follow, true);
      if (!inside.current) return;
      inside.current = false;
      focusBack(visited);
    };
  }, [shownId, card]);
  return (id: number, on: boolean) => {
    inside.current = on;
    store.hold(id, 'focus', on);
  };
}

/** Frames to wait for a row an undo brings back, drawn anew with the same `testID`. */
const TWIN_FRAMES = 20;

/**
 * Spec 0205, REQ-004 (Y12-04): the focus goes to the first place it had while the toast showed, or
 * to that place drawn anew (the row "Rückgängig" brought back), else to the first later one still
 * there, else to the page's content: never to the body.
 */
function focusBack(visited: readonly HTMLElement[]) {
  // Spec 0209, REQ-008 (C13-03): the shared search for a control drawn anew, shown ones only.
  const twinOf = (node: HTMLElement | undefined) => {
    const mark = focusMark(node);
    return mark ? findAgain(mark) : null;
  };
  const take = (node: HTMLElement | null | undefined) => {
    if (!node?.isConnected) return false;
    node.focus({ preventScroll: true });
    return document.activeElement === node;
  };
  const [first] = visited;
  if (take(first) || take(twinOf(first))) return;
  const fallback =
    visited.find((node) => take(node)) ??
    document.querySelector<HTMLElement>('main, [role="main"]');
  if (fallback && document.activeElement !== fallback) take(fallback);
  if (!first?.getAttribute('data-testid') || typeof requestAnimationFrame !== 'function') return;
  // The row may come back a moment later (the undo writes first); the focus follows it there as
  // long as nobody moved it on.
  const landed = document.activeElement;
  let frames = 0;
  const wait = () => {
    if (document.activeElement !== landed) return;
    if (take(twinOf(first))) return;
    frames += 1;
    if (frames < TWIN_FRAMES) requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}

/**
 * Spec 0194, REQ-001 (Y11-01): the mouse over the toast holds its time. Watched on the document:
 * the card lets touches through to the page (spec 0075, AC-004), so it gets no pointer events of
 * its own. A finger never holds it.
 */
function useToastHover(shownId: number | undefined, card: { current: unknown }) {
  useEffect(() => {
    if (shownId === undefined || typeof document === 'undefined') return undefined;
    let over = false;
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const node = card.current;
      if (!(node instanceof HTMLElement)) return;
      const box = node.getBoundingClientRect();
      const now =
        event.clientX >= box.left &&
        event.clientX <= box.right &&
        event.clientY >= box.top &&
        event.clientY <= box.bottom;
      if (now === over) return;
      over = now;
      store.hold(shownId, 'hover', now);
    };
    // Spec 0203 (C12-07): leaving the window over the card (bottom edge) or switching apps sends no
    // pointermove, so the hold would never end.
    const release = () => {
      if (!over) return;
      over = false;
      store.hold(shownId, 'hover', false);
    };
    const out = (event: PointerEvent) => {
      if (event.relatedTarget === null) release();
    };
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerout', out, true);
    window.addEventListener('blur', release);
    return () => {
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerout', out, true);
      window.removeEventListener('blur', release);
    };
  }, [shownId, card]);
}

/**
 * A button of the toast. Not a `Button`: its label ignores the toast's inverted colours, and the
 * accent on them is unreadable (in "Frisch" invisible).
 */
function ToastButton(props: {
  label: string;
  onPress: () => void;
  onFocus: (on: boolean) => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onFocus={() => props.onFocus(true)}
      onBlur={() => props.onFocus(false)}
      onPress={props.onPress}
      style={(press) => [
        {
          minHeight: 36,
          justifyContent: 'center',
          borderRadius: theme.shape.radius.button,
          opacity: press.pressed ? 0.75 : 1,
        },
        keyboardFocusRing(theme, (press as { focused?: boolean }).focused),
      ]}
    >
      <Text variant="smallStrong" style={{ textDecorationLine: 'underline' }}>
        {props.label}
      </Text>
    </Pressable>
  );
}

/** The controls Tab stops at inside `root`, in order. */
function tabbable(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
    ),
  ].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !(element as HTMLButtonElement).disabled &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.closest('[aria-hidden="true"]') === null,
  );
}
