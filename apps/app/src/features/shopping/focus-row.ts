import { Platform } from 'react-native';

/** Web: the keyboard's focus is inside one of the elements `selectors` find. */
export function focusIsIn(...selectors: string[]): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const active = document.activeElement;
  return selectors.some((selector) => !!document.querySelector(selector)?.contains(active));
}

/** A row that comes back mounts with a later render: looked for this often, every 50 ms. */
const TRIES = 10;

/**
 * Spec 0220, REQ-003 (Y15-01): puts the keyboard focus on the first control of what `selector`
 * finds (or `find` returns), once it stands, so it does not fall to the page while a row moves.
 * Gives up quietly when it never comes (the row went elsewhere meanwhile).
 */
export function focusWhenThere(
  selector: string | (() => HTMLElement | undefined),
  /** Ms to wait first, e.g. until a closing menu handed the focus back to its button. */
  after = 0,
  tries = TRIES,
): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  setTimeout(
    () => {
      const node =
        typeof selector === 'string'
          ? (document.querySelector<HTMLElement>(selector) ?? undefined)
          : selector();
      const target = node?.matches('button, [tabindex="0"], input')
        ? node
        : node?.querySelector<HTMLElement>('button, [tabindex="0"], input');
      if (target) target.focus();
      else if (tries > 1) focusWhenThere(selector, 0, tries - 1);
    },
    tries === TRIES ? after : 50,
  );
}
