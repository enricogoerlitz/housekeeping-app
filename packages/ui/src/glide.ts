// Frame-driven animations that never skip (spec 0090, decision 1). A timed animation measures the
// clock: when the page is busy right after a tap (an address change re-renders it), the time runs
// on unseen, and on the iPhone a closing window stood still for 150 ms and was gone in the next
// frame. A glide moves on by the frames it gets, each worth at most GLIDE_MAX_STEP_MS: a stall
// delays it, but every step of it is shown.

/** The longest time one frame may advance a glide (about a frame at 40 Hz). */
export const GLIDE_MAX_STEP_MS = 24;

/**
 * The farthest anything driven by frames moves in one drawn frame (spec 0167, decision 3): a normal
 * arrival at 60 frames a second. After Safari stood still for the keyboard, a window or a field
 * catches up in steps of this size instead of in one jump (TF-01: 474 → 208 pt in one frame).
 */
export const MAX_FRAME_MOVE = 80;

/**
 * The share of a move of `distance` px to draw now, wanting `wanted` and having drawn `before`:
 * never more than `maxMove` px further.
 */
export function cappedShare(
  before: number,
  wanted: number,
  distance: number,
  maxMove = MAX_FRAME_MOVE,
): number {
  const most = distance > 0 ? before + maxMove / distance : Number.POSITIVE_INFINITY;
  return Math.min(wanted, most);
}

/** Time of the glide after a frame at `now`, the previous one having been at `last`. */
export function glideStep(elapsed: number, last: number, now: number): number {
  return elapsed + Math.min(Math.max(0, now - last), GLIDE_MAX_STEP_MS);
}

/** A CSS `cubic-bezier(x1, y1, x2, y2)` as a function of the time share (0..1). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const at = (a: number, b: number, s: number) =>
    3 * a * (1 - s) ** 2 * s + 3 * b * (1 - s) * s ** 2 + s ** 3;
  const slope = (a: number, b: number, s: number) =>
    3 * a * (1 - s) ** 2 + 6 * (b - a) * (1 - s) * s + 3 * (1 - b) * s ** 2;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // Newton first, bisection where the slope is too flat.
    let s = t;
    for (let i = 0; i < 8; i++) {
      const error = at(x1, x2, s) - t;
      if (Math.abs(error) < 1e-6) return at(y1, y2, s);
      const d = slope(x1, x2, s);
      if (Math.abs(d) < 1e-6) break;
      s -= error / d;
    }
    let low = 0;
    let high = 1;
    s = t;
    for (let i = 0; i < 30; i++) {
      const x = at(x1, x2, s);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) low = s;
      else high = s;
      s = (low + high) / 2;
    }
    return at(y1, y2, s);
  };
}

/** Out of sight evenly: starts visibly, leaves without a jump (decision 1). */
export const LEAVE_CURVE = cubicBezier(0.4, 0, 0.2, 1);
/** Strong ease-out, the windows' arrival; its start is 1/0.23 as steep as a straight line. */
export const ARRIVE_CURVE = cubicBezier(0.23, 1, 0.32, 1);

export interface GlideOptions {
  /** ms of frames, not of the clock. */
  duration: number;
  easing?: (t: number) => number;
  /**
   * How far the glide moves in px (spec 0167): then no frame moves it more than `MAX_FRAME_MOVE`,
   * and it goes on past its duration until it has arrived.
   */
  distance?: number;
  /** The eased share (0..1) for each frame, the last being 1. */
  onFrame: (share: number) => void;
  onDone?: () => void;
}

type Schedule = (frame: (now: number) => void) => () => void;

const requestFrame: Schedule = (frame) => {
  if (typeof requestAnimationFrame === 'undefined') {
    const timer = setTimeout(() => frame(Date.now()), 16);
    return () => clearTimeout(timer);
  }
  const id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
};

const clock = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

/**
 * Runs a glide; the returned function stops it (without `onDone`). Starts on the next frame.
 *
 * @public `test/mocks/glide.ts` stands in for it in the component tests.
 */
export function glide(
  options: GlideOptions,
  schedule: Schedule = requestFrame,
  now = clock,
): () => void {
  const easing = options.easing ?? LEAVE_CURVE;
  let elapsed = 0;
  let last = now();
  let drawn = 0;
  let stop: (() => void) | undefined;
  let stopped = false;
  const frame = (time: number) => {
    if (stopped) return;
    elapsed = glideStep(elapsed, last, time);
    last = time;
    const t = options.duration > 0 ? Math.min(1, elapsed / options.duration) : 1;
    const wanted = easing(t);
    drawn = options.distance === undefined ? wanted : cappedShare(drawn, wanted, options.distance);
    options.onFrame(drawn);
    if (t >= 1 && drawn >= 1) {
      options.onDone?.();
      return;
    }
    stop = schedule(frame);
  };
  stop = schedule(frame);
  return () => {
    stopped = true;
    stop?.();
  };
}
