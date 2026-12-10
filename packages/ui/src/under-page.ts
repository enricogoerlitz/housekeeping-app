// Spec 0114, REQ-005 and REQ-006 (V-07, V-08): a window whose page goes under a page sliding in
// (or comes back from under one sliding out) moves with its page and is seen only left of the page
// above. Pages move like iOS: the page above by the whole width, the page under it by a third
// (`forHorizontalIOS` in the stacks, `slidePageIn` and `slidePageCopyOut` between tabs), so where
// the page under stands tells where the edge of the page above is.

/** How far the page under moves while the page above moves the whole width. */
export const UNDER_SHARE = 0.3;

export interface UnderPage {
  /** The width of the window's layer seen, from its left edge (its own coordinates). */
  visible: number;
  /** The page above covers the screen: the window is out of sight. */
  covered: boolean;
}

/**
 * The window of a page moved by `shift` (≤ 0; 0 at rest) on a screen `width` wide: the page above
 * stands with its left edge at `width + shift / UNDER_SHARE`.
 */
export function underPage(shift: number, width: number): UnderPage {
  const moved = Math.min(0, shift);
  const edge = width + moved / UNDER_SHARE;
  return { visible: Math.max(0, edge - moved), covered: edge <= 0.5 };
}
