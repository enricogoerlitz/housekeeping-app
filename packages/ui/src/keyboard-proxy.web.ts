// Spec 0033, REQ-006, decision 10: iOS opens the keyboard only for a focus() that runs inside the
// user's tap. A window to create or edit something mounts later (after a menu closed, after the
// address changed), so its first field would get the cursor but no keyboard. The known way round:
// the tap itself focuses a hidden text field that is already in the page (the keyboard opens),
// and the window's field takes the focus over from it once it is there; moving the focus from one
// text field to another keeps the keyboard open. Until then nothing else may take the focus (a
// menu hands it back to its button, react-native-web's modals move it into themselves or back to
// where it was), or the keyboard closes again: for this short while `focus()` of anything but a
// text field does nothing. Only on iPhone and iPad; elsewhere the window's own focus is enough.

import { flushSync } from 'react-dom';

import { isAppleTouchBrowser } from './field-autofill';
import { expectKeyboard } from './keyboard';
import { finePointer } from './pointer';
import { focusQuietly } from './sheet-focus';

import { HANDOVER_MS } from './sheet-timing';

let proxy: HTMLInputElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let nativeFocus: HTMLElement['focus'] | null = null;

function isTextField(element: unknown): boolean {
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement &&
      !/^(button|checkbox|radio|file|submit)$/.test(element.type))
  );
}

/** A text field in the page, out of sight, that takes the keyboard without showing it. */
function hiddenField(): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.setAttribute('aria-hidden', 'true');
  input.setAttribute('autocomplete', 'off');
  // Nothing for iOS to mark or correct in it: its suggestion and selection marks showed as a light
  // blue box over the window (I-03, review 0004).
  input.setAttribute('autocorrect', 'off');
  // iOS keeps the shift state of this field when the window's field takes the keyboard over: most
  // windows opened so start with a title or a name, which begins with a capital (spec 0091, U-23).
  input.setAttribute('autocapitalize', 'sentences');
  input.setAttribute('spellcheck', 'false');
  input.name = 'hksearchkeyboard';
  input.tabIndex = -1;
  // In the page and focusable (not display: none), out of sight; 16 px so iOS does not zoom.
  Object.assign(input.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '1px',
    height: '1px',
    opacity: '0',
    fontSize: '16px',
    border: '0',
    padding: '0',
    pointerEvents: 'none',
    caretColor: 'transparent',
    color: 'transparent',
    background: 'transparent',
    outline: 'none',
    userSelect: 'none',
    webkitUserSelect: 'none',
  });
  document.body.append(input);
  return input;
}

function proxyField(): HTMLInputElement {
  if (proxy?.isConnected) return proxy;
  proxy = hiddenField();
  return proxy;
}

// A window sliding in (`holdHandOver`): its fields wait for `handOverKeyboard` too; the first one
// that asked is remembered (react-native-web's modal focuses its first field as it mounts).
let deferring = false;
let pending: HTMLElement | null = null;
// The hidden field takes the focus now: the window the tap was in answers by pulling it into
// itself (react-native-web's focus trap), to its first text field, as nothing else may take it.
let opening = false;

function holdFocus() {
  if (nativeFocus) return;
  const original = HTMLElement.prototype.focus;
  nativeFocus = original;
  HTMLElement.prototype.focus = function focusTextOnly(this: HTMLElement, options?: FocusOptions) {
    if (!isTextField(this) || (opening && this !== proxy)) return;
    if (deferring) {
      pending ??= this;
      return;
    }
    original.call(this, options);
  };
}

function release() {
  clearTimeout(timer);
  timer = undefined;
  deferring = false;
  pending = null;
  if (nativeFocus) HTMLElement.prototype.focus = nativeFocus;
  nativeFocus = null;
  if (proxy && document.activeElement === proxy) proxy.blur();
}

/**
 * The keyboard of the window's first field, which takes it over (`openKeyboardNow`): iOS keeps
 * the keyboard it opened, so it must be the field's own from the start. `inputMode` opens the
 * number pad at once (spec 0170, SP-01); suggestions and the return key as the field has them
 * (spec 0168, TS-12).
 */
export interface OpenKeyboardOptions {
  inputMode?: 'numeric' | 'decimal';
  autoCorrect?: boolean;
  enterKeyHint?: 'done' | 'send' | 'search';
}

// When a tap last asked for the keyboard, on every device: a window with a field to fill in tells
// in development whether its tap did (spec 0167, REQ-002).
let askedAt = Number.NEGATIVE_INFINITY;

