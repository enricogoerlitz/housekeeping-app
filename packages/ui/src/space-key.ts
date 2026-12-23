import { Platform } from 'react-native';

/**
 * Spec 0194, REQ-004 (Y11-04, D11-09): the space bar works on a checkbox, an option, a switch and
 * a tab as it does on a real control. react-native-web draws these roles as a `<div>` and presses
 * them with Space only when their role is "button"; Enter works for all. This gives Space the
 * press of Enter, on letting go as a real checkbox does, and keeps the page from scrolling.
 * Installed once at the app's start (web only); a control that handles Space itself (it prevents
 * the default) is left alone.
 */
const ROLES = new Set([
  'checkbox',
  'radio',
  'switch',
  'tab',
  'option',
  'menuitemcheckbox',
  'menuitemradio',
]);
const NATIVE = new Set(['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'A']);

function isSpace(event: KeyboardEvent): boolean {
  return event.key === ' ' || event.key === 'Spacebar';
}

function takesSpace(target: EventTarget | null): target is HTMLElement {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  if (NATIVE.has(target.tagName) || target.isContentEditable) return false;
  if (target.getAttribute('aria-disabled') === 'true') return false;
  return ROLES.has(target.getAttribute('role') ?? '');
}

function enter(target: HTMLElement, type: 'keydown' | 'keyup') {
  target.dispatchEvent(
    new KeyboardEvent(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }),
  );
}

export function installSpaceKey(): () => void {
  if (typeof document === 'undefined') return () => undefined;
  let pressed: HTMLElement | null = null;
  const down = (event: KeyboardEvent) => {
    if (!isSpace(event) || event.defaultPrevented || !takesSpace(event.target)) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) pressed = event.target;
  };
  const up = (event: KeyboardEvent) => {
    if (!isSpace(event)) return;
    const target = pressed;
    pressed = null;
    if (!target || event.target !== target || !target.isConnected) return;
    event.preventDefault();
    enter(target, 'keydown');
    enter(target, 'keyup');
  };
  document.addEventListener('keydown', down);
  document.addEventListener('keyup', up);
  return () => {
    document.removeEventListener('keydown', down);
    document.removeEventListener('keyup', up);
  };
}

/**
 * Spec 0194, REQ-013 (Y11-11): a link without an address (a navigation entry, „Zum Inhalt“) is a
 * `<div role="link">` on the web; react-native-web leaves its Enter to the browser, which clicks
 * only a real `<a>`. Spread onto such a Pressable so Enter follows it (web only).
 */
export function linkEnter(onPress: () => void): object {
  if (Platform.OS !== 'web') return {};
  return {
    onKeyDown: (event: { key: string; defaultPrevented?: boolean; preventDefault: () => void }) => {
      if (event.key !== 'Enter' || event.defaultPrevented) return;
      event.preventDefault();
      onPress();
    },
  };
}
