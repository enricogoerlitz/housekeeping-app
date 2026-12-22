import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import type { HostInstance } from 'react-native';

import { followKeyboard } from './chat-keyboard-follow';
import { scrollParent } from './scroll-reveal';

/** This close to the end counts as "at the end" (a line of text). */
const END_SLACK = 32;
/** This close to the beginning older messages are asked for, before the person stands there. */
const START_SLACK = 400;
/** Without a finger on it and a scroll event for this long the chat stands still. */
const STILL_MS = 150;
/** Room above a pinned question, so it does not touch the header. */
const PIN_GAP = 12;
/** A question this close to the beginning is the first of its chat: it stays where it stands. */
const FIRST_GAP = 2 * PIN_GAP;

export interface ChatScroll {
  /** The chat stands at its end: no "Nach unten". */
  atBottom: boolean;
  /**
   * The chat is taller than its area: in a new chat the field grew over its start (spec 0168,
   * AC-009).
   */
  overflows: boolean;
  /**
   * The least height of the newest question with its answer, so the question can stand at the top
   * (AC-030): the area without what comes after it, the room for the floating field included.
   */
  room: number;
  /** "Nach unten" (REQ-015). */
  toBottom: (smooth?: boolean) => void;
  /**
   * Brings `node` (the question just sent) to the top of the area, even if visible (AC-030), and
   * keeps it there while the area or the chat changes its size — the keyboard going, the answer
   * coming (spec 0075, AC-014) — until the person moves the chat herself.
   */
  pin: (node: unknown) => void;
  /** Whether a pinned question is being kept in its place. */
  isPinned: () => boolean;
  /**
   * Spec 0185, AC-011 (S10-11): the field floating over the chat grew by `delta` (a hint above it):
   * the chat moves by as much, so what stood right above the field stays in view.
   */
  shiftBy: (delta: number) => void;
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

/** Where `node` stands in the content of the scroll area. */
const placeIn = (element: HTMLElement, node: HTMLElement) =>
  element.scrollTop + node.getBoundingClientRect().top - element.getBoundingClientRect().top;

/** The room a pinned question keeps above itself. */
const gapAbove = (element: HTMLElement, node: HTMLElement | undefined) => {
  const place = node?.isConnected ? placeIn(element, node) : undefined;
  return place !== undefined && place > PIN_GAP && place <= FIRST_GAP ? place : PIN_GAP;
};

/** `ChatScroll.room`: the area without what comes after `end` and the gap above the question. */
const roomIn = (element: HTMLElement, end: unknown, question: HTMLElement | undefined) => {
  if (!(end instanceof HTMLElement)) return 0;
  const after = element.scrollHeight - placeIn(element, end);
  return Math.max(0, Math.round(element.clientHeight - after - gapAbove(element, question)));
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
  const [overflows, setOverflows] = useState(false);
  const [room, setRoom] = useState(0);

  const last = useRef({ top: 0, height: 0, client: 0 });
  const pinned = useRef<HTMLElement | undefined>(undefined);
  const toTop = useCallback((element: HTMLElement, node: HTMLElement) => {
    const top = Math.max(0, placeIn(element, node) - gapAbove(element, node));
    if (Math.abs(top - element.scrollTop) > 1) scrollTo(element, top, true);
  }, []);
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
      const before = last.current;
      // Spec 0168, AC-003 (TS-03): the chat stood at its end and the area got shorter (the
      // keyboard reported, the field grew): the end stays in view, in the same frame. The agent's
      // own `keepEnd` ran with the tap, before the page got shorter, and the last lines of the
      // answer ended under the keyboard.
      if (
        element.clientHeight < before.client &&
        before.height - before.top - before.client <= END_SLACK &&
        !pinned.current?.isConnected
      ) {
        element.scrollTop = element.scrollHeight - element.clientHeight;
      }
      const { scrollTop: top, scrollHeight: height, clientHeight: client } = element;
      const resized = height !== before.height || client !== before.client;
      last.current = { top, height, client };
      setRoom(roomIn(element, anchor.current, pinned.current));
      if (resized && pinned.current?.isConnected) toTop(element, pinned.current);
      setAtBottom(element.scrollHeight - element.scrollTop - element.clientHeight <= END_SLACK);
      setOverflows(element.scrollHeight - element.clientHeight > 1);
    };
    const movement = moving.current;
    const onTouch = (event: TouchEvent) => {
      movement.finger = event.touches.length > 0;
    };
    const touches = ['touchstart', 'touchend', 'touchcancel'] as const;
    for (const type of touches) element.addEventListener(type, onTouch, { passive: true });
    // Whoever moves the chat decides where it stands.
    const own = ['touchstart', 'wheel', 'mousedown', 'keydown'] as const;
    const release = () => {
      pinned.current = undefined;
    };
    for (const type of own) element.addEventListener(type, release, { passive: true });
    const onScroll = () => {
      movement.at = Date.now();
      const up = element.scrollTop < last.current.top;
      measure();
      if (up && element.scrollTop <= START_SLACK) nearStart();
    };
    measure();
    element.addEventListener('scroll', onScroll, { passive: true });
    // Spec 0182, REQ-001: what stood right above the field stays there as the keyboard moves; a
    // pinned question keeps its place at the top instead, as the keyboard goes after "Senden".
    // Spec 0185, AC-003 (S10-03): the person tapping the field to write on lets it go, like her
    // finger on the chat; kept, the end of the answer lay behind the keyboard.
    const unfollow = followKeyboard(element, (coming) => {
      if (coming) release();
      return pinned.current?.isConnected === true;
    });
    // A streaming answer grows the content without a scroll event.
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    if (element.firstElementChild) observer?.observe(element.firstElementChild);
    return () => {
      for (const type of touches) element.removeEventListener(type, onTouch);
      for (const type of own) element.removeEventListener(type, release);
      movement.finger = false;
      element.removeEventListener('scroll', onScroll);
      unfollow();
      observer?.disconnect();
    };
  }, [anchor, toTop]);

  const toBottom = useCallback(
    (smooth = true) => {
      pinned.current = undefined;
      const element = area(anchor);
      if (element) scrollTo(element, element.scrollHeight - element.clientHeight, smooth);
    },
    [anchor],
  );

  const pin = useCallback(
    (node: unknown) => {
      const element = area(anchor);
      if (!element || !(node instanceof HTMLElement)) return;
      pinned.current = node;
      toTop(element, node);
      // The room under it depends on the place it keeps.
      setRoom(roomIn(element, anchor.current, pinned.current));
    },
    [anchor, toTop],
  );

  const isPinned = useCallback(() => pinned.current?.isConnected === true, []);

  const shiftBy = useCallback(
    (delta: number) => {
      const element = area(anchor);
      if (element && delta !== 0) element.scrollTop += delta;
    },
    [anchor],
  );

  const keepPlace = useCallback(() => {
    const element = area(anchor);
    if (!element) return;
    const { top, height } = last.current;
    element.scrollTop = top + element.scrollHeight - height;
    last.current = {
      top: element.scrollTop,
      height: element.scrollHeight,
      client: element.clientHeight,
    };
  }, [anchor]);

  return { atBottom, overflows, room, toBottom, pin, isPinned, shiftBy, keepPlace, whenStill };
}
