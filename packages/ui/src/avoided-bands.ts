import { useEffect, useState, type RefObject } from 'react';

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
    if (rect.height > 0) bands.push({ top: rect.top, bottom: rect.bottom });
  }
  return bands;
}

/**
 * Spec 0116, REQ-011 (V-28): whether the element of `ref` stands on registered buttons now; looked
 * at again as anything scrolls or the window changes, once per frame.
 */
export function useOnAvoided(ref: RefObject<unknown>): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined')
      return undefined;
    let frame: number | undefined;
    const look = () => {
      frame = undefined;
      const node = ref.current;
      if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
      const own = node.getBoundingClientRect();
      setOn(avoidedBands(node).some((band) => band.top < own.bottom && band.bottom > own.top));
    };
    const soon = () => {
      frame ??= requestAnimationFrame(look);
    };
    soon();
    document.addEventListener('scroll', soon, { capture: true, passive: true });
    window.addEventListener('resize', soon);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      document.removeEventListener('scroll', soon, { capture: true });
      window.removeEventListener('resize', soon);
    };
  }, [ref]);
  return on;
}
