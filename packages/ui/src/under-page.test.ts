import { describe, expect, it } from 'vitest';

import { underPage } from './under-page';

describe('a window under a page sliding over it (spec 0114, REQ-005, REQ-006)', () => {
  it('AC-006: at rest the whole window is seen', () => {
    expect(underPage(0, 390)).toEqual({ visible: 390, covered: false });
  });

  it('AC-006: half way the window is seen left of the page above, moved with its page', () => {
    // The page under moved 15 % of the width: the page above stands at the middle.
    const half = underPage(-58.5, 390);
    expect(half.covered).toBe(false);
    // 195 on the screen, 253.5 in the window's own coordinates (it moved 58.5 to the left).
    expect(half.visible).toBeCloseTo(253.5);
  });

  it('AC-006: the page above at the left edge covers it', () => {
    expect(underPage(-117, 390)).toEqual({ visible: 117, covered: true });
  });

  it('a page moved further than a third, or to the right, does not break it', () => {
    expect(underPage(-200, 390).covered).toBe(true);
    expect(underPage(-200, 390).visible).toBe(0);
    expect(underPage(20, 390)).toEqual({ visible: 390, covered: false });
  });
});
