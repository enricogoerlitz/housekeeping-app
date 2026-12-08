import { describe, expect, it } from 'vitest';

import {
  BLUR_PX,
  blurShown,
  compactTitleAt,
  compactTitleShown,
  headShift,
  swapKeyframes,
  toolbarOffset,
  toolbarSnap,
} from './header-motion';

describe('headShift (spec 0086, REQ-002)', () => {
  it('AC-005: the big part follows the scroll 1:1 until it is under the bar', () => {
    expect(headShift(0, 60)).toBe(0);
    expect(headShift(1, 60)).toBe(1);
    expect(headShift(37, 60)).toBe(37);
    expect(headShift(60, 60)).toBe(60);
    expect(headShift(400, 60)).toBe(60);
  });

  it('AC-008 (0092): the bounce above the top (negative scroll) takes it down with the content', () => {
    expect(headShift(-40, 60)).toBe(-40);
    expect(headShift(-1, 0)).toBe(-1);
  });

  it('nothing to slide without a big part', () => {
    expect(headShift(200, 0)).toBe(0);
  });
});

describe('toolbarOffset (spec 0086, REQ-002; spec 0071)', () => {
  /** Scrolls through `ys` from the top and returns the toolbar offset at each step. */
  function walk(ys: number[], max = 60, toolbar = 50): number[] {
    let previous = 0;
    let last = 0;
    return ys.map((y) => {
      previous = toolbarOffset(previous, y - last, y, max, toolbar);
      last = y;
      return previous;
    });
  }

  it('AC-005: down from the top the toolbar moves exactly with the content until it is gone', () => {
    expect(walk([10, 40, 60, 90, 110, 300])).toEqual([10, 40, 60, 90, 110, 110]);
  });

  it('AC-006: scrolling up brings it back 1:1, never below its place under the big part', () => {
    expect(walk([300, 280, 250, 200, 40, 0])).toEqual([110, 90, 60, 60, 40, 0]);
  });

  it('never above the bar edge while the big part is still sliding', () => {
    expect(walk([30, 20])).toEqual([30, 20]);
  });

  it('a page without toolbar: only the big part’s shift', () => {
    expect(walk([30, 300], 60, 0)).toEqual([30, 60]);
  });

  it('AC-008 (0092): the bounce above the top takes it down with the content and back', () => {
    expect(walk([20, 0, -15, -40, -10, 0, 5])).toEqual([20, 0, -15, -40, -10, 0, 5]);
  });
});

describe('toolbarSnap (spec 0092, REQ-005, REQ-008)', () => {
  // Big part 60 high, already under the bar (head 60); toolbar 90 high; scrolled 400 of 2000.
  it('AC-011: last scrolled up, a toolbar partly out comes out whole', () => {
    expect(toolbarSnap(90, 60, 90, 400, true, 2000)).toEqual({ toolbar: 60 });
    expect(toolbarSnap(100, 60, 90, 400, true, 2000)).toEqual({ toolbar: 60 });
  });

  it('AC-001 (0104): scrolled up only a little (less than half out), it goes back under the bar', () => {
    // 90 high, out by 10 and by 40 of 90: a finger that rests and twitches, no wish to see it.
    expect(toolbarSnap(140, 60, 90, 400, true, 2000)).toEqual({ toolbar: 150 });
    expect(toolbarSnap(110, 60, 90, 400, true, 2000)).toEqual({ toolbar: 150 });
    // Out by half or more: it comes out whole.
    expect(toolbarSnap(105, 60, 90, 400, true, 2000)).toEqual({ toolbar: 60 });
  });

  it('AC-002 (0104): near the top a little scroll up still brings it out, no empty room', () => {
    expect(toolbarSnap(140, 60, 90, 140, true, 2000)).toEqual({ toolbar: 60 });
  });

  it('AC-012: last scrolled down, it goes under the bar whole', () => {
    expect(toolbarSnap(70, 60, 90, 400, false, 2000)).toEqual({ toolbar: 150 });
    expect(toolbarSnap(120, 60, 90, 400, false, 2000)).toEqual({ toolbar: 150 });
  });

  it('AC-017: scrolled down near the top, the page scrolls on until the toolbar is gone, nothing comes back', () => {
    expect(toolbarSnap(120, 60, 90, 120, false, 2000)).toEqual({ scroll: 150 });
    expect(toolbarSnap(70, 60, 90, 70, false, 2000)).toEqual({ scroll: 150 });
  });

  it('AC-018: a page too short to scroll that far keeps still', () => {
    expect(toolbarSnap(120, 60, 90, 120, false, 140)).toBeUndefined();
  });

  it('AC-013: whole, gone, at the top, during the bounce or without a toolbar it stays', () => {
    for (const up of [true, false]) {
      expect(toolbarSnap(60, 60, 90, 400, up, 2000)).toBeUndefined();
      expect(toolbarSnap(150, 60, 90, 400, up, 2000)).toBeUndefined();
      expect(toolbarSnap(0, 0, 90, 0, up, 2000)).toBeUndefined();
      expect(toolbarSnap(30, 30, 90, 30, up, 2000)).toBeUndefined();
      expect(toolbarSnap(-20, -20, 90, -20, up, 2000)).toBeUndefined();
      expect(toolbarSnap(70, 60, 0, 400, up, 2000)).toBeUndefined();
    }
  });
});

describe('compactTitleShown (spec 0086, REQ-003)', () => {
  it('AC-007: the small title comes once most of the big title is under the bar', () => {
    const at = compactTitleAt(8, 40);
    expect(at).toBe(36);
    expect(compactTitleShown(0, at)).toBe(false);
    expect(compactTitleShown(35, at)).toBe(false);
    expect(compactTitleShown(36, at)).toBe(true);
    expect(compactTitleShown(90, at)).toBe(true);
  });

  it('AC-008: back at the top it goes again', () => {
    expect(compactTitleShown(20, compactTitleAt(8, 40))).toBe(false);
  });

  it('never without a measured big title', () => {
    expect(compactTitleShown(500, undefined)).toBe(false);
  });
});

describe('blurShown (spec 0086, REQ-003)', () => {
  it('AC-007: shown is sharp and opaque, hidden blurred and transparent', () => {
    expect(blurShown(true, false)).toMatchObject({ opacity: 1, filter: 'blur(0px)' });
    expect(blurShown(false, false)).toMatchObject({ opacity: 0, filter: `blur(${BLUR_PX}px)` });
  });

  it('AC-009: reduced motion only fades, without blur', () => {
    expect(blurShown(false, true)).toMatchObject({ opacity: 0 });
    expect(blurShown(false, true).filter).toBeUndefined();
    expect(
      String((blurShown(false, true) as Record<string, unknown>).transitionProperty),
    ).not.toContain('filter');
  });
});

describe('swapKeyframes (spec 0086, REQ-004)', () => {
  it('AC-010: the old value blurs out, the new one comes in sharp', () => {
    const { out, in: enter } = swapKeyframes(false);
    expect(out.from).toMatchObject({ opacity: 1, filter: 'blur(0px)' });
    expect(out.to).toMatchObject({ opacity: 0, filter: `blur(${BLUR_PX}px)` });
    expect(enter.from).toMatchObject({ opacity: 0, filter: `blur(${BLUR_PX}px)` });
    expect(enter.to).toMatchObject({ opacity: 1, filter: 'blur(0px)' });
  });

  it('reduced motion: a plain crossfade', () => {
    const { out, in: enter } = swapKeyframes(true);
    expect(JSON.stringify([out, enter])).not.toContain('blur');
    expect(enter.to).toMatchObject({ opacity: 1 });
  });
});
