import { describe, expect, it } from 'vitest';

import {
  expectedKeyboard,
  keyboardAround,
  keyboardSheetFrame,
  keyboardState,
  keyboardStep,
  NO_KEYBOARD,
  restingWhileTyping,
  sheetUnderQuestion,
  sheetWindowHeight,
} from './keyboard-state';

describe('keyboardState (spec 0032, REQ-001)', () => {
  it('AC-001: a visible area of 400 px of 844 px is an open keyboard 444 px high', () => {
    expect(keyboardState({ windowHeight: 844, visibleHeight: 400 })).toEqual({
      open: true,
      inset: 444,
      visibleHeight: 400,
    });
  });

  it('AC-002: the whole window visible is a closed keyboard', () => {
    expect(keyboardState({ windowHeight: 844, visibleHeight: 844 })).toEqual({
      open: false,
      inset: 0,
      visibleHeight: 844,
    });
  });

  it('AC-003: 100 px less (the browser bar) is no keyboard', () => {
    expect(keyboardState({ windowHeight: 844, visibleHeight: 744 }).open).toBe(false);
    expect(keyboardState({ windowHeight: 844, visibleHeight: 744 }).inset).toBe(0);
  });

  it('a zoomed page (visible area larger than the window) is no keyboard', () => {
    expect(keyboardState({ windowHeight: 844, visibleHeight: 900 }).open).toBe(false);
  });
});

describe('keyboardSheetFrame (spec 0032, REQ-002)', () => {
  it('AC-004: with the keyboard open the window fills the visible area below the top gap', () => {
    expect(keyboardSheetFrame({ height: 760, maxHeight: 760 }, 400, 12)).toEqual({
      height: 388,
      maxHeight: 388,
    });
    // A small window keeps its own height by content, only capped.
    expect(keyboardSheetFrame({ maxHeight: 422 }, 400, 12)).toEqual({ maxHeight: 388 });
  });
});

describe('keyboardState with the visible area moved (spec 0044, REQ-002)', () => {
  it('AC-008: moved down by 120 px, the keyboard starts at the bottom of the visible area', () => {
    expect(keyboardState({ windowHeight: 844, visibleHeight: 464, offsetTop: 120 })).toEqual({
      open: true,
      inset: 260,
      visibleHeight: 464,
    });
  });
});

describe('keyboardStep (spec 0044, REQ-002, decision 2)', () => {
  const open = (visibleHeight: number) => keyboardState({ windowHeight: 844, visibleHeight });

  it('AC-003: the keyboard coming is taken at once', () => {
    expect(keyboardStep(NO_KEYBOARD, open(464))).toBe('now');
  });

  it('AC-010: the keyboard going is taken at once', () => {
    expect(keyboardStep(open(464), open(844))).toBe('now');
  });

  it('AC-007: a new height of the open keyboard waits until it has settled', () => {
    expect(keyboardStep(open(464), open(420))).toBe('settle');
    expect(keyboardStep(NO_KEYBOARD, open(800))).toBe('settle');
  });

  it('AC-004: the measured keyboard replaces the expected one at once', () => {
    expect(keyboardStep(expectedKeyboard(844, 380), open(464))).toBe('now');
  });

  it('AC-004: while a keyboard is expected, a full viewport does not cancel it', () => {
    expect(keyboardStep(expectedKeyboard(844, 380), open(844))).toBe('keep');
  });

  it('AC-008: the open keyboard unchanged and only the visible area moved (Safari scrolling to a tapped field) waits longer (Durchklick 27.11.)', () => {
    const moved = keyboardState({ windowHeight: 844, visibleHeight: 464, offsetTop: 48 });
    expect(keyboardStep(open(464), moved)).toBe('drift');
  });

  it('AC-008: a reading the same as the keyboard taken changes nothing', () => {
    expect(keyboardStep(open(464), open(464))).toBe('same');
  });
});

