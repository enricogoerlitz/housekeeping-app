import { describe, expect, it } from 'vitest';

import {
  cutStillNeeded,
  fittedFontSize,
  titleBalance,
  hyphenHang,
  naturalTitleWidth,
  titleOnOwnLine,
  wordOverflows,
} from './title-fit';

describe('fittedFontSize (spec 0076: the date beside "+", bell, ⊞ and avatar)', () => {
  it('a title that fits keeps its size', () => {
    expect(fittedFontSize({ size: 30, room: 180, text: 150 })).toBe(30);
  });
  it('a wider one shrinks to the room, in whole pixels down', () => {
    expect(fittedFontSize({ size: 30, room: 150, text: 185 })).toBe(24);
  });
  it('never below two thirds; unmeasured it stays', () => {
    expect(fittedFontSize({ size: 30, room: 40, text: 185 })).toBe(20);
    expect(fittedFontSize({ size: 30, room: 0, text: 185 })).toBe(30);
    expect(fittedFontSize({ size: 30, room: 150, text: 0 })).toBe(30);
  });
});

describe('titleOnOwnLine (review 0003: "Einplan…" and "Q…" beside long actions on phones)', () => {
  it('a title that fits between the actions stays in their row', () => {
    // 390 wide, 12 padding each side, gaps of 8: "Abbrechen" 80, "Speichern" 80 → 198 for the title.
    expect(titleOnOwnLine({ row: 390, padding: 24, gap: 8, actions: [80, 80], title: 120 })).toBe(
      false,
    );
  });

  it('a title that would be cut moves to its own line', () => {
    expect(titleOnOwnLine({ row: 390, padding: 24, gap: 8, actions: [80, 230], title: 90 })).toBe(
      true,
    );
  });

  it('I-04 (review 0004): a title that would fit only to the rounded pixel moves too', () => {
    // 402 wide: "Weiter bearbeiten" 115.47 and "Verwerfen" 66.44 are laid out as 115 and 66, so
    // the row seemed to leave 181 for "Änderungen verwerfen?" (180.77 → 181); really it had 180.09.
    expect(titleOnOwnLine({ row: 402, padding: 24, gap: 8, actions: [115, 66], title: 181 })).toBe(
      true,
    );
    expect(titleOnOwnLine({ row: 402, padding: 24, gap: 8, actions: [115, 66], title: 178 })).toBe(
      false,
    );
  });

  it('spec 0183, AC-007 (F9-14): a centred title that fits only beside the buttons stays in the row, off centre (replaces spec 0167, AC-022: "then below")', () => {
    // "Abbrechen" 70 and "Eintragen · 1 Packstück" 150 leave 126 beside them; centred over the
    // window "Reise eintragen" (120) would have only 46. The head keeps one line.
    const bar = { row: 402, padding: 32, gap: 12, actions: [70, 150], title: 120 };
    expect(titleOnOwnLine(bar)).toBe(false);
    expect(titleOnOwnLine({ ...bar, actions: [70, 80], title: 100 })).toBe(false);
    // Not even beside them: below.
    expect(titleOnOwnLine({ ...bar, title: 125 })).toBe(true);
  });

  it('spec 0183, AC-007: the title is moved towards the middle only as far as its room allows', () => {
    const bar = { row: 402, padding: 32, gap: 12, actions: [70, 150] as const, title: 120 };
    // 80 apart, but only 4 to spare beside the title (and its rounding pixels).
    expect(titleBalance(bar)).toEqual({ left: 4, right: 0 });
    expect(titleBalance({ ...bar, title: 40 })).toEqual({ left: 80, right: 0 });
    expect(titleBalance({ ...bar, actions: [150, 70], title: 40 })).toEqual({ left: 0, right: 80 });
    expect(titleBalance({ ...bar, title: 200 })).toEqual({ left: 0, right: 0 });
    // Before anything is measured: as far apart as the buttons.
    expect(titleBalance({ ...bar, row: 0, title: 0 })).toEqual({ left: 80, right: 0 });
  });

  it('nothing is decided before the row and the title are measured', () => {
    expect(titleOnOwnLine({ row: 0, padding: 24, gap: 8, actions: [80, 80], title: 500 })).toBe(
      false,
    );
    expect(titleOnOwnLine({ row: 390, padding: 24, gap: 8, actions: [80, 80], title: 0 })).toBe(
      false,
    );
  });
});

