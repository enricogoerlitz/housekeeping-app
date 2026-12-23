/**
 * Spec 0194, REQ-002 (A11-09, Z11-10): whether the last input that moved the focus was the
 * keyboard. Chrome and Safari keep their keyboard mode after any key, also letters typed in a
 * window's field; a window closed then by tap or by Zurück hands the focus back to its button with
 * the browser's `:focus-visible`, and the ring showed after a finger closed it. Navigation keys
 * count as the keyboard, a pointer as a pointer; letters typed leave it as it was.
 */
const NAVIGATION_KEYS = new Set([
  'Tab',
  'Enter',
  'Escape',
  ' ',
  'Spacebar',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

/** The keys that move the focus out of a text field. */
const FIELD_LEAVING_KEYS = new Set(['Tab', 'Escape']);
/** Inputs that take no text: their keys stay navigation (arrows between radios). */
const NOT_TEXT_INPUTS = /^(checkbox|radio|button|submit|reset|range|color|file|image)$/;

interface KeyInput {
  key: string;
  target: { tagName?: string; type?: string } | null;
}

export function inputModality() {
  let byKeyboard = true;
  return {
    pointer() {
      byKeyboard = false;
    },
    key(event: KeyInput) {
      // Not `isTextField`: this gets a tag name, not an element, and a checkbox or button counts as
      // typing on purpose, so Space is not taken for navigation before it clicks the control.
      const typing = /^(INPUT|TEXTAREA)$/.test(event.target?.tagName ?? '');
      // Spec 0203, REQ-006 (T12-03, A12-05): in a text field Enter (the phone keyboard's ✓ or
      // Return) and the arrows edit or submit; only Tab and Escape leave it as the keyboard does.
      const editing = typing && !NOT_TEXT_INPUTS.test(event.target?.type ?? '');
      const navigation = editing
        ? FIELD_LEAVING_KEYS.has(event.key)
        : NAVIGATION_KEYS.has(event.key) && !(typing && event.key === ' ');
      if (navigation) byKeyboard = true;
    },
    keyboard: () => byKeyboard,
  };
}

const shared = inputModality();

// Spec 0203, REQ-006 (T12-03): listening from the start. Installed by the first question asked, the
// taps before it went unheard, and a question opened by Zurück showed the ring on a phone.
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', shared.pointer, true);
  document.addEventListener(
    'keydown',
    (event) => shared.key({ key: event.key, target: event.target as HTMLInputElement | null }),
    true,
  );
}

/** False when a pointer came after the last navigation key (web). */
export function lastInputWasKeyboard(): boolean {
  return shared.keyboard();
}
