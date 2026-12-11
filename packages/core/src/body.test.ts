import { describe, expect, it } from 'vitest';

import {
  BODY_FAT_LIMITS,
  checkBirthYear,
  checkNumber,
  estimatedMaxPulse,
  formatDecimal,
  hasProfileValues,
  HEIGHT_LIMITS,
  isExperience,
  isSex,
  MAX_PULSE_LIMITS,
  maxPulseText,
  parseDecimal,
  profileSummary,
  RESTING_PULSE_LIMITS,
  restingPulseText,
  WAIST_LIMITS,
  weightChangeText,
  weightEntryText,
  weightHistory,
  weightLine,
  WEIGHT_LIMITS,
  type BodyProfile,
  type WeightEntry,
} from './body';

const profile = (patch: Partial<BodyProfile> = {}): BodyProfile => ({
  id: 'p1',
  memberId: 'enrico',
  weightReminder: true,
  ...patch,
});

const entry = (id: string, date: string, weightKg: number, patch: Partial<WeightEntry> = {}) => ({
  id,
  memberId: 'enrico',
  date,
  weightKg,
  ...patch,
});

describe('numbers with a decimal comma (Entscheidung 6)', () => {
  it('reads a comma or a point and formats without a trailing ",0"', () => {
    expect(parseDecimal('82,4')).toBe(82.4);
    expect(parseDecimal(' 82.4 ')).toBe(82.4);
    expect(parseDecimal('83')).toBe(83);
    expect(parseDecimal('abc')).toBeUndefined();
    expect(parseDecimal('-3')).toBeUndefined();
    expect(formatDecimal(83)).toBe('83');
    expect(formatDecimal(81.9)).toBe('81,9');
    expect(formatDecimal(181.5)).toBe('181,5');
  });

  it('AC-012: the weight must be 20 to 300 kg with at most one decimal', () => {
    expect(checkNumber('82,4', WEIGHT_LIMITS)).toEqual({ value: 82.4 });
    expect(checkNumber('', WEIGHT_LIMITS)).toEqual({ value: undefined });
    expect(checkNumber('19', WEIGHT_LIMITS).error).toBe('Zwischen 20 und 300 kg');
    expect(checkNumber('301', WEIGHT_LIMITS).error).toBe('Zwischen 20 und 300 kg');
    expect(checkNumber('82,45', WEIGHT_LIMITS).error).toBe('Höchstens eine Nachkommastelle');
    expect(checkNumber('abc', WEIGHT_LIMITS).error).toBe('Keine Zahl');
    expect(checkNumber('20', WEIGHT_LIMITS)).toEqual({ value: 20 });
    expect(checkNumber('300', WEIGHT_LIMITS)).toEqual({ value: 300 });
  });

  it('AC-012: body fat 3 to 60 %, waist 40 to 200 cm', () => {
    expect(checkNumber('70', BODY_FAT_LIMITS).error).toBe('Zwischen 3 und 60 %');
    expect(checkNumber('18', BODY_FAT_LIMITS)).toEqual({ value: 18 });
    expect(checkNumber('30', WAIST_LIMITS).error).toBe('Zwischen 40 und 200 cm');
    expect(checkNumber('92,5', WAIST_LIMITS)).toEqual({ value: 92.5 });
  });

  it('AC-004: height 100 to 250 cm, pulses as whole numbers in their ranges', () => {
    expect(checkNumber('90', HEIGHT_LIMITS).error).toBe('Zwischen 100 und 250 cm');
    expect(checkNumber('181,5', HEIGHT_LIMITS)).toEqual({ value: 181.5 });
    expect(checkNumber('10', RESTING_PULSE_LIMITS).error).toBe('Zwischen 25 und 120');
    expect(checkNumber('55,5', RESTING_PULSE_LIMITS).error).toBe('Ohne Nachkommastelle');
    expect(checkNumber('250', MAX_PULSE_LIMITS).error).toBe('Zwischen 100 und 230');
    expect(checkNumber('192', MAX_PULSE_LIMITS)).toEqual({ value: 192 });
  });

  it('AC-004: the birth year is four digits from 1900 to this year', () => {
    expect(checkBirthYear('1993', '2026-12-11')).toEqual({ value: 1993 });
    expect(checkBirthYear('', '2026-12-11')).toEqual({ value: undefined });
    expect(checkBirthYear('2030', '2026-12-11').error).toBe('Zwischen 1900 und 2026');
    expect(checkBirthYear('1899', '2026-12-11').error).toBe('Zwischen 1900 und 2026');
    expect(checkBirthYear('93', '2026-12-11').error).toBe('Jahr wie 1996');
    expect(checkBirthYear('2026', '2026-12-11')).toEqual({ value: 2026 });
  });

  it('knows the keys of sex and experience', () => {
    expect(isSex('male')).toBe(true);
    expect(isSex('x')).toBe(false);
    expect(isExperience('advanced')).toBe(true);
    expect(isExperience('pro')).toBe(false);
  });
});

