import { describe, expect, it } from 'vitest';

import {
  hasExtraWeight,
  offersExtraWeight,
  readSetForm,
  setFormFields,
  setFormTexts,
} from './set-form';

describe('„Satz bearbeiten“ (REQ-004, REQ-005)', () => {
  it('REQ-004: the fields follow the Erfassungsart', () => {
    const keys = (logType: string) => setFormFields(logType).map((field) => field.key);
    expect(keys('weight_reps')).toEqual(['reps', 'weightKg']);
    expect(keys('time')).toEqual(['durationS']);
    expect(keys('distance_time')).toEqual(['distanceM', 'durationS']);
    expect(keys('attempts')).toEqual(['attempts']);
    // An Erfassungsart of a newer version shows like „Gewicht × Wdh.“ (Entscheidung 11).
    expect(keys('rounds')).toEqual(['reps', 'weightKg']);
  });

  it('AC-017: the texts of a set, read back into its values', () => {
    expect(setFormTexts({ reps: 8, weightKg: 77.5 }, 'weight_reps')).toEqual({
      reps: '8',
      weightKg: '77,5',
    });
    expect(readSetForm({ reps: '6', weightKg: '77,5' }, 'weight_reps')).toEqual({
      values: { reps: 6, weightKg: 77.5 },
      errors: {},
    });
  });

  it('AC-019: „1:00“ for a time set is one minute; a bare number is seconds', () => {
    expect(setFormTexts({ durationS: 60 }, 'time')).toEqual({ durationS: '1:00' });
    expect(readSetForm({ durationS: '1:00' }, 'time').values).toEqual({ durationS: 60 });
    expect(readSetForm({ durationS: '45' }, 'time').values).toEqual({ durationS: 45 });
    expect(setFormTexts(undefined, 'time')).toEqual({ durationS: '' });
  });

  it('AC-020: „abc“ or „1001“ kg and „-1“ Wdh. are refused with the reason', () => {
    expect(readSetForm({ reps: '8', weightKg: 'abc' }, 'weight_reps')).toEqual({
      values: undefined,
      errors: { weightKg: 'Nur Zahlen, z. B. 77,5' },
    });
    expect(readSetForm({ reps: '8', weightKg: '1001' }, 'weight_reps').errors).toEqual({
      weightKg: 'Höchstens 1 000 kg',
    });
    expect(readSetForm({ reps: '-1', weightKg: '80' }, 'weight_reps').errors).toEqual({
      reps: 'Eine ganze Zahl von 0 bis 999',
    });
  });

  it('REQ-004: a required field must be filled, an optional one may stay empty', () => {
    expect(readSetForm({ reps: '', weightKg: '80' }, 'weight_reps')).toEqual({
      values: undefined,
      errors: {},
      missing: 'Wdh. fehlt',
    });
    expect(readSetForm({ reps: '20', weightKg: '' }, 'reps', { extraWeight: true }).values).toEqual(
      { reps: 20 },
    );
    expect(readSetForm({ distanceM: '2 000', durationS: '' }, 'distance_time').values).toEqual({
      distanceM: 2000,
    });
    expect(readSetForm({ distanceM: '200000', durationS: '' }, 'distance_time').errors).toEqual({
      distanceM: 'Ganze Meter bis 100 000',
    });
    expect(readSetForm({ durationS: '1:75' }, 'time').errors).toEqual({
      durationS: 'Zeit wie 1:30 oder 1:28:30, bis 24 h',
    });
    expect(readSetForm({ attempts: '3' }, 'attempts').values).toEqual({ attempts: 3 });
  });
});

describe('Matte: Sätze ohne Gewicht (spec 0144, REQ-010)', () => {
  const keys = (logType: string, extraWeight?: boolean) =>
    setFormFields(logType, { extraWeight }).map((field) => field.key);

  it('AC-030: „Wiederholungen“ shows only „Wdh.“ until „Zusatzgewicht“ is asked for', () => {
    expect(keys('reps')).toEqual(['reps']);
    expect(offersExtraWeight('reps')).toBe(true);
    expect(keys('reps', true)).toEqual(['reps', 'weightKg']);
    expect(setFormFields('reps', { extraWeight: true })[1]).toMatchObject({
      label: 'kg (optional)',
      required: false,
    });
    expect(setFormTexts(undefined, 'reps')).toEqual({ reps: '' });
    // A typed weight without the field is not taken.
    expect(readSetForm({ reps: '20', weightKg: '10' }, 'reps').values).toEqual({ reps: 20 });
    expect(
      readSetForm({ reps: '20', weightKg: '10' }, 'reps', { extraWeight: true }).values,
    ).toEqual({ reps: 20, weightKg: 10 });
    // Only „Wiederholungen“ has the button; the others keep their fields.
    expect(offersExtraWeight('weight_reps')).toBe(false);
    expect(offersExtraWeight('time')).toBe(false);
    expect(keys('weight_reps')).toEqual(['reps', 'weightKg']);
  });

  it('AC-031: „Zeit“ shows only „Zeit“, and „45“ reads as 0:45', () => {
    expect(keys('time')).toEqual(['durationS']);
    expect(keys('time', true)).toEqual(['durationS']);
    const read = readSetForm({ durationS: '45' }, 'time');
    expect(read.values).toEqual({ durationS: 45 });
    expect(setFormTexts(read.values, 'time')).toEqual({ durationS: '0:45' });
  });

  it('AC-032: a set that already has a weight shows „kg (optional)“ with it', () => {
    expect(hasExtraWeight({ reps: 8, weightKg: 10 })).toBe(true);
    expect(hasExtraWeight({ reps: 8 })).toBe(false);
    expect(hasExtraWeight(undefined)).toBe(false);
    expect(setFormTexts({ reps: 8, weightKg: 10 }, 'reps')).toEqual({ reps: '8', weightKg: '10' });
  });
});
