import { describe, expect, it } from 'vitest';

import { layoutKeyboard, restingHeight, type LayoutRest } from './layout-keyboard';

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

  it('AC-021, spec 0207 AC-005: the page high again ends it, also with the cursor still in the field', () => {
    expect(
      run([
        { width: 412, height: 839, typing: false },
        { width: 412, height: 539, typing: true },
        { width: 412, height: 839, typing: true },
        { width: 412, height: 839, typing: false },
      ]),
    ).toEqual([false, true, false, false]);
  });

  it('spec 0207, AC-005 (A13-01): the cursor leaving for a button keeps it while the page is still low; the keyboard going ends it', () => {
    // Chrome gives a tapped button the focus on `mousedown`: the tab bar came back before the
    // click, the field rose by 62 px and the click missed "+", a suggestion or the basket.
    expect(
      run([
        { width: 412, height: 839, typing: false },
        { width: 412, height: 539, typing: true },
        { width: 412, height: 539, typing: false },
        { width: 412, height: 539, typing: true },
        { width: 412, height: 839, typing: false },
      ]),
    ).toEqual([false, true, true, true, false]);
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

// Spec 0202, REQ-001 (A12-01, T12-01): the height a page is laid out by leaves the keyboard out.
function rest(readings: { width: number; height: number; typing: boolean }[]): number[] {
  let at: LayoutRest | undefined;
  return readings.map((reading) => {
    at = restingHeight(at, reading);
    return at.height;
  });
}

describe('restingHeight', () => {
  it('AC-001: the keyboard making the page lower while typing keeps the height at rest', () => {
    expect(
      rest([
        { width: 360, height: 740, typing: false },
        { width: 360, height: 740, typing: true },
        { width: 360, height: 440, typing: true },
      ]),
    ).toEqual([740, 740, 740]);
  });

  it('AC-003: a window made lower with no field typed in counts at once (200 % zoom)', () => {
    expect(
      rest([
        { width: 1280, height: 800, typing: false },
        { width: 640, height: 400, typing: false },
        { width: 640, height: 380, typing: false },
      ]),
    ).toEqual([800, 400, 380]);
  });

  it('another width while typing starts anew', () => {
    expect(
      rest([
        { width: 360, height: 740, typing: false },
        { width: 740, height: 300, typing: true },
      ]),
    ).toEqual([740, 300]);
  });
});