describe('expectedKeyboard (spec 0044, REQ-002, decision 4)', () => {
  it('AC-004: the last measured height', () => {
    expect(expectedKeyboard(844, 380)).toEqual({
      open: true,
      inset: 380,
      visibleHeight: 464,
      expected: true,
    });
  });

  it('AC-005: without one, 45 % of the window', () => {
    expect(expectedKeyboard(844, undefined).inset).toBe(380);
    expect(expectedKeyboard(700, undefined).inset).toBe(315);
  });
});

describe('sheetWindowHeight (iPhone click-through, I-04)', () => {
  it('with the keyboard open a window is sized by the whole screen, not what the keyboard leaves', () => {
    // React Native Web reports the visible 443 px; the screen is 812 high.
    expect(sheetWindowHeight(443, { open: true, inset: 369, visibleHeight: 443 })).toBe(812);
  });

  it('without the keyboard the window height stays', () => {
    expect(sheetWindowHeight(812, NO_KEYBOARD)).toBe(812);
  });

  it('AC-010: the keyboard taken as gone before Safari reports it, a window is sized by the whole screen at once (B-03)', () => {
    // React Native Web still reports the 384 px the keyboard left; the layout is 714 high.
    expect(
      sheetWindowHeight(384, { open: false, inset: 0, visibleHeight: 714, leaving: true }),
    ).toBe(714);
  });
});

describe('sheetUnderQuestion (spec 0177, REQ-003)', () => {
  it('spec 0177, AC-004 (E7-07, F7-05): a window cut off by the keyboard grows down into its room, its top staying', () => {
    // 600 high at rest, 330 of it shown above a keyboard 354 high.
    expect(sheetUnderQuestion({ resting: 600, room: 330, inset: 354 })).toBe(270);
  });

  it('spec 0177, AC-004: a window taller than the whole room fills it down to the bottom', () => {
    expect(sheetUnderQuestion({ resting: 900, room: 330, inset: 354 })).toBe(354);
  });

  it('spec 0177, AC-004: a window that showed all of it, or one not measured yet, stays as it is', () => {
    expect(sheetUnderQuestion({ resting: 300, room: 330, inset: 354 })).toBe(0);
    expect(sheetUnderQuestion({ resting: undefined, room: 330, inset: 354 })).toBe(0);
  });
});

describe('keyboardAround (spec 0182, REQ-003)', () => {
  it('AC-010: open, coming or still going the keyboard is around; gone it is not', () => {
    expect(keyboardAround({ open: true, inset: 330, visibleHeight: 514 })).toBe(true);
    expect(keyboardAround({ open: true, inset: 330, visibleHeight: 514, expected: true })).toBe(
      true,
    );
    expect(keyboardAround({ open: false, inset: 0, visibleHeight: 844, leaving: true })).toBe(true);
    expect(keyboardAround(NO_KEYBOARD)).toBe(false);
    expect(keyboardAround({ open: false, inset: 0, visibleHeight: 844 })).toBe(false);
  });
});

describe('restingWhileTyping (spec 0212, REQ-006)', () => {
  it('AC-006 (T14-06): a window that never stood at rest is as high as its content would make it', () => {
    // 330 shown on the keyboard, 400 of its content hidden below, 12 above the home bar at rest.
    expect(restingWhileTyping({ height: 330, hidden: 400, bottom: 12, cap: 800 })).toBe(742);
  });

  it('AC-006: never higher than its frame lets it be at rest', () => {
    expect(restingWhileTyping({ height: 330, hidden: 900, bottom: 12, cap: 800 })).toBe(800);
  });

  it('AC-006: nothing hidden, it is as high as it is', () => {
    expect(restingWhileTyping({ height: 330, hidden: 0, bottom: 12, cap: 800 })).toBe(342);
    expect(restingWhileTyping({ height: 330, hidden: -4, bottom: 12, cap: 800 })).toBe(342);
  });
});