/**
 * True when `openKeyboardNow` ran within the last `HANDOVER_MS`, on any device.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function keyboardAskedRecently(): boolean {
  return Date.now() - askedAt < HANDOVER_MS;
}

/**
 * Call synchronously in the tap that opens a window to create or edit something: on iPhone and
 * iPad the keyboard opens now and goes to the window's first field (`handOverKeyboard`). For a
 * number field first, `inputMode` opens the number pad at once: iOS keeps the keyboard it opened
 * and only then changed to the pad, its height flickering (spec 0170, SP-01).
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function openKeyboardNow(options: OpenKeyboardOptions = {}): void {
  askedAt = Date.now();
  if (typeof document === 'undefined' || !isAppleTouchBrowser(navigator)) return;
  const input = proxyField();
  if (options.inputMode) input.setAttribute('inputmode', options.inputMode);
  else input.removeAttribute('inputmode');
  input.setAttribute('autocorrect', options.autoCorrect ? 'on' : 'off');
  if (options.enterKeyHint) input.setAttribute('enterkeyhint', options.enterKeyHint);
  else input.removeAttribute('enterkeyhint');
  holdFocus();
  opening = true;
  input.focus({ preventScroll: true });
  opening = false;
  clearTimeout(timer);
  // No window took it (nothing to type after all): the keyboard goes again.
  timer = setTimeout(release, HANDOVER_MS);
  // The window that opens now waits where the keyboard will be (spec 0044, decision 4).
  expectKeyboard(HANDOVER_MS);
}

/**
 * A window's first field takes the keyboard of `openKeyboardNow`; false when none waits. The
 * focus stays held a moment longer, while the menu or the window still move it.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function handOverKeyboard(input: unknown): boolean {
  const target = isTextField(input) ? (input as HTMLElement) : pending;
  deferring = false;
  pending = null;
  if (!proxy || document.activeElement !== proxy || !target) return false;
  focusQuietly(target);
  if (document.activeElement !== target) return false;
  // Out of the page once handed over: react-native-web's modal gives the focus back on closing to
  // what had it when it opened — this field, which then kept the keyboard open (I-05). The next
  // tap makes a new one.
  proxy.remove();
  proxy = null;
  return true;
}

/**
 * A window opened by the tap's keyboard starts to slide in: until `handOverKeyboard`, its fields
 * do not take the focus (the hidden field keeps the keyboard). iOS decides when a field takes the
 * focus which neighbours ˄ ˅ reach, and only visible ones: the field takes it once the window
 * stands (iPhone click-through, review 0003, I-04).
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function holdHandOver(): void {
  if (proxy && document.activeElement === proxy) deferring = true;
}

/**
 * A tap (or swipe) that changes what a window shows, e.g. its tab (spec 0055, REQ-001): the new
 * content is rendered at once and its field takes the cursor still inside the tap, so iOS keeps
 * (or opens) the keyboard; on an iPhone the hidden field holds it while the old field goes.
 * `onlyWhenTyping`: only when a text field has the cursor now (a swipe never opens the keyboard).
 * Without a field to focus (the tab shows results) the keyboard goes.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function focusAfterChange(
  change: () => void,
  field: () => unknown,
  options: { onlyWhenTyping?: boolean } = {},
): void {
  if (typeof document === 'undefined') {
    change();
    return;
  }
  if (options.onlyWhenTyping && !isTextField(document.activeElement)) {
    flushSync(change);
    return;
  }
  openKeyboardNow();
  flushSync(change);
  const input = field();
  if (!input) {
    release();
    return;
  }
  if (!handOverKeyboard(input)) focusQuietly(input);
}

/**
 * A page whose field takes the cursor as it opens (spec 0117, REQ-012: a new chat of the agent),
 * only with a mouse or a trackpad (spec 0121). On a phone the keyboard comes only with a tap, so it
 * rose while the page slid in, the field ran across the screen with both, iOS left the caret where
 * the field stood mid-slide, and the way back took an open keyboard along; there the field waits
 * for a tap.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function focusOnArrival(input: unknown): void {
  if (typeof document === 'undefined' || !finePointer()) return;
  focusQuietly(input);
}

// ---------- The keyboard in step with the field (spec 0180, REQ-004) ----------

// The traits a field gives the keyboard; the twin copies them, so the keyboard keeps its layout.
const TRAITS = ['inputmode', 'autocapitalize', 'autocorrect', 'spellcheck', 'enterkeyhint'];
/** Nothing moved for this long: the keyboard stands and the field is revealed. */
const QUIET_MS = 250;
/** The longest wait for that after a field took the cursor. */
const SETTLE_MAX_MS = 2000;

type Field = HTMLInputElement | HTMLTextAreaElement;

let twin: HTMLInputElement | null = null;
let stepping = false;
let watching = false;
let settling: (() => void) | undefined;

