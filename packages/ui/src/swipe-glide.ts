// The way of a swipe after the finger let go (spec 0236). Drawn by the page's frames it stood still
// for 50 to 70 ms and then went in steps of two display frames wherever the browser gives the page
// only 30 frames a second (Low Power Mode on the iPhone). The browser's compositor draws it at the
// display's rate instead: the whole way is known at the release and handed over as a Web Animation.

/** A way over time: where something stands `ms` after the start. */
export interface GlidePath {
  duration: number;
  at: (ms: number) => number;
}

// The critically damped spring the swipes always had (Reanimated: `duration: 300, dampingRatio: 1`,
// which settles in 1.5 times that); its frequency in 1/ms.
const SPRING_MS = 450;
const SPRING_RATE = 0.0271;

/** From where the finger let go to a place, on with the finger's speed (pt/s), never past it. */
export function springPath(from: number, to: number, velocity = 0): GlidePath {
  const x = from - to;
  // A speed away from the place would carry the content off first.
  const v = velocity * x < 0 ? velocity / 1000 : 0;
  // How the distance shrinks; past the place it would change its sign.
  const left = (ms: number) => Math.exp(-SPRING_RATE * ms) * (x + (v + SPRING_RATE * x) * ms);
  return {
    duration: x === 0 ? 0 : SPRING_MS,
    at: (ms) => {
      if (ms <= 0) return from;
      const rest = left(ms);
      return ms >= SPRING_MS || rest * x <= 0 ? to : to + rest;
    },
  };
}

/** From a place to another in a fixed time on a curve. */
export function easedPath(
  from: number,
  to: number,
  duration: number,
  easing: (t: number) => number,
): GlidePath {
  return {
    duration,
    at: (ms) => (ms >= duration ? to : from + (to - from) * easing(Math.max(0, ms / duration))),
  };
}

/** One keyframe per display frame at 60 Hz; between them the browser goes straight on. */
const KEYFRAME_MS = 16;

/** The way as keyframes of whatever moves with it. */
export function pathKeyframes(path: GlidePath, style: (place: number) => Keyframe): Keyframe[] {
  const steps = Math.max(1, Math.round(path.duration / KEYFRAME_MS));
  return Array.from({ length: steps + 1 }, (_, i) => style(path.at((path.duration * i) / steps)));
}

/** Something that moves with the content's place: the content itself, the line of the tabs. */
export interface GlidePart {
  node: () => HTMLElement | null;
  style: (place: number) => Keyframe;
  /** The browser draws this part from now on, or no more: what its style must not change then. */
  hold?: (held: boolean) => void;
}

export interface SwipeGlide {
  /**
   * `onBegun`: work the page has to do with the release. It runs once the glide is on the screen,
   * so it does not hold it up, and in any case before the glide stops or ends.
   */
  run: (
    path: GlidePath,
    parts: Iterable<GlidePart>,
    onDone: () => void,
    onBegun?: () => void,
  ) => void;
  /** The work of `onBegun` now, if it still waits: before the page hears of the new tab. */
  begin: () => void;
  /** Stops where it is drawn right now, without `onDone`. */
  stop: () => void;
}

interface Clock {
  /** Before the next frame of the page is drawn. */
  frame: (run: (now: number) => void) => () => void;
  /**
   * Called while the glide's first frame is made: once it moves on the screen. That is a frame
   * later: Safari starts an animation only with the frame after, and work before it held it up.
   */
  painted: (run: () => void) => () => void;
  now: () => number;
}
const pageClock: Clock = {
  frame: (run) => {
    const id = requestAnimationFrame(run);
    return () => cancelAnimationFrame(id);
  },
  painted: (run) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = requestAnimationFrame(() => {
      timer = setTimeout(run, 0);
    });
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(timer);
    };
  },
  now: () => performance.now(),
};

/**
 * Runs one glide at a time. `place` gets the content's place with every frame of the page, on the
 * same clock as the animation, for all that reads it (the header, the end of the glide).
 *
 * @public `test/mocks/swipe-glide.ts` stands in for it in the component tests.
 */
export function createSwipeGlide(
  place: (value: number) => void,
  clock: Clock = pageClock,
): SwipeGlide {
  let running:
    { path: GlidePath; from: number; begin: () => void; release: () => void } | undefined;
  const end = () => {
    const ended = running;
    running = undefined;
    ended?.release();
  };
  const stop = () => {
    if (!running) return;
    place(running.path.at(clock.now() - running.from));
    end();
  };
  return {
    stop,
    begin: () => running?.begin(),
    run: (path, parts, onDone, onBegun) => {
      end();
      const from = clock.now();
      const drawn = [...parts].map((part) => animate(part, path, from));
      let cancelFrame = () => undefined as void;
      let cancelBegin: (() => void) | undefined;
      let waiting = onBegun;
      const begin = () => {
        const work = waiting;
        waiting = undefined;
        work?.();
      };
      const frame = (time: number) => {
        const ms = time - from;
        place(path.at(ms));
        if (ms < path.duration) {
          cancelBegin ??= clock.painted(begin);
          cancelFrame = clock.frame(frame);
          return;
        }
        end();
        onDone();
      };
      running = {
        path,
        from,
        begin,
        release: () => {
          cancelFrame();
          cancelBegin?.();
          for (const undo of drawn) undo();
          begin();
        },
      };
      cancelFrame = clock.frame(frame);
    },
  };
}

/** Hands a part's way to the browser; the returned function takes it back. */
function animate(part: GlidePart, path: GlidePath, from: number): () => void {
  const node = part.node();
  if (!node || typeof node.animate !== 'function' || path.duration === 0) return () => undefined;
  part.hold?.(true);
  const animation = node.animate(pathKeyframes(path, part.style), {
    duration: path.duration,
    fill: 'both',
  });
  // From the release, not from the first frame drawn: that one shows the content already moving.
  animation.startTime = from;
  return () => {
    animation.cancel();
    part.hold?.(false);
  };
}

/** The node as the browser's element; null off the web. */
export function webElement(node: unknown): HTMLElement | null {
  return typeof HTMLElement !== 'undefined' && node instanceof HTMLElement ? node : null;
}
