// Stand-in for src/glide.ts in the component tests: like the Reanimated stand-in, a glide jumps to
// its end and reports it finished, or with `heldAnimations.on` only on `finishAnimations()`.
import type { GlideOptions } from '../../src/glide';
import { heldAnimations } from './reanimated';

export {
  ARRIVE_CURVE,
  cappedShare,
  GLIDE_MAX_STEP_MS,
  LEAVE_CURVE,
  MAX_FRAME_MOVE,
  cubicBezier,
  glideStep,
} from '../../src/glide';

/** Every glide started, for tests that check its length. */
export const glides: { duration: number; distance?: number }[] = [];
/** The curve of every glide started, for tests that check how it begins. */
export const glideCurves: ((t: number) => number)[] = [];

export function glide(options: GlideOptions): () => void {
  glides.push(
    options.distance === undefined
      ? { duration: options.duration }
      : { duration: options.duration, distance: options.distance },
  );
  if (options.easing) glideCurves.push(options.easing);
  let stopped = false;
  options.onFrame(1);
  const done = (finished?: boolean) => {
    if (finished && !stopped) options.onDone?.();
  };
  if (heldAnimations.on) heldAnimations.pending.push(done);
  else done(true);
  return () => {
    stopped = true;
  };
}
