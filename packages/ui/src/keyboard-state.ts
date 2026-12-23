import type { SheetFrame } from './sheet-size';

// The software keyboard on phones (spec 0032, REQ-001, decision 1). iOS shrinks only the visible
// area (visualViewport), not the layout; a difference this large is a keyboard, a smaller one is
// browser chrome (AC-003).
export const KEYBOARD_MIN = 150;

export interface KeyboardState {
  open: boolean;
  /** How much of the window the keyboard covers, 0 when closed. */
  inset: number;
  visibleHeight: number;
  /** Not measured yet: a tap asked for the keyboard and it is on its way (spec 0044, REQ-002). */
  expected?: boolean;
  /**
   * Expected, and its motion foreseen from the tap with a height and a delay learnt before (spec
   * 0179): a window taller than the room above it rides up with it at once (spec 0184, REQ-001).
   */
  foreseen?: boolean;
  /** Taken as gone while Safari still reports it (B-03); `visibleHeight` is the whole window. */
  leaving?: boolean;
}

export const NO_KEYBOARD: KeyboardState = { open: false, inset: 0, visibleHeight: 0 };

/**
 * The keyboard from the window and the visual viewport. iOS may leave the visible area moved down
 * (`offsetTop`, spec 0044, decision 3): the keyboard starts at the visible area's bottom edge.
 */
export function keyboardState(input: {
  windowHeight: number;
  visibleHeight: number;
  offsetTop?: number;
}): KeyboardState {
  const covered = Math.round(input.windowHeight - input.visibleHeight);
  const open = covered > KEYBOARD_MIN;
  const inset = Math.max(0, covered - Math.round(input.offsetTop ?? 0));
  return { open, inset: open ? inset : 0, visibleHeight: Math.round(input.visibleHeight) };
}

/**
 * How a new reading of the viewport is taken (spec 0044, decision 2): the keyboard coming or
 * going at once (WebKit reports its final height at the start of the movement), any other height
 * once the readings have settled. While a keyboard is expected, a viewport without one keeps the
 * expectation. The open keyboard as high as before with only the visible area moved is Safari
 * scrolling to a tapped field, which the app scrolls back: `drift` waits longer, so a window does
 * not dip for the moment that takes (iPhone click-through 27.11.). `same` changes nothing.
 */
export function keyboardStep(
  current: KeyboardState,
  next: KeyboardState,
): 'now' | 'settle' | 'drift' | 'same' | 'keep' {
  if (current.expected) return next.open ? 'now' : 'keep';
  if (current.open !== next.open) return 'now';
  if (current.open && next.visibleHeight === current.visibleHeight) {
    return next.inset === current.inset ? 'same' : 'drift';
  }
  return 'settle';
}

/**
 * Spec 0182, REQ-003 (S9-07): the keyboard is open, coming, or still going (taken as gone while
 * Safari reports it until it has gone). A button that stands where the floating field rests (the
 * "Auswahl" above the agent's field) waits for this to end: shown as the keyboard went, it stood
 * over "Senden" while the field still sank, and faded as it touched the field.
 */
export function keyboardAround(keyboard: KeyboardState): boolean {
  return keyboard.open || keyboard.leaving === true;
}

/** The keyboard's share of the window before one was ever measured (spec 0044, decision 4). */
const EXPECTED_SHARE = 0.45;

/** The keyboard a tap asked for, before it is there: as high as last time, else an estimate. */
export function expectedKeyboard(
  windowHeight: number,
  lastInset: number | undefined,
): KeyboardState {
  const inset = lastInset ?? Math.round(windowHeight * EXPECTED_SHARE);
  return { open: true, inset, visibleHeight: windowHeight - inset, expected: true };
}

/** A phone window while the keyboard is open: at most the visible area below the top gap. */
export function keyboardSheetFrame(
  frame: SheetFrame,
  visibleHeight: number,
  topGap: number,
): SheetFrame {
  const room = Math.max(0, visibleHeight - topGap);
  return {
    ...(frame.height === undefined ? {} : { height: Math.min(frame.height, room) }),
    maxHeight: Math.min(frame.maxHeight, room),
  };
}

/**
 * The window height a sheet's size is taken from. React Native Web reports the visible area as
 * the window, so with the keyboard open a small window ("s", half the height) shrank to half of
 * what the keyboard leaves and cut its second field (iPhone click-through, I-04): the sizes go by
 * the whole screen, the keyboard frame then bounds them. The keyboard taken as gone before Safari
 * reports it (B-03), React Native Web still reports what it left: the whole screen counts at once.
 */
export function sheetWindowHeight(windowHeight: number, keyboard: KeyboardState): number {
  if (!keyboard.open) {
    return keyboard.leaving ? Math.max(windowHeight, keyboard.visibleHeight) : windowHeight;
  }
  return Math.max(windowHeight, keyboard.visibleHeight + keyboard.inset);
}

/**
 * Spec 0177, AC-004 (E7-07, F7-05): a phone window kept on its keyboard under a question
 * ("Änderungen verwerfen?") while the keyboard went. It keeps its top (spec 0116, REQ-007) and
 * grows down by what it showed less than at rest, at most into the keyboard's room: its content
 * stood cut off at the keyboard's old edge, the window's colour empty below it. Returns how much
 * it grows; a window not measured at rest stays.
 */
export function sheetUnderQuestion(input: {
  resting: number | undefined;
  room: number;
  inset: number;
}): number {
  const { resting, room, inset } = input;
  if (resting === undefined) return 0;
  return Math.max(0, Math.min(resting, room + inset) - Math.min(resting, room));
}

/**
 * Spec 0212, REQ-006 (T14-06): the height at rest of a phone window that was opened with the
 * keyboard and never stood at rest: what it is now (`height`, on the keyboard), the content its
 * scroll area hides (`hidden`) and its room above the home bar (`bottom`), at most what its frame
 * allows (`cap`). Without it, under "Änderungen verwerfen?" it stayed cut at the keyboard's old edge.
 */
export function restingWhileTyping(input: {
  height: number;
  hidden: number;
  bottom: number;
  cap: number;
}): number {
  return Math.min(input.cap, input.height + Math.max(0, input.hidden) + input.bottom);
}
