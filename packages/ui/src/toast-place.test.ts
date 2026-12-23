import { describe, expect, it } from 'vitest';

import {
  keptFree,
  keyboardToastBottom,
  keyboardToastEdge,
  toastBottom,
  toastCovers,
  keptToastPlace,
  toastEdge,
} from './toast-place';

// A phone 844 high; the toast 48 high stands 95 above the bottom edge (tab bar and gap).
const base = { bottom: 95, windowHeight: 844, toastHeight: 48, gap: 12 };

describe('toastBottom (spec 0033, REQ-009)', () => {
  it('AC-025: buttons right above the tab bar: the toast stands above them', () => {
    // "Einplanen" and "Auf die Liste" from 717 to 763.
    expect(toastBottom({ ...base, obstacles: [{ top: 717, bottom: 763 }] })).toBe(844 - 717 + 12);
  });

  it('buttons elsewhere on the screen: the toast keeps its place', () => {
    expect(toastBottom({ ...base, obstacles: [{ top: 200, bottom: 246 }] })).toBe(95);
    expect(toastBottom({ ...base, obstacles: [] })).toBe(95);
  });

  it('spec 0227, AC-010: a field just below its place (the agent’s) keeps the gap to it', () => {
    expect(toastBottom({ ...base, obstacles: [{ top: 755, bottom: 811 }] })).toBe(844 - 755 + 12);
    expect(toastBottom({ ...base, obstacles: [{ top: 761, bottom: 811 }] })).toBe(95);
  });

  it('buttons scrolled out below the screen do not move it', () => {
    expect(toastBottom({ ...base, obstacles: [{ top: 900, bottom: 946 }] })).toBe(95);
  });

  it('of several obstacles in its way, it clears the highest', () => {
    expect(
      toastBottom({
        ...base,
        obstacles: [
          { top: 717, bottom: 763 },
          { top: 660, bottom: 706 },
        ],
      }),
    ).toBe(844 - 660 + 12);
  });

  it('never leaves the upper half of the screen to clear an obstacle', () => {
    expect(toastBottom({ ...base, obstacles: [{ top: 100, bottom: 760 }] })).toBe(95);
  });
});

