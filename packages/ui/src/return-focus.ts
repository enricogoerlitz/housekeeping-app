// Review 03.12., findings 2/3: a window gives the focus back when it goes. react-native-web's modal
// remembers the focused element only after it has pulled the focus into itself, so a closed window
// left the focus on nothing (or on an entry of the menu that opened it). Here the page remembers the
// last control focused outside any window, and the window hands the focus back to it; when that
// control went with what the window created, the heading of the page takes it.

const MODAL = '[aria-modal="true"]';

let tracking = false;
let lastOutside: HTMLElement | null = null;

function isTextField(element: Element): boolean {
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement &&
      !/^(button|checkbox|radio|file|submit)$/.test(element.type)) ||
    (element instanceof HTMLElement && element.isContentEditable)
  );
}

function onFocusIn(event: FocusEvent): void {
  const target = event.target;
  if (!(target instanceof HTMLElement) || target.closest(MODAL)) return;
  // Back in a text field the phone would bring up its keyboard.
  if (isTextField(target)) return;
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

function shown(element: HTMLElement): boolean {
  if (!element.isConnected || element.closest('[inert], [aria-hidden="true"]')) return false;
  const check = (element as { checkVisibility?: () => boolean }).checkVisibility;
  return check ? check.call(element) : true;
}

/** Focuses the visible title of the page (not one in a window), without scrolling to it. */
export function focusPageHeading(): void {
  if (typeof document === 'undefined') return;
  const heading = [...document.querySelectorAll<HTMLElement>('h1')].find(
    (candidate) => !candidate.closest(MODAL) && shown(candidate),
  );
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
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
