import { describe, expect, it } from 'vitest';

import { keyboardRevealScrollTop, sheetOnKeyboard } from './keyboard-reveal';

// The page's scroll area from 100 px (below the header) to the bottom of the window; the keyboard
// leaves 0–464 px visible.
const base = {
  area: { top: 100, bottom: 844 },
  visible: { top: 0, bottom: 464 },
  scrollTop: 500,
  maxScrollTop: 2000,
};
const field = (top: number, height = 44) => ({ top, bottom: top + height });

describe('keyboardRevealScrollTop (spec 0044, REQ-004)', () => {
  it('AC-011: a field under the keyboard comes into the upper third of the visible part', () => {
    // 100 + 16 + (332 − 44) / 3 = 212: the field moves up by 488 px.
    expect(keyboardRevealScrollTop({ ...base, field: field(700) })).toBe(500 + 700 - 212);
  });

  it('AC-012: a field fully visible with its margin stays where it is', () => {
    expect(keyboardRevealScrollTop({ ...base, field: field(300) })).toBeNull();
    expect(keyboardRevealScrollTop({ ...base, field: field(116) })).toBeNull();
  });

  it('AC-013: a field half under the keyboard bar comes into the upper third too', () => {
    expect(keyboardRevealScrollTop({ ...base, field: field(430) })).toBe(500 + 430 - 212);
  });

  it('AC-013: a field hidden under the header comes down into the upper third', () => {
    expect(keyboardRevealScrollTop({ ...base, field: field(60) })).toBe(500 + 60 - 212);
  });

  it('AC-014: a field taller than the visible part starts 16 px below its top', () => {
    expect(keyboardRevealScrollTop({ ...base, field: field(600, 400) })).toBe(500 + 600 - 116);
  });

  it('AC-015: never past the end of the area, never above 0', () => {
    expect(keyboardRevealScrollTop({ ...base, maxScrollTop: 600, field: field(700) })).toBe(600);
    expect(keyboardRevealScrollTop({ ...base, scrollTop: 40, field: field(60) })).toBe(0);
  });

  it('AC-015: an area that cannot move any further is left alone', () => {
    expect(
      keyboardRevealScrollTop({ ...base, scrollTop: 600, maxScrollTop: 600, field: field(700) }),
    ).toBeNull();
  });

  it('AC-018: a window on the keyboard: its own area bounds the visible part', () => {
    // Window content from 300 to 450 px, keyboard from 464 px: the field below goes to the top
    // third of 316–434.
    const sheet = { ...base, area: { top: 300, bottom: 450 }, scrollTop: 0, maxScrollTop: 300 };
    expect(keyboardRevealScrollTop({ ...sheet, field: field(470) })).toBe(
      Math.round(470 - (316 + 74 / 3)),
    );
  });

  it('no visible part at all (area behind the keyboard): nothing to do', () => {
    expect(
      keyboardRevealScrollTop({ ...base, area: { top: 500, bottom: 844 }, field: field(700) }),
    ).toBeNull();
  });

  describe('the next field peeks in, so iOS lets ˅ reach it (iPhone click-through)', () => {
    // Visible part 116–448 (with margins). iOS offers ˅ only to a next field that is in view.
    it('a visible field whose next field is hidden moves up until the next one shows 44 px', () => {
      // Field at 300, next at 500: the next one's first 44 px end at 544, 96 px too low.
      expect(keyboardRevealScrollTop({ ...base, field: field(300), next: field(500) })).toBe(
        500 + 96,
      );
    });

    it('a field coming into the upper third goes higher when the next one would stay hidden', () => {
      // Upper third alone puts the field at 212 and the next (200 px below) at 412, 8 px short.
      expect(keyboardRevealScrollTop({ ...base, field: field(700), next: field(900) })).toBe(
        500 + 900 + 44 - 448,
      );
    });

    it('a next field too far below to show along with the field is left out', () => {
      expect(keyboardRevealScrollTop({ ...base, field: field(300), next: field(900) })).toBeNull();
      expect(keyboardRevealScrollTop({ ...base, field: field(700), next: field(1100) })).toBe(
        500 + 700 - 212,
      );
    });

    it('a next field already in view changes nothing', () => {
      expect(keyboardRevealScrollTop({ ...base, field: field(200), next: field(300) })).toBeNull();
      // Upper third as before.
      expect(keyboardRevealScrollTop({ ...base, field: field(700), next: field(760) })).toBe(
        500 + 700 - 212,
      );
    });
  });

  describe('spec 0091: the previous field peeks in too, so iOS lets ˄ reach it (U-42)', () => {
    it('AC-012: a field at the top of the visible part comes down until the previous one shows its last 44 px', () => {
      // Previous 40–120: its last 44 px start at 76, 40 px above the visible part (116).
      expect(keyboardRevealScrollTop({ ...base, field: field(130), previous: field(40, 80) })).toBe(
        500 - 40,
      );
    });

    it('AC-012: a field coming into the upper third keeps the previous one in view as it is', () => {
      expect(
        keyboardRevealScrollTop({ ...base, field: field(700), previous: field(600, 80) }),
      ).toBe(500 + 700 - 212);
    });

    it('AC-013: the field itself comes first when the previous one does not fit with it', () => {
      // A field 300 high needs to move at least 452 px to be in view; the previous one would
      // allow 430: it is left out, the field comes into the upper third as without it.
      expect(
        keyboardRevealScrollTop({ ...base, field: field(600, 300), previous: field(500, 90) }),
      ).toBe(Math.round(500 + 600 - (116 + 32 / 3)));
    });

    it('AC-013: a previous field far above is left out, the field comes into the upper third', () => {
      expect(
        keyboardRevealScrollTop({ ...base, field: field(900), previous: field(200, 44) }),
      ).toBe(500 + 900 - 212);
    });

    it('AC-013: the next field comes before the previous one', () => {
      expect(
        keyboardRevealScrollTop({
          ...base,
          field: field(300),
          next: field(520),
          previous: field(150, 100),
        }),
      ).toBe(500 + 116);
    });
  });
});

