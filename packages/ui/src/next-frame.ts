/**
 * Starts `animation` at the next frame drawn, held at its start until then. The page is busy right
 * after a tap (it renders for the keyboard): started at once, the glide had run most of its time
 * unseen and the first frame showed it almost at its end, a jump (simulator, 05.12.).
 */
export function startNextFrame(animation: Animation): void {
  if (typeof requestAnimationFrame === 'undefined' || typeof animation.pause !== 'function') return;
  animation.pause();
  requestAnimationFrame(() => {
    if (animation.playState === 'paused') animation.play();
  });
}
