import { describe, expect, it } from 'vitest';

import {
  BLUR_PX,
  blurShown,
  compactTitleAt,
  compactTitleShown,
  headShift,
  swapKeyframes,
  toolbarOffset,
} from './header-motion';

describe('headShift (spec 0086, REQ-002)', () => {
  it('AC-005: the big part follows the scroll 1:1 until it is under the bar', () => {
    expect(headShift(0, 60)).toBe(0);
    expect(headShift(1, 60)).toBe(1);
    expect(headShift(37, 60)).toBe(37);
    expect(headShift(60, 60)).toBe(60);
    expect(headShift(400, 60)).toBe(60);
  });

  it('AC-006: the bounce above the top (negative scroll) leaves it at rest', () => {
    expect(headShift(-40, 60)).toBe(0);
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
