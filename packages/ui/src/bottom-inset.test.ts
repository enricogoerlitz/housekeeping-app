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
  it('AC-004: the whole safe area, so it stands clear of the home bar; 12 pt without one', () => {
    expect(tabBarGap(34)).toBe(34);
    expect(tabBarGap(0)).toBe(12);
    // Android's gesture line and its three buttons.
    expect(tabBarGap(24)).toBe(24);
    expect(tabBarGap(48)).toBe(48);
  });
});
