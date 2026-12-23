import { describe, expect, it } from 'vitest';

import { bottomInset, HOME_BAR_GAP, tabBarGap } from './bottom-inset';

describe('gap above the home bar (spec 0029, REQ-002)', () => {
  it('AC-005: with a home bar everything at the bottom stands 8 pt above the safe area', () => {
    expect(HOME_BAR_GAP).toBe(8);
    expect(bottomInset(34)).toBe(42);
  });

  it('AC-008: without a home bar (safe area 0) nothing moves', () => {
    expect(bottomInset(0)).toBe(0);
  });

  it('AC-007: a sheet keeps its own minimum without a home bar', () => {
    expect(bottomInset(0, 12)).toBe(12);
    expect(bottomInset(34, 12)).toBe(42);
  });
});

describe('tabBarGap (spec 0227, REQ-001)', () => {
  it('AC-004: right above the home bar of an iPhone, 12 pt from an edge without a safe area, clear of all of Android’s', () => {
    expect(tabBarGap(34, true)).toBe(21);
    expect(tabBarGap(0, false)).toBe(12);
    // In landscape the home bar is thinner.
    expect(tabBarGap(21, true)).toBe(12);
    expect(tabBarGap(24, false)).toBe(24);
    expect(tabBarGap(48, false)).toBe(48);
  });
});