describe('naturalTitleWidth (iPhone click-through, I-19)', () => {
  it("measures the text itself, not its box: on its own line the box is the row's width", () => {
    // The title "Lasagne" on its own line: the box (and scrollWidth) is 360 wide, the text 76.
    const node = { scrollWidth: 360, textWidth: () => 76 };
    expect(naturalTitleWidth(node)).toBe(76);
  });

  it('without a text measure (native) it falls back to scrollWidth', () => {
    expect(naturalTitleWidth({ scrollWidth: 120 })).toBe(120);
    expect(naturalTitleWidth(null)).toBe(0);
  });
});

describe('wordOverflows (spec 0057, REQ-004)', () => {
  it('AC-023: a word wider than the box overflows it', () => {
    expect(wordOverflows({ scrollWidth: 96, clientWidth: 80 })).toBe(true);
  });

  it('AC-021: words that fit, a rounding pixel and an unmeasured node do not', () => {
    expect(wordOverflows({ scrollWidth: 140, clientWidth: 140 })).toBe(false);
    expect(wordOverflows({ scrollWidth: 141, clientWidth: 140 })).toBe(false);
    expect(wordOverflows({ scrollWidth: 0, clientWidth: 0 })).toBe(false);
    expect(wordOverflows(null)).toBe(false);
  });

  it('N-18 (review 0004): a hyphen standing past the line within its slack does not count', () => {
    // "Kichererbsen-" 5 px wider than the line, 7 px of room for the hyphen.
    expect(wordOverflows({ scrollWidth: 106, clientWidth: 101 }, 8)).toBe(false);
    expect(wordOverflows({ scrollWidth: 120, clientWidth: 101 }, 8)).toBe(true);
  });
});

describe('hyphenHang (review 0004, N-18)', () => {
  it('leaves a hyphen of the font size room past the line, in whole pixels', () => {
    expect(hyphenHang(16)).toBe(7);
    expect(hyphenHang(13.5)).toBe(6);
  });
});

describe('cutStillNeeded (spec 0070, AC-051)', () => {
  // A stand-in for the canvas: 10 px per character.
  const measure = (text: string) => text.length * 10;

  it('AC-051: while the window is dragged a cut title stays cut as long as its longest word is wider than the line', () => {
    // "(Hohenschönhausen)" is 18 characters, 180 px.
    expect(cutStillNeeded('Eislaufen (Hohenschönhausen)', 150, measure)).toBe(true);
    expect(cutStillNeeded('Eislaufen (Hohenschönhausen)', 200, measure)).toBe(false);
  });

  it('AC-051: a hyphen is a place to break, so only the part up to it counts', () => {
    expect(cutStillNeeded('Kichererbsen-Eintopf', 140, measure)).toBe(false);
    expect(cutStillNeeded('Kichererbsen-Eintopf', 120, measure)).toBe(true);
  });

  it('spec 0220, AC-013 (A15-02): with room for a hanging hyphen only a piece ending in "-" may stand past the line', () => {
    // "Kichererbsen-" 130 px, "Hühnersuppchen" 140 px, a line of 125 px with 8 px for a hyphen.
    expect(cutStillNeeded('Kichererbsen-Eintopf', 125, measure, 1, 8)).toBe(false);
    expect(cutStillNeeded('Kalte Hühnersuppchen', 135, measure, 1, 8)).toBe(true);
    expect(cutStillNeeded('Kalte Hühnersuppchen', 140, measure, 1, 8)).toBe(false);
  });
});
