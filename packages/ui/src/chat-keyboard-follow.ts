import { keyboardMotion, measureWithKeyboard, onKeyboardLayout } from './keyboard';
import { motionAnimation, motionEnd, type KeyboardMotion } from './keyboard-motion';
import type { KeyboardState } from './keyboard-state';

// Spec 0182, REQ-001 (S9-03, S9-05, S9-06): the chat keeps what stood right above the field there
// while the keyboard comes and goes, as in Messages. The area got shorter only once the keyboard
// had arrived (spec 0179): the end stayed ~0.4 s under the rising field and then jumped up by the
// keyboard's height in one frame; as it went, the browser took back what lay beyond the new end
// and the chat dropped by up to 300 pt while the field still sank. Now the content moves with the
// same Web Animation as the field, made in the same task, and the scroll follows when the layout
// lets it.

/** This close to the end counts as standing at it (`chat-scroll.ts`). */
const END_SLACK = 32;

/** The scroll of an area: where it stands, how much it shows, how much there is. */
export interface AreaSize {
  top: number;
  client: number;
  height: number;
}

/**
 * Where the area stands once it shows `after.client` instead of `before.client`, keeping its
 * bottom where it was: shorter, it scrolls on by what it lost; taller, back by what it gained;
 * never past its ends. At its end it stays at its end.
 */
export function anchoredTop(before: AreaSize, after: Omit<AreaSize, 'top'>): number {
  const max = Math.max(0, after.height - after.client);
  // At its end it stays there: the room below the messages changes with the keyboard (the
  // "Auswahl" gives way), and by the lost height alone the chat stood 148 px above its end (S9-05).
  if (before.height - before.top - before.client <= END_SLACK) return max;
  return Math.min(max, Math.max(0, Math.round(before.top + before.client - after.client)));
}

const reducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Lets the chat in `area` follow the keyboard (web only). `skip`: the chat keeps its own place
 * (a question pinned to the top, spec 0069, AC-030; a field inside the chat that the page reveals,
 * AC-076); `coming` tells it the keyboard is coming now (spec 0185, AC-003).
 */
export function followKeyboard(area: HTMLElement, skip: (coming: boolean) => boolean): () => void {
  let known: AreaSize = {
    top: area.scrollTop,
    client: area.clientHeight,
    height: area.scrollHeight,
  };
  let shown: KeyboardState | undefined;
  let glide: Animation | undefined;
  /** Rising ahead of the keyboard: where the area stands once it has arrived. */
  let ahead: { motion: KeyboardMotion; top: number; shift: number } | undefined;

  const content = () => {
    const node = area.firstElementChild;
    return node instanceof HTMLElement && typeof node.animate === 'function' ? node : undefined;
  };
  /** The content drawn off its place by a glide of ours, until it is home. */
  let drawnOff: HTMLElement | undefined;
  const stop = () => {
    glide?.cancel();
    glide = undefined;
    if (drawnOff) drawnOff.style.transform = '';
    drawnOff = undefined;
  };
  const remember = () => {
    known = { top: area.scrollTop, client: area.clientHeight, height: area.scrollHeight };
  };
  /** Drawn `from` px off its place, it glides home with the keyboard. */
  const glideHome = (from: number, motion: KeyboardMotion | undefined) => {
    stop();
    const node = content();
    const now = performance.now();
    if (!node || !motion || from === 0 || reducedMotion() || motionEnd(motion) <= now) return;
    const { keyframes, options } = motionAnimation(from, 0, motion, now);
    // Spec 0185, AC-005 (S10-04): drawn where it stood also in the frame before the glide runs;
    // WebKit drew the new scroll a frame earlier and the chat jumped by the keyboard and back.
    node.style.transform = `translateY(${from}px)`;
    drawnOff = node;
    const running = node.animate(keyframes, options);
    glide = running;
    running.onfinish = () => {
      if (glide !== running) return;
      stop();
    };
  };
  /** Scrolled to keep its bottom where it was: drawn where it stood, it glides there. */
  const follow = (top: number, motion: KeyboardMotion | undefined) => {
    const before = known.top;
    area.scrollTop = top;
    remember();
    glideHome(known.top - before, motion);
  };

  const onLayout = (next: KeyboardState) => {
    const before = shown;
    shown = next;
    if (skip(next.open && before?.open !== true) || area.contains(document.activeElement)) {
      ahead = undefined;
      stop();
      remember();
      return;
    }
    const motion = keyboardMotion();
    // The tap: the page keeps its height until the keyboard has arrived. The content rises now on
    // the field's curve, by what the area will be shorter.
    if (next.expected) {
      if (!motion?.rising || ahead?.motion === motion) return;
      // The page keeps its height until the keyboard arrives: the chat stands as it is drawn. Its
      // scroll while a glide ran was not taken, and a chat whose question went to the top as it
      // sank after "Senden" rose to its end with the next keyboard (S10-03).
      if (before?.open !== true) {
        stop();
        remember();
      }
      const node = content();
      const size = measureWithKeyboard({ ...next, expected: false }, () => ({
        client: area.clientHeight,
        height: area.scrollHeight,
      }));
      const top = anchoredTop(known, size);
      const shift = known.top - top;
      ahead = { motion, top, shift };
      stop();
      if (!node || shift === 0 || reducedMotion()) return;
      const { keyframes, options } = motionAnimation(0, shift, motion, performance.now());
      glide = node.animate(keyframes, options);
      return;
    }
    if (next.open && (before === undefined || !before.open || before.expected)) {
      // Arrived (or reported without a prediction, the first keyboard): the scroll takes over
      // from the glide, drawn where it is.
      const coming = ahead;
      ahead = undefined;
      if (coming) {
        follow(coming.top, coming.motion);
        return;
      }
      follow(anchoredTop(known, { client: area.clientHeight, height: area.scrollHeight }), motion);
      return;
    }
    ahead = undefined;
    if (!next.open && before?.open && !before.expected) {
      // Going: the area is as tall as the window again; drawn where it stood, the chat sinks with
      // the field instead of the browser dropping it.
      follow(
        anchoredTop(known, { client: area.clientHeight, height: area.scrollHeight }),
        motion && !motion.rising ? motion : undefined,
      );
      return;
    }
    if (!next.open && before?.expected) stop();
    remember();
  };

  const onScroll = () => {
    if (!glide && !ahead) remember();
  };
  area.addEventListener('scroll', onScroll, { passive: true });
  const unlisten = onKeyboardLayout(onLayout);
  return () => {
    unlisten();
    area.removeEventListener('scroll', onScroll);
    stop();
  };
}