describe('keyboardRevealScrollTop when the cursor switches fields (spec 0184, REQ-003)', () => {
  it('AC-006 (F10-01): a field showing whole stays, whatever its neighbours want', () => {
    const switched = { ...base, field: field(300), next: field(500), stays: true };
    expect(keyboardRevealScrollTop(switched)).toBeNull();
    // Without `stays` the next field would be made to peek in.
    expect(keyboardRevealScrollTop({ ...switched, stays: false })).not.toBeNull();
  });

  it('AC-007 (F10-01): a hidden field still comes into view', () => {
    expect(keyboardRevealScrollTop({ ...base, field: field(700), stays: true })).toBe(
      500 + 700 - 212,
    );
  });
});

describe('keyboardRevealScrollTop on a page (spec 0182, REQ-004)', () => {
  it('AC-012: a field showing whole above the keyboard stays, also in the margin (F9-06)', () => {
    expect(keyboardRevealScrollTop({ ...base, page: true, field: field(420) })).toBeNull();
    // In a window the margin still counts.
    expect(keyboardRevealScrollTop({ ...base, field: field(420) })).toBe(500 + 420 - 212);
  });

  it('AC-012: a field under the keyboard still comes into the upper third', () => {
    expect(keyboardRevealScrollTop({ ...base, page: true, field: field(430) })).toBe(
      500 + 430 - 212,
    );
  });
});

describe('sheetOnKeyboard (spec 0073, AC-032)', () => {
  it('AC-032: a window 600 high at the bottom of an 896 screen goes to the top gap on a 560 visible area', () => {
    // The window stands 296–896; the keyboard leaves 0–560 visible; the top gap is 60.
    expect(sheetOnKeyboard({ top: 296, bottom: 896 }, 560, 60)).toEqual({
      lift: -236,
      bottomShift: -336,
    });
  });

  it('AC-032: a small window keeps its height and only rides on the keyboard', () => {
    expect(sheetOnKeyboard({ top: 696, bottom: 896 }, 560, 60)).toEqual({
      lift: -336,
      bottomShift: -336,
    });
  });

  it('AC-032: "Notiz" of "Reise eintragen" is above the keyboard once the window stands: no scroll first', () => {
    const shift = sheetOnKeyboard({ top: 140, bottom: 896 }, 560, 60);
    const field = { top: 527 + shift.lift, bottom: 577 + shift.lift };
    const area = { top: 200 + shift.lift, bottom: 896 + shift.bottomShift };
    expect(
      keyboardRevealScrollTop({
        field,
        area,
        visible: { top: 0, bottom: 560 },
        scrollTop: 0,
        maxScrollTop: 400,
      }),
    ).toBeNull();
  });
});
