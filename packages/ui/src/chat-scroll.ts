import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { HostInstance } from 'react-native';

import { scrollParent } from './scroll-reveal';

/** This close to the end counts as "at the end" (a line of text). */
const END_SLACK = 32;
/** Room above a pinned question, so it does not touch the header. */
const PIN_GAP = 12;

export interface ChatScroll {
  /** The chat stands at its end: no "Nach unten". */
  atBottom: boolean;
  /** Height of the scroll area, for the room under a short answer (AC-030). */
  viewport: number;
  /** "Nach unten" (REQ-015). */
  toBottom: (smooth?: boolean) => void;
  /** Brings `node` (the question just sent) to the top of the area, even if visible (AC-030). */
  pin: (node: unknown) => void;
}

const area = (anchor: RefObject<HostInstance | null>): HTMLElement | null => {
  const node = anchor.current as unknown;
  return typeof document !== 'undefined' && node instanceof HTMLElement ? scrollParent(node) : null;
};

/** The browser's own scrollTo: a React Native Web ScrollView replaces its node's method. */
function scrollTo(element: HTMLElement, top: number, smooth: boolean): void {
  const native = HTMLElement.prototype.scrollTo as
    typeof HTMLElement.prototype.scrollTo | undefined;
  if (smooth && native) Reflect.apply(native, element, [{ top, behavior: 'smooth' }]);
  else element.scrollTop = top;
}

/**
 * The scroll of a chat like ChatGPT and Gemini (spec 0069, AC-030, REQ-015): the question just
 * sent goes to the top and the answer grows below it without the view following line by line;
 * `atBottom` tells when "Nach unten" is needed. `anchor` is any node inside the chat's scroll area.
 * Web only; elsewhere it stays at rest.
 */
export function useChatScroll(anchor: RefObject<HostInstance | null>): ChatScroll {
  const [atBottom, setAtBottom] = useState(true);
  const [viewport, setViewport] = useState(0);

  useEffect(() => {
    const element = area(anchor);
    if (!element) return;
    const measure = () => {
      setViewport(element.clientHeight);
      setAtBottom(element.scrollHeight - element.scrollTop - element.clientHeight <= END_SLACK);
    };
    measure();
    element.addEventListener('scroll', measure, { passive: true });
    // A streaming answer grows the content without a scroll event.
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    if (element.firstElementChild) observer?.observe(element.firstElementChild);
    return () => {
      element.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [anchor]);

  const toBottom = useCallback(
    (smooth = true) => {
      const element = area(anchor);
      if (element) scrollTo(element, element.scrollHeight - element.clientHeight, smooth);
    },
    [anchor],
  );

  const pin = useCallback(
    (node: unknown) => {
      const element = area(anchor);
      if (!element || !(node instanceof HTMLElement)) return;
      const top = element.scrollTop + node.getBoundingClientRect().top;
      scrollTo(element, Math.max(0, top - element.getBoundingClientRect().top - PIN_GAP), true);
    },
    [anchor],
  );

  return { atBottom, viewport, toBottom, pin };
}
