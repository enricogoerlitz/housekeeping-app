import { describe, expect, it } from 'vitest';

import {
  claimsTabSwipe,
  scrollKeepsTabSwipe,
  neighbourTab,
  tabSwipe,
  tabSwipeOffset,
  tabSwipePreviewStep,
  tabSwipeSettle,
  tabSwipeStep,
  tabSwipeTouchAction,
  TAB_SWIPE_EDGE,
  TAB_SWIPE_RUBBER_MAX,
} from './tab-swipe';

const middle = { index: 1, count: 3, width: 390 };
const first = { index: 0, count: 3, width: 390 };
const last = { index: 2, count: 3, width: 390 };

describe('swipe between view tabs (spec 0029, REQ-003)', () => {
  it('AC-009: a swipe to the left over a fifth of the width goes to the next tab', () => {
    expect(tabSwipeStep(-80, 0, middle)).toBe(1);
    expect(tabSwipeStep(80, 0, middle)).toBe(-1);
  });

  it('AC-009: a short fast flick is enough, against its own move it is not', () => {
    expect(tabSwipeStep(-20, -0.6, middle)).toBe(1);
    expect(tabSwipeStep(20, 0.6, middle)).toBe(-1);
    expect(tabSwipeStep(-60, 0.6, middle)).toBe(0);
  });

  it('AC-012: a short slow release stays on the tab', () => {
    expect(tabSwipeStep(-60, -0.1, middle)).toBe(0);
    expect(tabSwipeStep(0, 0, middle)).toBe(0);
  });

  it('AC-009: the threshold is a fifth of the width, at least 48 pt', () => {
    expect(tabSwipeStep(-77, 0, middle)).toBe(0);
    expect(tabSwipeStep(-78, 0, middle)).toBe(1);
    expect(tabSwipeStep(-47, 0, { ...middle, width: 200 })).toBe(0);
    expect(tabSwipeStep(-48, 0, { ...middle, width: 200 })).toBe(1);
  });

  it('AC-011: no tab before the first or after the last', () => {
    expect(tabSwipeStep(200, 1, first)).toBe(0);
    expect(tabSwipeStep(-200, -1, last)).toBe(0);
    expect(tabSwipeStep(-200, -1, first)).toBe(1);
  });

  it('AC-009: the content follows the finger 1:1 towards a neighbour', () => {
    expect(tabSwipeOffset(-120, middle)).toBe(-120);
    expect(tabSwipeOffset(120, middle)).toBe(120);
    expect(tabSwipeOffset(-120, first)).toBe(-120);
  });

  it('AC-011: at the first and last tab it gives a quarter, at most 64 pt', () => {
    expect(tabSwipeOffset(100, first)).toBe(25);
    expect(tabSwipeOffset(-100, last)).toBe(-25);
    expect(tabSwipeOffset(1000, first)).toBe(TAB_SWIPE_RUBBER_MAX);
    expect(TAB_SWIPE_RUBBER_MAX).toBe(64);
  });

  it('AC-012: only a clearly sideways move away from the screen edges is taken', () => {
    // The start is where the finger is now minus the way so far (moveX - dx).
    expect(claimsTabSwipe({ dx: 14, dy: 3, moveX: 214 }, 390)).toBe(true);
    expect(claimsTabSwipe({ dx: 14, dy: 10, moveX: 214 }, 390)).toBe(false);
    expect(claimsTabSwipe({ dx: 5, dy: 0, moveX: 205 }, 390)).toBe(false);
    expect(TAB_SWIPE_EDGE).toBe(20);
    expect(claimsTabSwipe({ dx: 30, dy: 0, moveX: 49 }, 390)).toBe(false);
    expect(claimsTabSwipe({ dx: -30, dy: 0, moveX: 341 }, 390)).toBe(false);
    expect(claimsTabSwipe({ dx: -30, dy: 0, moveX: 340 }, 390)).toBe(true);
  });

  it('AC-023 (0030): the start comes from the move, not from x0, which PanResponder sets only on grant', () => {
    // Before the grant PanResponder reports x0 = 0; a swipe from the middle must still be taken.
    const beforeGrant = { dx: -25, dy: 0, moveX: 275, x0: 0 };
    expect(claimsTabSwipe(beforeGrant, 390)).toBe(true);
  });

  it('AC-023 (0030): a scroll that starts on a diagonal start leaves the move to the tab swipe', () => {
    // 45 degrees for the first pixels (iOS already scrolls with pan-y), then sideways.
    expect(scrollKeepsTabSwipe({ dx: -14, dy: -12, moveX: 286 }, 390)).toBe(true);
    expect(claimsTabSwipe({ dx: -30, dy: -14, moveX: 270 }, 390)).toBe(true);
    // Too short to tell yet.
    expect(scrollKeepsTabSwipe({ dx: 0, dy: -8, moveX: 300 }, 390)).toBe(true);
  });

  it('AC-025 (0030): a mostly vertical move or one from the edge stays with the scroll', () => {
    expect(scrollKeepsTabSwipe({ dx: -4, dy: -12, moveX: 296 }, 390)).toBe(false);
    expect(scrollKeepsTabSwipe({ dx: 3, dy: 20, moveX: 203 }, 390)).toBe(false);
    expect(scrollKeepsTabSwipe({ dx: -12, dy: -12, moveX: 288 }, 390)).toBe(false);
    expect(scrollKeepsTabSwipe({ dx: -14, dy: -12, moveX: 0 }, 390)).toBe(false);
  });

  it('neighbourTab picks the tab a step away and nothing past the ends', () => {
    const options = [{ value: 'a' }, { value: 'b' }, { value: 'c' }] as const;
    expect(neighbourTab(options, 'a', 1)).toBe('b');
    expect(neighbourTab(options, 'c', -1)).toBe('b');
    expect(neighbourTab(options, 'c', 1)).toBeUndefined();
    expect(neighbourTab(options, 'a', -1)).toBeUndefined();
    expect(neighbourTab(options, 'x', 1)).toBeUndefined();
    // Quick swipes on a view that is a page of its own (spec 0034, Nachtrag 04.12.2026).
    expect(neighbourTab(options, 'a', 2)).toBe('c');
    expect(neighbourTab(options, 'b', 2)).toBeUndefined();
  });

  it('AC-009: a step reports the neighbouring tab like a tap on it', () => {
    const chosen: string[] = [];
    const options = [{ value: 'anstehend' }, { value: 'alle' }, { value: 'verlauf' }];
    const swipe = tabSwipe(options, 'anstehend', (next) => chosen.push(next));
    expect(swipe).toMatchObject({ index: 0, count: 3 });
    swipe.onStep(1);
    swipe.onStep(-1);
    expect(chosen).toEqual(['alle']);
  });
});

