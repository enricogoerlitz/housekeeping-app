import { describe, expect, it } from 'vitest';

import { layoutKeyboard, type LayoutRest } from './layout-keyboard';

// Spec 0197, REQ-012 (A11-04): Android shrinks the page for its keyboard (interactive-widget
// resizes-content), so the visual viewport tells nothing; the page's own height does.

/** Feeds readings in order and returns whether the keyboard counts as up after each. */
function run(
  readings: { width: number; height: number; typing: boolean; coarse?: boolean }[],
): boolean[] {
  let rest: LayoutRest | undefined;
  return readings.map((reading) => {
    const next = layoutKeyboard(rest, { coarse: true, ...reading });
    rest = next.rest;
    return next.up;
  });
}

describe('layoutKeyboard', () => {
  it('AC-021: a field with the cursor and the page 300 px lower than at rest is a keyboard', () => {
    expect(
      run([
        { width: 412, height: 839, typing: false },
        { width: 412, height: 839, typing: true },
        { width: 412, height: 539, typing: true },
      ]),
    ).toEqual([false, false, true]);
  });

  it('AC-021: the cursor gone or the page high again ends it', () => {
    expect(
      run([
        { width: 412, height: 839, typing: false },
        { width: 412, height: 539, typing: true },
        { width: 412, height: 539, typing: false },
        { width: 412, height: 539, typing: true },
        { width: 412, height: 839, typing: true },
      ]),
    ).toEqual([false, true, false, true, false]);
  });

  it('AC-022: a lower page without a field, or one less than 150 px lower, is no keyboard', () => {
    expect(
      run([
        { width: 412, height: 839, typing: false },
        { width: 412, height: 539, typing: false },
      ]),
    ).toEqual([false, false]);
    expect(
      run([
        { width: 412, height: 839, typing: false },
        { width: 412, height: 700, typing: true },
      ]),
    ).toEqual([false, false]);
  });

  it('AC-022: turning the phone (another width) knows no rest yet: no keyboard', () => {
    expect(
      run([
        { width: 412, height: 839, typing: false },
        { width: 839, height: 300, typing: true },
      ]),
    ).toEqual([false, false]);
  });

  it('AC-022: a mouse never counts (a desktop window made lower while typing)', () => {
    expect(
      run([
        { width: 412, height: 839, typing: false, coarse: false },
        { width: 412, height: 400, typing: true, coarse: false },
      ]),
    ).toEqual([false, false]);
  });

  it('the address bar going while typing raises the rest, so the keyboard still counts', () => {
    expect(
      run([
        { width: 412, height: 783, typing: false },
        { width: 412, height: 839, typing: true },
        { width: 412, height: 539, typing: true },
      ]),
    ).toEqual([false, false, true]);
  });
});
