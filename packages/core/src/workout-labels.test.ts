import { describe, expect, it } from 'vitest';

import {
  durationMinutesError,
  partnerElsewhereText,
  workoutDeletedMessage,
  workoutExerciseNames,
  workoutMonthGroups,
  workoutNotSavedMessage,
  workoutPerson,
  workoutSubtitle,
  workoutTitle,
} from './workout-labels';
import type { SportType } from './sport-catalog';
import type { Workout } from './workouts';

const TODAY = '2026-12-09';

function workout(patch: Partial<Workout>): Workout {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    householdId: '00000000-0000-4000-8000-0000000000aa',
    memberId: '00000000-0000-4000-8000-0000000000e1',
    sportKey: 'strength',
    name: null,
    date: TODAY,
    status: 'done',
    durationS: 3480,
    note: null,
    capture: null,
    exercises: [],
    editedAt: '2026-12-09T18:00:00.000Z',
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    ...patch,
  };
}

describe('workout labels (spec 0111)', () => {
  it('AC-015: a row without name shows the sport and „Person · Tag · Dauer · „Notiz““', () => {
    const tennis = workout({
      sportKey: 'tennis',
      date: '2026-12-04',
      durationS: 90 * 60,
      note: 'Aufschlag üben',
    });
    expect(workoutTitle(tennis)).toBe('Tennis');
    expect(workoutSubtitle(tennis, 'Nadja', TODAY)).toBe(
      'Nadja · Fr 4.12. · 90 min · „Aufschlag üben“',
    );
  });

  it('AC-001: a named training shows its name; only the first line of the note', () => {
    const upper = workout({ name: 'Oberkörper', note: 'Schulter ok\nzweite Zeile' });
    expect(workoutTitle(upper)).toBe('Oberkörper');
    expect(workoutSubtitle(upper, 'Enrico', TODAY)).toBe('Enrico · heute · 58 min · „Schulter ok“');
  });

  it('AC-011: an unknown sport key is shown as „Sonstiges“', () => {
    expect(workoutTitle(workout({ sportKey: 'padel' }))).toBe('Sonstiges');
  });

  it('spec 0130, AC-001: the sport is named as in the household’s Sportarten', () => {
    const own: SportType[] = [
      {
        id: 'st',
        key: 'tennis',
        name: 'Tennis & Padel',
        icon: 'circle-dot',
        logForm: 'simple',
        sort: 1,
      },
    ];
    expect(workoutTitle(workout({ sportKey: 'tennis' }), own)).toBe('Tennis & Padel');
    expect(workoutTitle(workout({ sportKey: 'padel' }), own)).toBe('Sonstiges');
  });

  it('AC-037: a training without person names „Ehemaliges Mitglied“', () => {
    expect(workoutPerson(workout({ memberId: null }), {})).toBe('Ehemaliges Mitglied');
    expect(workoutPerson(workout({}), { '00000000-0000-4000-8000-0000000000e1': 'Enrico' })).toBe(
      'Enrico',
    );
  });

  it('a year other than today’s is part of the day', () => {
    expect(workoutSubtitle(workout({ date: '2025-12-30', durationS: 3600 }), 'Enrico', TODAY)).toBe(
      'Enrico · Di 30.12.2025 · 60 min',
    );
  });

  it('AC-014: groups by month, newest first, under „Dezember 2026“', () => {
    const groups = workoutMonthGroups([
      workout({ id: 'a', date: '2026-12-07' }),
      workout({ id: 'b', date: '2026-11-30' }),
      workout({ id: 'c', date: '2026-12-09' }),
    ]);
    expect(groups.map((group) => group.title)).toEqual(['Dezember 2026', 'November 2026']);
    expect(groups[0]?.workouts.map((item) => item.id)).toEqual(['c', 'a']);
    expect(groups[1]?.workouts.map((item) => item.id)).toEqual(['b']);
    expect(workoutMonthGroups([])).toEqual([]);
  });

  it('AC-003: the duration must be whole minutes from 1 to 1440', () => {
    expect(durationMinutesError('')).toBe('Dauer fehlt');
    expect(durationMinutesError('0')).toBe('Mindestens 1 Minute');
    expect(durationMinutesError('1441')).toBe('Höchstens 1440 Minuten');
    expect(durationMinutesError('4,5')).toBe('Nur ganze Minuten');
    expect(durationMinutesError('abc')).toBe('Nur ganze Minuten');
    expect(durationMinutesError('58')).toBeUndefined();
    expect(durationMinutesError(' 1440 ')).toBeUndefined();
  });

  it('spec 0132, AC-044: the row counts the exercises and names them under it', () => {
    const exercise = (n: number, name: string) => ({
      id: `00000000-0000-4000-8000-00000000010${n}`,
      name,
      sets: [],
    });
    const upper = workout({
      name: 'Oberkörper',
      exercises: [exercise(1, 'Bankdrücken'), exercise(2, 'Latzug')],
    });
    expect(workoutSubtitle(upper, 'Enrico', TODAY)).toBe(
      'Enrico · heute · 2\u00a0Übungen · 58 min',
    );
    expect(workoutExerciseNames(upper)).toBe('Bankdrücken · Latzug');
    const one = workout({ exercises: [exercise(1, 'Bankdrücken')] });
    expect(workoutSubtitle(one, 'Enrico', TODAY)).toBe('Enrico · heute · 1\u00a0Übung · 58 min');
    expect(workoutExerciseNames(workout({}))).toBe('');
  });

  it('spec 0170, AC-030: number and word of the count never part („1 Übung“ on one line)', () => {
    const one = workout({
      exercises: [{ id: '00000000-0000-4000-8000-000000000101', name: 'Bankdrücken', sets: [] }],
    });
    expect(workoutSubtitle(one, 'Enrico', TODAY)).toContain('1\u00a0Übung');
  });

  it('spec 0148: a done training without a duration shows no minutes', () => {
    const done = workout({ status: 'done', durationS: null });
    expect(workoutSubtitle(done, 'Enrico', TODAY)).toBe('Enrico · heute');
  });

  it('0155 AC-002: today’s training without a tick says nothing about a plan', () => {
    const today = workout({ status: 'planned', durationS: null });
    expect(workoutSubtitle(today, 'Enrico', TODAY)).toBe('Enrico · heute');
    const entered = workout({ status: 'planned', durationS: null, date: '2026-12-07' });
    expect(workoutSubtitle(entered, 'Enrico', TODAY)).toBe('Enrico · Mo 7.12.');
  });

  it('spec 0140, AC-034: a planned training says „geplant“', () => {
    const planned = workout({
      status: 'planned',
      durationS: null,
      date: '2026-12-10',
    });
    expect(workoutSubtitle(planned, 'Enrico', TODAY)).toBe('Enrico · morgen · geplant');
  });

  it('spec 0150, AC-021: a plan whose day passed says „nicht gemacht“', () => {
    const missed = workout({
      status: 'planned',
      durationS: null,
      date: '2026-12-07',
      editedAt: '2026-12-06T12:00:00.000Z',
    });
    expect(workoutSubtitle(missed, 'Enrico', TODAY)).toBe('Enrico · Mo 7.12. · nicht gemacht');
  });
});