describe('toastEdge (spec 0033, REQ-009, decision 12)', () => {
  // A phone 390 × 844; "Foto gespeichert" is 140 wide and stands centred (125–265).
  const spot = { windowWidth: 390, windowHeight: 844, toastWidth: 140, toastHeight: 48 };

  it('AC-025: on the rating stars above "Kochen" the toast moves to the top', () => {
    // The place above the buttons (bottom 295) covers the stars at 520–530 across the width.
    expect(
      toastEdge({
        ...spot,
        bottom: 295,
        top: 8,
        pressable: [{ top: 510, bottom: 540, left: 20, right: 370 }],
      }),
    ).toEqual({ top: 8 });
  });

  it('nothing to press under it: it keeps its place at the bottom', () => {
    expect(
      toastEdge({
        ...spot,
        bottom: 95,
        top: 8,
        pressable: [{ top: 510, bottom: 540, left: 20, right: 370 }],
      }),
    ).toEqual({ bottom: 95 });
  });

  it('a button beside it, not under it, does not move it', () => {
    expect(
      toastEdge({
        ...spot,
        bottom: 95,
        top: 8,
        pressable: [{ top: 710, bottom: 750, left: 20, right: 110 }],
      }),
    ).toEqual({ bottom: 95 });
  });

  // Replaces "the top is taken as well: it stays at the bottom" (spec 0033, decision 12).
  it('spec 0183, AC-006: the top is taken as well: right below the buttons of the head, on neither (F9-13; replaces spec 0180, AC-015 "the top edge")', () => {
    expect(
      toastEdge({
        ...spot,
        bottom: 95,
        top: 8,
        pressable: [
          { top: 710, bottom: 750, left: 0, right: 390 },
          // "‹ Verwalten" and "+" of the head.
          { top: 10, bottom: 50, left: 0, right: 140 },
          { top: 10, bottom: 50, left: 330, right: 390 },
        ],
      }),
    ).toEqual({ top: 58 });
  });

  it('spec 0183, AC-006: below the head the next free place, never below the middle; else the top edge as before', () => {
    const head = { top: 10, bottom: 50, left: 0, right: 390 };
    const bottomRow = { top: 710, bottom: 750, left: 0, right: 390 };
    // A search field right under the head: below that one.
    expect(
      toastEdge({
        ...spot,
        bottom: 95,
        top: 8,
        pressable: [bottomRow, head, { top: 60, bottom: 100, left: 20, right: 370 }],
      }),
    ).toEqual({ top: 108 });
    // Rows one after another down past the middle: nothing free, the top edge (spec 0180).
    const rows = Array.from({ length: 16 }, (_, index) => ({
      top: 50 + index * 50,
      bottom: 100 + index * 50,
      left: 0,
      right: 390,
    }));
    expect(toastEdge({ ...spot, bottom: 95, top: 8, pressable: [head, ...rows] })).toEqual({
      top: 8,
    });
  });

  it('spec 0184, AC-012: nothing free below the head: at the top edge beside its buttons, over the title, never on a button (F10-04)', () => {
    // "Erleben": title on the left, "+", grid and avatar on the right; tabs, search and cards below.
    const buttons = { top: 10, bottom: 54, left: 255, right: 390 };
    const rows = [60, 110, 160, 210, 260].map((top) => ({
      top,
      bottom: top + 44,
      left: 0,
      right: 390,
    }));
    const bottomRow = { top: 710, bottom: 750, left: 0, right: 390 };
    const pressable = [bottomRow, buttons, ...rows];
    const wide = { ...spot, toastWidth: 200 };
    expect(toastEdge({ ...wide, bottom: 95, top: 8, pressable })).toEqual({
      top: 8,
      align: 'start',
    });
    expect(toastCovers({ ...wide, pressable }, 8, 'start')).toBe(false);
    // A back button on the left instead: at the right.
    const back = { top: 10, bottom: 54, left: 0, right: 140 };
    expect(
      toastEdge({ ...wide, bottom: 95, top: 8, pressable: [bottomRow, back, ...rows] }),
    ).toEqual({
      top: 8,
      align: 'end',
    });
    // Buttons on both sides and no room between them: centred at the top edge as before.
    expect(
      toastEdge({ ...wide, bottom: 95, top: 8, pressable: [bottomRow, back, buttons, ...rows] }),
    ).toEqual({ top: 8 });
  });

  it('spec 0183, AC-006: never in a gap between rows further down, they scroll away under it (E9-04)', () => {
    const head = { top: 10, bottom: 50, left: 0, right: 390 };
    const chips = { top: 60, bottom: 100, left: 0, right: 390 };
    // Rows from 110 on, a section heading free between 250 and 320, then rows again.
    const rows = [110, 160, 210, 320, 370, 420, 470, 520, 570, 620, 670, 720].map((top) => ({
      top,
      bottom: top + 40,
      left: 0,
      right: 390,
    }));
    expect(toastEdge({ ...spot, bottom: 95, top: 8, pressable: [head, chips, ...rows] })).toEqual({
      top: 8,
    });
  });
});

describe('keyboardToastBottom: the toast with the keyboard open (iPhone click-through)', () => {
  // Window 714 high, keyboard covers the lower 330, the toast is 48 high.
  const open = { windowHeight: 714, inset: 330, toastHeight: 48 };

  it('stands 12 above the keyboard when nothing with the cursor is there', () => {
    expect(keyboardToastBottom({ ...open })).toBe(342);
    expect(keyboardToastBottom({ ...open, field: { top: 100, bottom: 150 } })).toBe(342);
  });

  it('a field with the cursor right above the keyboard ("Was fehlt?") stays free: the toast goes above it', () => {
    // Field 324–374 (layout coordinates): the toast ends 8 above it, at 316.
    expect(keyboardToastBottom({ ...open, field: { top: 324, bottom: 374 } })).toBe(714 - 316);
  });

  it('no room above the field: on the keyboard as before', () => {
    expect(keyboardToastBottom({ ...open, field: { top: 30, bottom: 380 } })).toBe(342);
  });
});

describe('keptFree: the field with the bar it stands in (spec 0075, AC-058)', () => {
  it('the agent field with "Nachricht bearbeiten" above it: the whole bar stays free', () => {
    const field = { top: 324, bottom: 374 };
    expect(keptFree(field, [{ top: 260, bottom: 380 }])).toEqual({ top: 260, bottom: 374 });
    expect(
      keyboardToastBottom({
        windowHeight: 714,
        inset: 330,
        toastHeight: 48,
        field: keptFree(field, [{ top: 260, bottom: 380 }]),
      }),
    ).toBe(714 - 252);
  });

  it('a bar elsewhere, or none, leaves the field as it is', () => {
    const field = { top: 324, bottom: 374 };
    expect(keptFree(field, [{ top: 100, bottom: 150 }])).toEqual(field);
    expect(keptFree(field, [])).toEqual(field);
    expect(keptFree(undefined, [{ top: 260, bottom: 380 }])).toBeUndefined();
  });
});