describe('the profile (REQ-001, REQ-002)', () => {
  it('AC-001: sums up what is entered', () => {
    expect(
      profileSummary(
        profile({ heightCm: 181.5, birthYear: 1993, sex: 'male', experience: 'intermediate' }),
      ),
    ).toBe('181,5 cm · Jahrgang 1993 · männlich · Fortgeschritten');
    expect(profileSummary(profile({ sex: 'female' }))).toBe('weiblich');
    expect(profileSummary(undefined)).toBe('');
  });

  it('AC-006: estimates the max pulse after Tanaka from the birth year', () => {
    expect(estimatedMaxPulse(1993, '2026-12-11')).toBe(185);
    expect(maxPulseText(profile({ birthYear: 1993 }), '2026-12-11')).toBe(
      'Maximalpuls ≈ 185 (geschätzt)',
    );
  });

  it('AC-007: an entered max pulse goes first, without "geschätzt"', () => {
    expect(maxPulseText(profile({ birthYear: 1993, maxPulse: 192 }), '2026-12-11')).toBe(
      'Maximalpuls 192',
    );
  });

  it('AC-008: without birth year and max pulse there is none', () => {
    expect(estimatedMaxPulse(undefined, '2026-12-11')).toBeUndefined();
    expect(maxPulseText(profile(), '2026-12-11')).toBeUndefined();
    expect(maxPulseText(undefined, '2026-12-11')).toBeUndefined();
  });

  it('Entscheidung 15: a profile with only the switch counts as empty', () => {
    expect(hasProfileValues(profile())).toBe(false);
    expect(hasProfileValues(profile({ weightReminder: false }))).toBe(false);
    expect(hasProfileValues(profile({ restingPulse: 55 }))).toBe(true);
    expect(hasProfileValues(undefined)).toBe(false);
    expect(restingPulseText(profile({ restingPulse: 55 }))).toBe('Ruhepuls 55');
    expect(restingPulseText(profile())).toBeUndefined();
  });
});

describe('the weight history (REQ-003, REQ-004)', () => {
  const entries: WeightEntry[] = [
    entry('w3', '2026-12-05', 81.9),
    entry('w1', '2026-10-01', 83),
    entry('n1', '2026-11-20', 61, { memberId: 'nadja' }),
    entry('w2', '2026-11-05', 82.4, { bodyFatPct: 18 }),
    entry('old', '2026-09-01', 70, { memberId: null }),
  ];

  it('AC-015: one person, oldest first, with the change against the previous entry', () => {
    const history = weightHistory(entries, 'enrico');
    expect(history.map((each) => each.id)).toEqual(['w1', 'w2', 'w3']);
    expect(weightChangeText(history)).toBe('−0,5 kg seit 5.11.');
  });

  it('AC-015: a gain and no change', () => {
    expect(weightChangeText([entry('a', '2026-11-01', 80), entry('b', '2026-12-01', 81)])).toBe(
      '+1 kg seit 1.11.',
    );
    expect(weightChangeText([entry('a', '2026-11-01', 80), entry('b', '2026-12-01', 80)])).toBe(
      '±0 kg seit 1.11.',
    );
  });

  it('AC-016: a single entry has no change', () => {
    expect(weightChangeText([entry('a', '2026-11-01', 80)])).toBeUndefined();
    expect(weightChangeText([])).toBeUndefined();
  });

  it('AC-029: the entries of former members are their own history', () => {
    expect(weightHistory(entries, null).map((each) => each.id)).toEqual(['old']);
  });

  it('Entscheidung 7: several entries of a day keep the order they were entered in', () => {
    const day = [
      entry('evening', '2026-12-01', 82, { createdAt: '2026-12-01T19:00:00Z' }),
      entry('morning', '2026-12-01', 81.5, { createdAt: '2026-12-01T07:00:00Z' }),
    ];
    expect(weightHistory(day, 'enrico').map((each) => each.id)).toEqual(['morning', 'evening']);
  });

  it('Entscheidung 16: the change compares with the last entry of an earlier day', () => {
    const history = [
      entry('a', '2026-11-01', 80),
      entry('b', '2026-12-11', 79.5),
      entry('c', '2026-12-11', 78.4),
    ];
    expect(weightChangeText(history)).toBe('−1,6 kg seit 1.11.');
    expect(
      weightChangeText([entry('a', '2026-12-11', 80), entry('b', '2026-12-11', 79)]),
    ).toBeUndefined();
  });

  it('Entscheidung 16: the line has one point per day, the last of that day', () => {
    const history = [
      entry('a', '2026-11-01', 80),
      entry('b', '2026-12-11', 79.5),
      entry('c', '2026-12-11', 78.4),
    ];
    expect(weightLine(history).map((each) => each.id)).toEqual(['a', 'c']);
    expect(weightLine([])).toEqual([]);
  });

  it('AC-009: an entry reads "82,4 kg · 18 % Körperfett · 92,5 cm Bauch"', () => {
    expect(weightEntryText(entry('a', '2026-12-01', 82.4, { bodyFatPct: 18, waistCm: 92.5 }))).toBe(
      '82,4 kg · 18 % Körperfett · 92,5 cm Bauch',
    );
    expect(weightEntryText(entry('a', '2026-12-01', 83))).toBe('83 kg');
  });
});