describe('workoutNotSavedMessage (spec 0201, REQ-001, SA11-02)', () => {
  const named = { name: 'F0201 Boulder', sportKey: 'bouldering' } as Workout;
  it('AC-001: deleted meanwhile', () => {
    expect(workoutNotSavedMessage(named, 'deleted')).toBe(
      '„F0201 Boulder“ wurde inzwischen gelöscht – deine Änderung ist nicht gespeichert.',
    );
  });
  it('AC-002: changed newer meanwhile', () => {
    expect(workoutNotSavedMessage(named, 'stale')).toBe(
      '„F0201 Boulder“ wurde inzwischen anders geändert – deine Änderung ist nicht gespeichert.',
    );
  });
  it('AC-003: refused, a training without a name by its Sportart', () => {
    expect(workoutNotSavedMessage({ name: null, sportKey: 'running' } as Workout, 'rejected')).toBe(
      '„Laufen“ wurde nicht gespeichert.',
    );
  });
});

describe('Spec 0230: what the other device did', () => {
  const push = { name: 'S3Z Push', sportKey: 'strength' } as Workout;
  it('AC-026: a partner whose training of the pair stands on another day', () => {
    expect(partnerElsewhereText('Nadja', '2026-12-24', TODAY)).toBe(
      'Nadjas Training ist am Do 24.12.',
    );
  });
  it('AC-017: who deleted the training', () => {
    expect(workoutDeletedMessage(push, { name: 'Enrico' })).toBe('Enrico hat „S3Z Push“ gelöscht');
  });
  it('AC-019: my other device, or nobody knows who', () => {
    expect(workoutDeletedMessage(push, 'me')).toBe(
      '„S3Z Push“ wurde auf deinem anderen Gerät gelöscht',
    );
    expect(workoutDeletedMessage({ ...push, name: null }, undefined)).toBe(
      '„Krafttraining“ wurde gelöscht',
    );
  });
});
