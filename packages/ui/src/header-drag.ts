// Scrolling the page from its header on phones (spec 0092, REQ-002): the tabs and the toolbar lie
// over the scroll area, so a drag on them reaches no scroller. They hand a vertical drag to the
// page, and after the release the page glides on like a native scroll. Pure, so it is tested in
// Node; header-scroll.web.ts feeds in the touches.

/** Movement before a drag counts as one, so a tap stays a tap (px). */
const SLOP = 6;
/** Of the finger's way, only the last part tells its speed on release (ms). */
const VELOCITY_WINDOW_MS = 100;
/** A finger that stood still this long before lifting throws nothing (ms). */
const STILL_MS = 80;
/** iOS's normal deceleration: the speed left after one ms. */
const DECELERATION = 0.998;
/** Below this speed (px/ms) the glide has ended. */
export const GLIDE_STOP = 0.02;

/** Whether a move from where the finger went down scrolls the page, goes sideways, or not yet. */
export function dragAxis(dx: number, dy: number): 'vertical' | 'horizontal' | undefined {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return undefined;
  return Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal';
}

export interface DragSample {
  /** Time of the move, ms. */
  t: number;
  /** The finger's height on the screen, px. */
  y: number;
}

/** The finger's speed at `now` from its recent moves, px/ms (negative: upwards). */
export function releaseVelocity(samples: readonly DragSample[], now: number): number {
  const last = samples.at(-1);
  if (!last || now - last.t > STILL_MS) return 0;
  const recent = samples.filter((sample) => last.t - sample.t <= VELOCITY_WINDOW_MS);
  const first = recent[0];
  if (!first || last.t === first.t) return 0;
  return (last.y - first.y) / (last.t - first.t);
}

/** One step of the glide after a release: the speed left after `dt` ms and the way it covered. */
export function glide(velocity: number, dt: number): { velocity: number; distance: number } {
  const decay = DECELERATION ** dt;
  return {
    velocity: velocity * decay,
    distance: (velocity * (1 - decay)) / -Math.log(DECELERATION),
  };
}

/** How much of a pull past the top the page follows (iOS's rubber band constant). */
const RUBBER = 0.55;

/**
 * How far the page gives way when pulled `distance` past its top (spec 0092, REQ-011): Apple's
 * rubber band, less and less the further it goes, never as far as `dimension`.
 */
export function rubberBand(distance: number, dimension: number): number {
  if (distance <= 0) return 0;
  return (distance * dimension * RUBBER) / (dimension + RUBBER * distance);
}