describe('keyboardToastEdge: never on the next control with the keyboard open (spec 0178, REQ-006)', () => {
  // Window 714 high and 390 wide, keyboard covers the lower 330, the toast 48 high and 300 wide.
  const open = {
    windowWidth: 390,
    windowHeight: 714,
    inset: 330,
    toastWidth: 300,
    toastHeight: 48,
    top: 55,
  };

  it('AC-010: the day chips of "Verschieben" right above the keyboard: the toast goes to the top', () => {
    // The field "Woran erinnern?" higher up, the chips from 330 to 370; above the keyboard the
    // toast would stand from 324 to 372.
    const field = { top: 160, bottom: 210 };
    expect(
      keyboardToastEdge({
        ...open,
        field,
        pressable: [
          { ...field, left: 20, right: 370 },
          { top: 330, bottom: 370, left: 20, right: 120 },
        ],
      }),
    ).toEqual({ top: 55 });
  });

  it('AC-012: the stepper of the row above "Was fehlt?", rows above it too: the toast goes to the top', () => {
    // "Was fehlt?" 324–374, the "−" of "Zucchini" 280–316, the row "Bananen" 230–270.
    const field = { top: 324, bottom: 374 };
    expect(
      keyboardToastEdge({
        ...open,
        field,
        pressable: [
          { ...field, left: 20, right: 370 },
          { top: 280, bottom: 316, left: 280, right: 316 },
          { top: 230, bottom: 270, left: 0, right: 390 },
        ],
      }),
    ).toEqual({ top: 55 });
  });

  it('nothing to press in its way: above the keyboard or the field as before', () => {
    expect(keyboardToastEdge({ ...open, pressable: [] })).toEqual({ bottom: 342 });
    const field = { top: 324, bottom: 374 };
    expect(
      keyboardToastEdge({ ...open, field, pressable: [{ ...field, left: 20, right: 370 }] }),
    ).toEqual({ bottom: 714 - 316 });
  });

  it('spec 0183, AC-006: the buttons of the head at the top: right below them, above the keyboard', () => {
    expect(
      keyboardToastEdge({
        ...open,
        pressable: [
          { top: 55, bottom: 95, left: 0, right: 390 },
          { top: 330, bottom: 370, left: 20, right: 120 },
        ],
      }),
    ).toEqual({ top: 103 });
  });

  it('controls up to the top too (a list of rows): the top edge, far from where one types', () => {
    expect(
      keyboardToastEdge({ ...open, pressable: [{ top: 0, bottom: 714, left: 0, right: 390 }] }),
    ).toEqual({ top: 55 });
  });
});

describe('keptToastPlace: a toast stays where it appeared (spec 0183, REQ-005, E9-04)', () => {
  it('AC-005: shown at the top with the keyboard open, it stays there when the keyboard goes', () => {
    const atTop = { id: 3, keyboard: true, place: { top: 55 } };
    expect(keptToastPlace(atTop, { id: 3, keyboard: false, place: { bottom: 95 } })).toEqual({
      top: 55,
    });
    expect(keptToastPlace(atTop, { id: 3, keyboard: true, place: { top: 103 } })).toEqual({
      top: 103,
    });
  });

  it('AC-005: a place that covers something once the keyboard and the window are gone is placed anew (F9-13)', () => {
    const atTop = { id: 3, keyboard: true, place: { top: 55 } };
    // "Bereich anlegen" closed: the head's "‹ Verwalten" and "+" are under the place now.
    const head = { windowWidth: 390, toastWidth: 300, toastHeight: 48 };
    const pressable = [{ top: 80, bottom: 110, left: 0, right: 60 }];
    expect(toastCovers({ ...head, pressable }, 55)).toBe(true);
    expect(toastCovers({ ...head, pressable }, 120)).toBe(false);
    const covered = (top: number) => toastCovers({ ...head, pressable }, top);
    expect(
      keptToastPlace(atTop, { id: 3, keyboard: false, place: { bottom: 95 } }, covered),
    ).toEqual({ bottom: 95 });
  });

  it('a new toast, the same keyboard or a toast at the bottom take their own place', () => {
    const atTop = { id: 3, keyboard: true, place: { top: 55 } };
    expect(keptToastPlace(atTop, { id: 4, keyboard: false, place: { bottom: 95 } })).toEqual({
      bottom: 95,
    });
    expect(keptToastPlace(undefined, { id: 4, keyboard: false, place: { bottom: 95 } })).toEqual({
      bottom: 95,
    });
    expect(
      keptToastPlace(
        { id: 3, keyboard: true, place: { bottom: 342 } },
        { id: 3, keyboard: false, place: { bottom: 95 } },
      ),
    ).toEqual({ bottom: 95 });
  });
});
