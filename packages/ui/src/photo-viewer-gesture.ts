// The swipe that closes the full-screen photo (spec 0036, REQ-009): pure, so it is tested in Node.

/** Share of the screen height a slow swipe down must travel to close. */
const CLOSE_SHARE = 0.2;
/** A flick down this fast (points per ms) closes from any distance. */
const CLOSE_VELOCITY = 0.8;
/** Upwards the photo only gives a little, so it is clear that way closes nothing. */
const UP_RESISTANCE = 0.2;

/** Whether letting go after a drag of `dy` at speed `vy` closes the viewer. */
export function closesViewer(release: { dy: number; vy: number }, screenHeight: number): boolean {
  if (release.dy <= 0) return false;
  return release.dy > screenHeight * CLOSE_SHARE || release.vy > CLOSE_VELOCITY;
}

/** How far the photo moves for a drag of `dy`: 1:1 down, with resistance up. */
export function viewerDrag(dy: number): number {
  return dy >= 0 ? dy : dy * UP_RESISTANCE;
}

/** Share of the closing in which the photo has gone, and from which the dark stage starts to lift. */
const PHOTO_GONE_AT = 0.4;
const STAGE_LIFTS_AT = 0.4;

/**
 * How the viewer looks `t` (0..1) into closing (spec 0090, N-19): the photo fades first, over the
 * still dark stage; the stage lifts after it. Both at once laid the whole photo half see-through
 * over the page's own, differently cut photo.
 */
export function viewerClosingLook(t: number): { photo: number; stage: number } {
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return {
    photo: clamp(1 - t / PHOTO_GONE_AT),
    stage: clamp(1 - (t - STAGE_LIFTS_AT) / (1 - STAGE_LIFTS_AT)),
  };
}
