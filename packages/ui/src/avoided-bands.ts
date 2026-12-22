import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';

import type { Band } from './scroll-reveal';

// Buttons of the page that a toast (spec 0033, REQ-009) and the floating button (spec 0116,
// REQ-011) must not cover, e.g. "Einplanen · Auf die Liste".
const avoided = new Set<RefObject<unknown>>();

/** Registers buttons a toast stands above and the floating button leaves free. */
export function useToastAvoid(ref: RefObject<unknown>): void {
  useEffect(() => {
    avoided.add(ref);
    return () => {
      avoided.delete(ref);
    };
  }, [ref]);
}

/** Where the registered buttons stand on screen now; without the bar `inside` belongs to. */
export function avoidedBands(inside?: Node): Band[] {
  const bands: Band[] = [];
  for (const ref of avoided) {
    const node = ref.current;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) continue;
    // A button of the bar itself ("Einkaufen" over "Was fehlt?") is one of its actions.
    if (inside && node.contains(inside)) continue;
    // The bar of a page that stays mounted behind the shown one ("Liste", a recipe) covers nothing.
    if (node.closest('[inert]')) continue;
    const rect = node.getBoundingClientRect();
    // Spec 0178, REQ-006 (F7-08): nor one under an open window (the agent's field under "Prompts").
    if (rect.height > 0 && !underWindow(node, rect))
      bands.push({ top: rect.top, bottom: rect.bottom });
  }
  return bands;
}

/**
 * Whether a window (react-native-web marks each `aria-modal`) lies over the middle of `node`; a
 * toast or the floating button above it are no window.
 */
function underWindow(node: HTMLElement, rect: DOMRect): boolean {
  if (typeof document.elementsFromPoint !== 'function') return false;
  const hits = document.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  for (const hit of hits) {
    if (node.contains(hit) || hit.contains(node)) return false;
    const modal = hit.closest('[aria-modal="true"]');
    if (modal && !modal.contains(node)) return true;
  }
  return false;
}

/** What a finger may tap or type into, as the browser and react-native-web mark it. */
const CONTROL =
  'input, textarea, select, button, a[href], [role="button"], [role="link"], [role="checkbox"], [role="switch"]';
/** A control covered by more than this share of it is hard to tap (spec 0175, AC-012). */
const COVERED_SHARE = 0.25;
const SAMPLES = [0.2, 0.5, 0.8];
/** A page change has settled, its slide-in included, after this much quiet. */
const SETTLED_MS = 500;

function share(control: DOMRect, own: DOMRect): number {
  const width = Math.min(control.right, own.right) - Math.max(control.left, own.left);
  const height = Math.min(control.bottom, own.bottom) - Math.max(control.top, own.top);
  const area = control.width * control.height;
  return width > 0 && height > 0 && area > 0 ? (width * height) / area : 0;
}

/**
 * Spec 0175, AC-012 (S6-14): whether the element covers a text field, or a good part of a small
 * control (a heart, "Notiz hinzufügen"); a little of a large card leaves it tappable.
 */
function coversControl(node: HTMLElement, own: DOMRect): boolean {
  if (typeof document.elementsFromPoint !== 'function') return false;
  for (const x of SAMPLES) {
    for (const y of SAMPLES) {
      const below = document
        .elementsFromPoint(own.left + own.width * x, own.top + own.height * y)
        .find((hit) => !node.contains(hit));
      const control = below?.closest(CONTROL);
      if (!control || control.contains(node)) continue;
      if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)
        return true;
      if (share(control.getBoundingClientRect(), own) > COVERED_SHARE) return true;
    }
  }
  return false;
}

/**
 * Whether `node` stands on registered buttons or on a control it would hide; `undefined` under a
 * menu or window, where it keeps what it was.
 */
function onAvoided(node: HTMLElement): boolean | undefined {
  const own = node.getBoundingClientRect();
  // Spec 0187, REQ-006 (B10-05): under a menu or window (the ⋯ menu of "Sommerfest") the
  // buttons it stood on count as covered; it would come back under the menu, so it stays.
  if (underWindow(node, own)) return undefined;
  return (
    avoidedBands(node).some((band) => band.top < own.bottom && band.bottom > own.top) ||
    coversControl(node, own)
  );
}

/**
 * Spec 0116, REQ-011 (V-28): whether the element of `ref` stands on registered buttons now, or on
 * a control it would hide (spec 0175, AC-012); looked at again as anything scrolls, the window
 * changes or a page opens (and once more when it has settled), once per frame. `settled`: it was
 * looked at once (spec 0185, AC-010): the first look comes before the first frame, so a button that
 * appears on a control (the "Auswahl" after the keyboard) is aside at once instead of showing for
 * five frames and fading out.
 */
export function useOnAvoided(ref: RefObject<unknown>): { aside: boolean; settled: boolean } {
  const [on, setOn] = useState(false);
  const [settled, setSettled] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return undefined;
    const first = onAvoided(node);
    if (first !== undefined) setOn(first);
    if (typeof requestAnimationFrame === 'undefined') return undefined;
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, [ref]);
  useEffect(() => {
    if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined')
      return undefined;
    let frame: number | undefined;
    const look = () => {
      frame = undefined;
      const node = ref.current;
      if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
      const now = onAvoided(node);
      if (now !== undefined) setOn(now);
    };
    const soon = () => {
      frame ??= requestAnimationFrame(look);
    };
    // Spec 0175, AC-012 (S6-14): a page opened under it ("Sushi Kyoto") neither scrolls nor
    // resizes the window, and it slides into place after its content has arrived.
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      soon();
      clearTimeout(quiet);
      quiet = setTimeout(soon, SETTLED_MS);
    };
    soon();
    document.addEventListener('scroll', soon, { capture: true, passive: true });
    window.addEventListener('resize', soon);
    const pages =
      typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(changed);
    pages?.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(quiet);
      document.removeEventListener('scroll', soon, { capture: true });
      window.removeEventListener('resize', soon);
      pages?.disconnect();
    };
  }, [ref]);
  return { aside: on, settled };
}
