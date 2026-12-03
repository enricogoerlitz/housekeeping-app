import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import type { HostInstance } from 'react-native';

import { scrollParent } from './scroll-reveal';

/** This close to the end counts as "at the end" (a line of text). */
const END_SLACK = 32;
/** This close to the beginning older messages are asked for, before the person stands there. */
const START_SLACK = 400;
/** Without a finger on it and a scroll event for this long the chat stands still. */
const STILL_MS = 150;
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
  /**
   * Call it in a layout effect after messages came in above (spec 0069, AC-037): what stood in
   * view stays where it was.
   */
  keepPlace: () => void;
  /**
   * Once nobody scrolls: while the chat still glides, iOS throws away the place `keepPlace` sets
   * and the view ended at the very first message (simulator 03.12.).
   */
  whenStill: () => Promise<void>;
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
 * `onNearStart`: the person scrolled up to the beginning of what is there. Web only; elsewhere it
 * stays at rest.
 */
export function useChatScroll(
  anchor: RefObject<HostInstance | null>,
  onNearStart?: (whenStill: () => Promise<void>) => void,
): ChatScroll {
  const [atBottom, setAtBottom] = useState(true);
  const [viewport, setViewport] = useState(0);

  const last = useRef({ top: 0, height: 0 });
  const moving = useRef({ finger: false, at: 0 });
  const whenStill = useCallback(
    () =>
      new Promise<void>((resolve) => {
        const check = () => {
          const { finger, at } = moving.current;
          const left = finger ? STILL_MS : at + STILL_MS - Date.now();
          if (left > 0) setTimeout(check, left);
          else resolve();
        };
        check();
      }),
    [],
  );
  const nearStart = useEffectEvent(() => onNearStart?.(whenStill));

  useEffect(() => {
    const element = area(anchor);
    if (!element) return;
    // `keepPlace` does it alike everywhere; Safari has no scroll anchoring, and both would add up.
    element.style.setProperty('overflow-anchor', 'none');
    const measure = () => {
      last.current = { top: element.scrollTop, height: element.scrollHeight };
      setViewport(element.clientHeight);
      setAtBottom(element.scrollHeight - element.scrollTop - element.clientHeight <= END_SLACK);
    };
    const movement = moving.current;
    const onTouch = (event: TouchEvent) => {
      movement.finger = event.touches.length > 0;
    };
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const;
    for (const type of touches) element.addEventListener(type, onTouch, { passive: true });
    const onScroll = () => {
      movement.at = Date.now();
      const up = element.scrollTop < last.current.top;
      measure();
      if (up && element.scrollTop <= START_SLACK) nearStart();
    };
    measure();
    element.addEventListener('scroll', onScroll, { passive: true });
    // A streaming answer grows the content without a scroll event.
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    if (element.firstElementChild) observer?.observe(element.firstElementChild);
    return () => {
      for (const type of touches) element.removeEventListener(type, onTouch);
      movement.finger = false;
      element.removeEventListener('scroll', onScroll);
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

  const keepPlace = useCallback(() => {
    const element = area(anchor);
    if (!element) return;
    const { top, height } = last.current;
    element.scrollTop = top + element.scrollHeight - height;
    last.current = { top: element.scrollTop, height: element.scrollHeight };
  }, [anchor]);

  return { atBottom, viewport, toBottom, pin, keepPlace, whenStill };
}
