// Stand-in for src/swipe-glide.ts in the component tests: like the Reanimated stand-in, a glide
// jumps to its end and reports it finished, or with `heldAnimations.on` only on
// `finishAnimations()` (swipe-glide.test.ts tests the real one in Node).
import type { GlidePart, GlidePath, SwipeGlide } from '../../src/swipe-glide';
import { heldAnimations } from './reanimated';

export { easedPath, pathKeyframes, springPath, webElement } from '../../src/swipe-glide';

/** Every glide started, with what moves along, for tests that check it. */
export const swipeGlides: { path: GlidePath; parts: GlidePart[] }[] = [];

export function createSwipeGlide(place: (value: number) => void): SwipeGlide {
  let current: object | undefined;
  return {
    begin: () => undefined,
    stop: () => {
      current = undefined;
    },
    run: (path, parts, onDone, onBegun) => {
      swipeGlides.push({ path, parts: [...parts] });
      const mine = {};
      current = mine;
      place(path.at(path.duration));
      onBegun?.();
      const done = (finished?: boolean) => {
        if (finished && current === mine) onDone();
      };
      if (heldAnimations.on) heldAnimations.pending.push(done);
      else done(true);
    },
  };
}
