import { describe, expect, it } from 'vitest';

import { parseRhythm, rhythmText } from './agent-rhythm';

describe('spec 0069 REQ-006: the rhythm in words', () => {
  it('AC-010: every rhythm reads and writes back the same', () => {
    for (const text of [
      'wöchentlich Mo, Do',
      'alle 2 Wochen Sa',
      'monatlich am 15.',
      'alle 3 Monate',
      'alle 10 Tage',
      'einmalig am 2026-12-10',
      'einmalig',
      'bei Bedarf',
    ])
      expect(rhythmText(parseRhythm(text)), text).toBe(text);
  });

  it('whole weekday names count too; nonsense, out of range and other data give nothing', () => {
    expect(parseRhythm('wöchentlich samstags und Montag')).toEqual({
      type: 'weekly',
      every: 1,
      weekdays: [1, 6],
    });
    for (const text of ['', 'jährlich', 'wöchentlich', 'wöchentlich Xy', 'monatlich am 32.'])
      expect(parseRhythm(text), text).toBeUndefined();
    for (const text of ['alle 0 Tage', 'alle 999 Tage', 'alle 99 Wochen Mo', 'alle 99 Monate'])
      expect(parseRhythm(text), text).toBeUndefined();
    expect(rhythmText(null)).toBeNull();
    expect(rhythmText({ type: 'yearly' })).toBeNull();
  });
});
