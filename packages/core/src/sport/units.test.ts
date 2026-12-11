import { describe, expect, it } from 'vitest';

import {
  formatDecimal,
  formatDuration,
  formatMeters,
  parseCount,
  parseDuration,
  parseMeters,
  parseWeight,
  weightError,
} from './units';

describe('weight (REQ-005)', () => {
  it('AC-021: reads a decimal comma, a point and spaces', () => {
    expect(parseWeight('77,5')).toBe(77.5);
    expect(parseWeight('77.5')).toBe(77.5);
    expect(parseWeight(' 80 ')).toBe(80);
    expect(parseWeight('1,25')).toBe(1.25);
    expect(parseWeight('0')).toBe(0);
  });

  it('AC-021: refuses more than two decimals, two separators, a sign, letters, above 1000', () => {
    for (const text of ['77,555', '7,7,5', '-5', '+5', 'abc', '', ',5', '5,', '1001', '1e2']) {
      expect(parseWeight(text), text).toBeUndefined();
    }
    expect(parseWeight('1000')).toBe(1000);
  });

  it('says why a weight is not taken', () => {
    expect(weightError('')).toBeUndefined();
    expect(weightError('abc')).toBe('Nur Zahlen, z. B. 77,5');
    expect(weightError('77,555')).toBe('Höchstens zwei Nachkommastellen');
    expect(weightError('1001')).toBe('Höchstens 1 000 kg');
    expect(weightError('77,5')).toBeUndefined();
  });

  it('AC-022: shows a comma and no trailing zeros', () => {
    expect(formatDecimal(77.5)).toBe('77,5');
    expect(formatDecimal(80)).toBe('80');
    expect(formatDecimal(1.25)).toBe('1,25');
    expect(formatDecimal(72.5)).toBe('72,5');
    // A sum of floats is shown rounded to two places.
    expect(formatDecimal(0.1 + 0.2)).toBe('0,3');
  });
});

describe('time (REQ-005)', () => {
  it('AC-023: reads m:ss, h:mm:ss and seconds', () => {
    expect(parseDuration('28:30')).toBe(1710);
    expect(parseDuration('1:28:30')).toBe(5310);
    expect(parseDuration('45')).toBe(45);
    expect(parseDuration(' 1:00 ')).toBe(60);
    expect(parseDuration('90:00')).toBe(5400);
    expect(parseDuration('0')).toBe(0);
  });

  it('AC-023: refuses seconds or minutes over 59 where a bigger unit follows, and over 24 h', () => {
    for (const text of [
      '1:75',
      '1:28:61',
      '1:60:00',
      '25:00:00',
      '1:2',
      'a:00',
      '',
      '1::00',
      '-5',
    ]) {
      expect(parseDuration(text), text).toBeUndefined();
    }
    expect(parseDuration('24:00:00')).toBe(86_400);
    expect(parseDuration('86401')).toBeUndefined();
  });

  it('AC-024: shows m:ss below an hour, h:mm:ss above', () => {
    expect(formatDuration(45)).toBe('0:45');
    expect(formatDuration(1710)).toBe('28:30');
    expect(formatDuration(5310)).toBe('1:28:30');
    expect(formatDuration(60)).toBe('1:00');
    expect(formatDuration(3600)).toBe('1:00:00');
  });
});

describe('counts and metres (REQ-005)', () => {
  it('reads whole repetitions 0 to 999', () => {
    expect(parseCount('8')).toBe(8);
    expect(parseCount(' 12 ')).toBe(12);
    expect(parseCount('999')).toBe(999);
    for (const text of ['-1', '1000', '8,5', 'acht', '']) {
      expect(parseCount(text), text).toBeUndefined();
    }
  });

  it('reads whole metres up to 100 000 and shows them with a thin space', () => {
    expect(parseMeters('2000')).toBe(2000);
    expect(parseMeters('2 000')).toBe(2000);
    expect(parseMeters('100001')).toBeUndefined();
    expect(parseMeters('20,5')).toBeUndefined();
    expect(formatMeters(2000)).toBe('2\u202f000 m');
    expect(formatMeters(500)).toBe('500 m');
  });
});
