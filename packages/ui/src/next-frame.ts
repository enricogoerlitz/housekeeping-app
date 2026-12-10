/**
 * Starts `animation` at the next frame drawn, held at its start until then. The page is busy right
 * after a tap (it renders for the keyboard): started at once, the glide had run most of its time
 * unseen and the first frame showed it almost at its end, a jump (simulator, 05.12.). `frames`:
 * the frame drawn after that many, for a page Safari shows only a frame later (spec 0117).
 */
export function startNextFrame(animation: Animation, frames = 1): void {
  if (typeof requestAnimationFrame === 'undefined' || typeof animation.pause !== 'function') return;
  animation.pause();
  const wait = (left: number) =>
    requestAnimationFrame(() => {
      if (left > 1) wait(left - 1);
      else if (animation.playState === 'paused') animation.play();
    });
  wait(frames);
}