describe('the tab swipe reaches iOS (spec 0030, REQ-007)', () => {
  it('AC-023, AC-024: the scroll area of a page with a tab swipe pans only vertically on the web', () => {
    expect(tabSwipeTouchAction(true, 'web')).toEqual({ touchAction: 'pan-y' });
  });

  it('AC-025: without a tab swipe, or natively, nothing changes', () => {
    expect(tabSwipeTouchAction(false, 'web')).toBeNull();
    expect(tabSwipeTouchAction(true, 'ios')).toBeNull();
  });
});

describe('the neighbour tab beside the content (spec 0034, REQ-007)', () => {
  it('AC-015: the content moved to the left shows the next tab, to the right the previous one', () => {
    expect(tabSwipePreviewStep(-195, middle)).toBe(1);
    expect(tabSwipePreviewStep(195, middle)).toBe(-1);
  });

  it('AC-015: nothing beside the content at rest or past the first and last tab', () => {
    expect(tabSwipePreviewStep(0, middle)).toBeUndefined();
    expect(tabSwipePreviewStep(40, first)).toBeUndefined();
    expect(tabSwipePreviewStep(-40, last)).toBeUndefined();
  });

  it('AC-016: a release short of the threshold goes back to 0, past it a whole width on', () => {
    expect(tabSwipeSettle(0, 390)).toBe(0);
    expect(tabSwipeSettle(1, 390)).toBe(-390);
    expect(tabSwipeSettle(-1, 390)).toBe(390);
  });

  it('AC-015: the swipe of a row of tabs renders the neighbour a step away, none past the ends', () => {
    const options = [{ value: 'a' }, { value: 'b' }];
    const preview = (value: string) => `Vorschau ${value}`;
    const swipe = tabSwipe(options, 'a', () => undefined, preview);
    expect(swipe.preview?.(1)).toBe('Vorschau b');
    expect(swipe.preview?.(-1)).toBeUndefined();
    expect(tabSwipe(options, 'a', () => undefined).preview).toBeUndefined();
  });
});
