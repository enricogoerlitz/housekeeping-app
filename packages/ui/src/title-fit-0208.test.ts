import { describe, expect, it } from 'vitest';

import { firstLineWords, titleLines } from './title-fit';

// A stand-in for the canvas: 10 px per character.
const measure = (text: string) => text.length * 10;

describe('titleLines (spec 0208, REQ-003, D13-01)', () => {
  it('AC-005: the word that does not fit ends the title on the next line, none after it', () => {
    expect(titleLines('Eislaufen (Hohenschönhausen)', 120, measure, 1, 4)).toEqual({
      lead: 'Eislaufen',
      rest: '(Hohenschönhausen)',
    });
  });

  it('AC-006: no line starts with the rest of a word', () => {
    expect(titleLines('Fenster Wohnzimmer', 80, measure, 1, 4)).toEqual({
      lead: 'Fenster',
      rest: 'Wohnzimmer',
    });
    expect(titleLines('R12L Staubsaugen', 80, measure, 1, 4)).toEqual({
      lead: 'R12L',
      rest: 'Staubsaugen',
    });
    expect(titleLines('Müll rausbringen · 19:00', 80, measure, 1, 4)).toEqual({
      lead: 'Müll',
      rest: 'rausbringen · 19:00',
    });
  });

  it('AC-006: words that fit fill several lines before the cut', () => {
    expect(titleLines('Reste vom Eislaufen (Hohenschönhausen)', 100, measure, 1, 4)).toEqual({
      lead: 'Reste vom\nEislaufen',
      rest: '(Hohenschönhausen)',
    });
  });

  it('AC-007: a hyphen is a place to break, so a title that fits that way needs no cut', () => {
    expect(titleLines('Reste von Mango-Curry', 100, measure, 1, 4)).toBeUndefined();
  });

  it('AC-008: with two lines the second takes the rest, as spec 0205 AC-023 wanted', () => {
    expect(titleLines('Eislaufen (Hohenschönhausen) am See', 120, measure, 1, 2)).toEqual({
      lead: 'Eislaufen',
      rest: '(Hohenschönhausen) am See',
    });
    expect(firstLineWords('Eislaufen (Hohenschönhausen)', 120, measure)).toEqual({
      lead: 'Eislaufen',
      rest: '(Hohenschönhausen)',
    });
  });

  it('AC-008: the lines run out before the wide word: the last line takes the rest', () => {
    expect(titleLines('Ab in den Park mit Hohenschönhausen', 70, measure, 1, 3)).toEqual({
      lead: 'Ab in\nden',
      rest: 'Park mit Hohenschönhausen',
    });
  });

  it('AC-008 (spec 0205 AC-024): the first word too wide gives no lines', () => {
    expect(titleLines('Kichererbsensuppe mit Brot', 80, measure, 1, 4)).toBeUndefined();
  });
});
