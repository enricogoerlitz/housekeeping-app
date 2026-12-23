// Review 03.12., findings 2/3: a window gives the focus back when it goes. react-native-web's modal
// remembers the focused element only after it has pulled the focus into itself, so a closed window
// left the focus on nothing (or on an entry of the menu that opened it). Here the page remembers the
// last control focused outside any window, and the window hands the focus back to it; when that
// control went with what the window created, the heading of the page takes it.

import { isTextField } from './dom-input';
import { lastInputWasKeyboard } from './input-modality';

const MODAL = '[aria-modal="true"]';

let tracking = false;
let lastOutside: HTMLElement | null = null;

/**
 * A control that had the focus and its test id. Spec 0209, REQ-008 (C13-03): a control is often
 * drawn anew while something stands over it (Erleben's tiles beside a detail, a row an undo brings
 * back), so it is found again by that id; one memory and one search for the window, the detail
 * beside a list, the toast and the cooking mode.
 */
export interface FocusMark {
  element: HTMLElement;
  testId: string | null;
}

let lastAny: FocusMark | undefined;

export function focusMark(element: Element | null | undefined): FocusMark | undefined {
  if (!(element instanceof HTMLElement) || element === document.body) return undefined;
  return { element, testId: element.getAttribute('data-testid') };
}

/** The last control that took the focus anywhere, in a window or a field too. */
export function lastFocused(): FocusMark | undefined {
  return lastAny;
}

/** Text the phone brings its keyboard for (spec 0187: sliders and colour wells are none). */
function takesText(element: Element): boolean {
  return isTextField(element) || (element instanceof HTMLElement && element.isContentEditable);
}

function onFocusIn(event: FocusEvent): void {
  const target = event.target;
  if (target instanceof HTMLElement) lastAny = focusMark(target);
  if (!(target instanceof HTMLElement) || target.closest(MODAL)) return;
  // Back in a text field the phone would bring up its keyboard.
  if (takesText(target)) return;
  lastOutside = target;
}

/** Starts remembering the controls focused outside windows (once per page). */
export function trackOpeners(): void {
  if (tracking || typeof document === 'undefined') return;
  tracking = true;
  document.addEventListener('focusin', onFocusIn, true);
}

/** The control a window opening now came from, if any. */
export function openerOfWindow(): HTMLElement | null {
  return lastOutside;
}

// The detail beside a list reads the last focus as it opens: remembered from the page's start.
if (typeof document !== 'undefined') trackOpeners();

function shown(element: HTMLElement): boolean {
  if (!element.isConnected || element.closest('[inert], [aria-hidden="true"]')) return false;
  const check = (element as { checkVisibility?: () => boolean }).checkVisibility;
  return check ? check.call(element) : true;
}

/** The marked control while shown, else a shown twin drawn anew with its test id, else null. */
export function findAgain(mark: FocusMark): HTMLElement | null {
  if (shown(mark.element)) return mark.element;
  if (!mark.testId) return null;
  return (
    [...document.querySelectorAll<HTMLElement>('[data-testid]')].find(
      (one) => one.getAttribute('data-testid') === mark.testId && shown(one),
    ) ?? null
  );
}

/** Focuses `element` without a jump; a heading takes the focus only by script. */
export function focusQuietly(element: HTMLElement): boolean {
  if (element.tabIndex < 0 && !element.hasAttribute('tabindex')) element.tabIndex = -1;
  element.focus({ preventScroll: true });
  return document.activeElement === element;
}

/** Nothing shown has the focus: it sits on the body or on something hidden. */
function focusLost(): boolean {
  const active = document.activeElement;
  return !(active instanceof HTMLElement) || active === document.body || !shown(active);
}

/** Frames to wait for a control to show again (a page coming back, a row an undo brings back). */
const SHOW_FRAMES = 20;

/**
 * Spec 0209, REQ-004 (Y13-03): the focus back on the marked control once it shows again (the
 * recipe page behind the cooking mode), as long as nobody has taken the focus meanwhile.
 */
export function returnFocusWhenShown(mark: FocusMark): void {
  if (typeof requestAnimationFrame !== 'function') return;
  let frames = 0;
  const wait = () => {
    if (!focusLost()) return;
    const again = findAgain(mark);
    if (again && focusQuietly(again)) return;
    frames += 1;
    if (frames < SHOW_FRAMES) requestAnimationFrame(wait);
  };
  requestAnimationFrame(wait);
}

/** Focuses the visible title of the page (not one in a window), without scrolling to it. */
export function focusPageHeading(): void {
  if (typeof document === 'undefined') return;
  const heading = [...document.querySelectorAll<HTMLElement>('h1')].find(
    (candidate) => !candidate.closest(MODAL) && shown(candidate),
  );
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  // Spec 0217, REQ-004 (T15-04): Safari counts a script's focus after typing as `:focus-visible`;
  // after a finger or a mouse the heading shows no ring ("Haushalt" after „… gibt es nicht mehr“).
  if (!lastInputWasKeyboard()) {
    heading.style.outlineStyle = 'none';
    heading.addEventListener(
      'blur',
      () => {
        heading.style.outlineStyle = '';
      },
      { once: true },
    );
  }
  heading.focus({ preventScroll: true });
}

/**
 * After a window has gone: the focus back on `opener`, or on the page's title when it went with
 * what the window created. Nothing happens while another window or field has the focus.
 */
export function returnFocus(opener: HTMLElement | null): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  // A hidden element counts as nothing: react-native-web hands the focus back to an entry of the
  // closed menu the window was opened from.
  if (active instanceof HTMLElement && active !== document.body && shown(active)) return;
  if ([...document.querySelectorAll<HTMLElement>(MODAL)].some(shown)) return;
  if (opener && shown(opener)) {
    opener.focus({ preventScroll: true });
    return;
  }
  focusPageHeading();
}
