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

interface KeyInput {
  key: string;
  target: { tagName?: string } | null;
}

export function inputModality() {
  let byKeyboard = true;
  return {
    pointer() {
      byKeyboard = false;
    },
    key(event: KeyInput) {
      const typing = /^(INPUT|TEXTAREA)$/.test(event.target?.tagName ?? '');
      if (NAVIGATION_KEYS.has(event.key) && !(typing && event.key === ' ')) byKeyboard = true;
    },
    keyboard: () => byKeyboard,
  };
}

const shared = inputModality();
let listening = false;

/** False when a pointer came after the last navigation key (web; installs itself once). */
export function lastInputWasKeyboard(): boolean {
  if (!listening && typeof document !== 'undefined') {
    listening = true;
    document.addEventListener('pointerdown', shared.pointer, true);
    document.addEventListener(
      'keydown',
      (event) => shared.key({ key: event.key, target: event.target as Element | null }),
      true,
    );
  }
  return shared.keyboard();
}