function twinField(field: Field): HTMLInputElement {
  if (!twin?.isConnected) {
    twin = hiddenField();
    twin.name = 'hksearchtwin';
  }
  twin.type =
    field instanceof HTMLInputElement && /^(url|email)$/.test(field.type) ? field.type : 'text';
  for (const trait of TRAITS) {
    const value = field.getAttribute(trait);
    if (value === null) twin.removeAttribute(trait);
    else twin.setAttribute(trait, value);
  }
  return twin;
}

/** While the twin has the cursor nothing in the app hears of it: no blur, no focus. */
function unheard(event: Event) {
  if (stepping) event.stopImmediatePropagation();
}

/**
 * iOS takes the shift key, the word suggestions and the ˄ ˅ neighbours of a field over from the
 * one before when the cursor moves on while that one still loses it: the hidden field of a tap
 * (`openKeyboardNow`) or the field the app takes the cursor back to with `preventScroll`
 * (keyboard.web.ts, spec 0091). „Enrico & Nadja“ went on with a capital, a field emptied by „+“
 * small with the old word suggested, a link field after „˅“ with a capital (F8-06, E8-06, F7-11).
 * The cursor goes to a twin with the field's traits and straight back, out of everyone's hearing:
 * iOS reads the field afresh, the keyboard keeps its layout. `toEnd`: a cursor left at the start
 * of a text goes to its end, as with a tap (S8-16).
 */
function stepWith(field: Field, toEnd = false) {
  if (document.activeElement !== field || deferring || !field.isConnected) return;
  const focus = nativeFocus ?? HTMLElement.prototype.focus;
  let start = field.selectionStart;
  let end = field.selectionEnd;
  if (toEnd && start === 0 && end === 0) start = end = field.value.length;
  stepping = true;
  try {
    focus.call(twinField(field), { preventScroll: true });
    focus.call(field, { preventScroll: true });
    if (start !== null && end !== null) field.setSelectionRange(start, end);
  } finally {
    stepping = false;
  }
}

/**
 * iOS offers ˄ ˅ only for fields that are in sight when the cursor arrives, and the window moves
 * the field's neighbours into sight only afterwards, with the keyboard (F8-05): once nothing moves
 * any more the keyboard reads the field afresh.
 */
function stepWhenSettled(field: Field) {
  settling?.();
  const viewport = window.visualViewport;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(quiet);
    clearTimeout(cap);
    viewport?.removeEventListener('resize', again);
    viewport?.removeEventListener('scroll', again);
    document.removeEventListener('scroll', again, true);
    settling = undefined;
  };
  const done = () => {
    stop();
    stepWith(field);
  };
  function again() {
    clearTimeout(quiet);
    quiet = setTimeout(done, QUIET_MS);
  }
  const cap = setTimeout(done, SETTLE_MAX_MS);
  viewport?.addEventListener('resize', again);
  viewport?.addEventListener('scroll', again);
  document.addEventListener('scroll', again, true);
  settling = stop;
  again();
}

/**
 * Keeps the keyboard in step with the field that has the cursor (iPhone and iPad; once per page).
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function keepKeyboardInStep(): void {
  if (watching || typeof window === 'undefined' || !isAppleTouchBrowser(navigator)) return;
  watching = true;
  for (const type of ['focus', 'blur', 'focusin', 'focusout']) {
    window.addEventListener(type, unheard, true);
  }
  // A text field lost the cursor in this task: the focus moves from field to field. The focus
  // taken back during the blur (keyboard.web.ts) comes before `focusout`, without
  // `relatedTarget`.
  let leaving = false;
  window.addEventListener(
    'blur',
    (event) => {
      if (stepping || !isTextField(event.target)) return;
      leaving = true;
      setTimeout(() => {
        leaving = false;
      }, 0);
    },
    true,
  );
  window.addEventListener(
    'focusin',
    (event) => {
      const field = event.target;
      if (stepping || field === proxy || field === twin || !isTextField(field)) return;
      // At once, before the next key: shift and suggestions of the field before.
      if (leaving || isTextField(event.relatedTarget)) {
        setTimeout(() => stepWith(field as Field, true), 0);
      }
      stepWhenSettled(field as Field);
    },
    true,
  );
}

/**
 * A field the app emptied while it has the cursor ("+", Enter): iOS kept the shift key of the
 * text before, and the next entry began small (E8-06). The keyboard reads the field afresh.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function refreshKeyboard(field: unknown): void {
  if (typeof window === 'undefined' || !isAppleTouchBrowser(navigator)) return;
  if (!isTextField(field)) return;
  setTimeout(() => stepWith(field as Field), 0);
}
