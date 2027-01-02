import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  defaultRepeat,
  firstSeriesDay,
  monthWeekdayLabel,
  monthWeekdayOptions,
  occurrenceNotesChanged,
  isSeriesEntry,
  REPEAT_OPTIONS,
  repeatRule,
  peopleLabel,
  planSeriesEdit,
  planSeriesEnd,
  seriesEditStart,
  plannedDays,
  SeriesRuleSchema,
  seriesDraftProblem,
  seriesOccurrences,
  seriesNoteOf,
  seriesPlanEntries,
  seriesRuleLabel,
} from './activity-series';
import type {
  ActivitySeries,
  ActivitySeriesException,
  MealPlanEntry,
  Member,
  SeriesNote,
} from './types';

const tuesdays: ActivitySeries = {
  id: 'bouldern-series',
  activityId: 'bouldern',
  rule: { type: 'weekly', every: 1, weekdays: [2] },
  startsOn: '2026-12-01',
  endsOn: '2027-03-31',
  slotId: 'abend',
  startsAt: '18:00',
  eaterIds: [],
  guests: 0,
};

const birthday: ActivitySeries = {
  id: 'nadja-series',
  activityId: 'geburtstag-nadja',
  rule: { type: 'yearly' },
  startsOn: '2027-03-14',
  slotId: 'vormittag',
  eaterIds: [],
  guests: 0,
};

const dates = (
  series: ActivitySeries,
  from: string,
  to: string,
  exceptions: ActivitySeriesException[] = [],
) => seriesOccurrences(series, exceptions, from, to).map((occurrence) => occurrence.date);

describe('seriesOccurrences', () => {
  it('AC-006: a yearly birthday from 14.03.2027, dauerhaft, stands on 14.03.2035', () => {
    expect(dates(birthday, '2035-03-01', '2035-03-31')).toEqual(['2035-03-14']);
    expect(dates(birthday, '2027-01-01', '2027-03-13')).toEqual([]);
  });

  it('AC-007: weekly on Tuesdays from 01.12.2026 to 31.03.2027, and not on 06.04.2027', () => {
    const shown = dates(tuesdays, '2026-11-01', '2027-04-30');
    expect(shown).toHaveLength(18);
    expect(shown[0]).toBe('2026-12-01');
    expect(shown.at(-1)).toBe('2027-03-30');
    expect(shown).not.toContain('2027-04-06');
    expect(seriesOccurrences(tuesdays, [], '2026-12-01', '2026-12-01')[0]?.startsAt).toBe('18:00');
  });

  it('AC-008: a cancelled Termin is missing, the other Tuesdays stay', () => {
    const cancelled: ActivitySeriesException = { id: 'x', seriesId: tuesdays.id, on: '2026-12-08' };
    expect(dates(tuesdays, '2026-12-01', '2026-12-22', [cancelled])).toEqual([
      '2026-12-01',
      '2026-12-15',
      '2026-12-22',
    ]);
  });

  it('AC-008: a moved Termin stands on its new day with its own time, also from outside the range', () => {
    const moved: ActivitySeriesException = {
      id: 'x',
      seriesId: tuesdays.id,
      on: '2026-12-08',
      movedTo: '2026-12-10',
      startsAt: '19:30',
    };
    const occurrences = seriesOccurrences(tuesdays, [moved], '2026-12-09', '2026-12-11');
    expect(occurrences).toEqual([
      expect.objectContaining({
        date: '2026-12-10',
        on: '2026-12-08',
        startsAt: '19:30',
        moved: true,
      }),
    ]);
    expect(dates(tuesdays, '2026-12-08', '2026-12-08', [moved])).toEqual([]);
  });

  it('ignores exceptions of other series and of days the rule never gives', () => {
    const foreign: ActivitySeriesException = { id: 'x', seriesId: 'other', on: '2026-12-08' };
    const wrongDay: ActivitySeriesException = {
      id: 'y',
      seriesId: tuesdays.id,
      on: '2026-12-09',
      movedTo: '2026-12-11',
    };
    expect(dates(tuesdays, '2026-12-08', '2026-12-11', [foreign, wrongDay])).toEqual([
      '2026-12-08',
    ]);
  });

  it('AC-010: a yearly Termin on 29.02. stands on 28.02. in other years', () => {
    const leap: ActivitySeries = { ...birthday, startsOn: '2024-02-29' };
    expect(dates(leap, '2025-02-01', '2025-03-31')).toEqual(['2025-02-28']);
    expect(dates(leap, '2028-02-01', '2028-03-31')).toEqual(['2028-02-29']);
  });

  describe('in Europe/Berlin', () => {
    beforeAll(() => {
      vi.stubEnv('TZ', 'Europe/Berlin');
    });
    afterAll(() => {
      vi.unstubAllEnvs();
    });

    it('AC-011: across the clock change on 28.03.2027 Bouldern stays on Tuesday at 18:00', () => {
      const occurrences = seriesOccurrences(tuesdays, [], '2027-03-22', '2027-03-31');
      expect(occurrences.map((o) => [o.date, o.startsAt])).toEqual([
        ['2027-03-23', '18:00'],
        ['2027-03-30', '18:00'],
      ]);
    });
  });

  it('every 2 weeks keeps the weeks of the start', () => {
    const fortnight: ActivitySeries = {
      ...tuesdays,
      rule: { type: 'weekly', every: 2, weekdays: [1, 4] },
      startsOn: '2026-12-03',
      endsOn: undefined,
    };
    expect(dates(fortnight, '2026-11-30', '2026-12-27')).toEqual([
      '2026-12-03',
      '2026-12-14',
      '2026-12-17',
    ]);
  });

  it('monthly on the 31st falls on the last day of shorter months', () => {
    const monthly: ActivitySeries = {
      ...birthday,
      rule: { type: 'monthly', day: 31 },
      startsOn: '2027-01-31',
    };
    expect(dates(monthly, '2027-01-01', '2027-04-30')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('gives nothing for a range before the start, after the end or turned around', () => {
    expect(dates(tuesdays, '2026-11-01', '2026-11-30')).toEqual([]);
    expect(dates(tuesdays, '2027-04-01', '2027-12-31')).toEqual([]);
    expect(dates(tuesdays, '2026-12-31', '2026-12-01')).toEqual([]);
  });
});

describe('seriesPlanEntries', () => {
  it('turns Termine into activity entries with the series and the people', () => {
    const entries = seriesPlanEntries(
      [{ ...tuesdays, eaterIds: ['enrico'], guests: 2, note: 'Halle Nord' }],
      [],
      '2026-12-01',
      '2026-12-07',
    );
    expect(entries).toEqual([
      expect.objectContaining({
        date: '2026-12-01',
        kind: 'activity',
        activityId: 'bouldern',
        slotId: 'abend',
        startsAt: '18:00',
        note: 'Halle Nord',
        eaterIds: ['enrico'],
        guests: 2,
        series: { seriesId: 'bouldern-series', on: '2026-12-01' },
      }),
    ]);
    expect(entries.every(isSeriesEntry)).toBe(true);
    expect(isSeriesEntry({ series: undefined })).toBe(false);
  });

  it('spec 0162 AC-001, AC-002: every Termin carries its own Notiz, a moved one too', () => {
    const notes: SeriesNote[] = [
      { id: 'n1', seriesId: tuesdays.id, on: '2026-12-01', notes: 'Vorsätze' },
      { id: 'n2', seriesId: tuesdays.id, on: '2026-12-08', notes: 'Kreide kaufen' },
      // Another series on the same day stays with it.
      { id: 'n3', seriesId: 'other-series', on: '2026-12-15', notes: 'fremd' },
    ];
    const entries = seriesPlanEntries(
      [tuesdays],
      [{ id: 'x', seriesId: tuesdays.id, on: '2026-12-08', movedTo: '2026-12-10' }],
      '2026-12-01',
      '2026-12-15',
      notes,
    );
    expect(entries.map((entry) => [entry.date, entry.notes])).toEqual([
      ['2026-12-01', 'Vorsätze'],
      ['2026-12-10', 'Kreide kaufen'],
      ['2026-12-15', undefined],
    ]);
    expect(entries[2]).not.toHaveProperty('notes');
    expect(seriesPlanEntries([tuesdays], [], '2026-12-01', '2026-12-01')[0]?.notes).toBeUndefined();
  });

  it('spec 0162 AC-001: seriesNoteOf finds the Notiz of one Termin', () => {
    const notes: SeriesNote[] = [
      { id: 'n1', seriesId: birthday.id, on: '2027-03-14', notes: 'Kuchen' },
    ];
    expect(seriesNoteOf(notes, birthday.id, '2027-03-14')?.notes).toBe('Kuchen');
    expect(seriesNoteOf(notes, birthday.id, '2028-03-14')).toBeUndefined();
    expect(seriesNoteOf(notes, tuesdays.id, '2027-03-14')).toBeUndefined();
  });
});

describe('plannedDays (spec 0084)', () => {
  // Mondays and Thursdays from 04.01.2027 to 18.02.2027; 08.02. cancelled, 11.02. moved to 13.02.
  const sport: ActivitySeries = {
    id: 'sport-series',
    activityId: 'sport',
    rule: { type: 'weekly', every: 1, weekdays: [1, 4] },
    startsOn: '2027-01-04',
    endsOn: '2027-02-18',
    slotId: 'abend',
    eaterIds: [],
    guests: 0,
  };
  const exceptions: ActivitySeriesException[] = [
    { id: 'x1', seriesId: 'sport-series', on: '2027-02-08' },
    { id: 'x2', seriesId: 'sport-series', on: '2027-02-11', movedTo: '2027-02-13' },
  ];
  const single = (id: string, date: string | null): MealPlanEntry => ({
    id,
    date,
    slotId: 'abend',
    kind: 'activity',
    activityId: 'sport',
    eaterIds: [],
    guests: 0,
    portions: 0,
    variants: [],
    sort: 0,
  });
  const february = (entries: MealPlanEntry[] = []) =>
    [...plannedDays(entries, [sport], exceptions, '2027-02-01', '2027-02-28')].sort();

  it('AC-002: the days of a series that began before the month are planned, up to its end', () => {
    expect(february()).toEqual([
      '2027-02-01',
      '2027-02-04',
      '2027-02-13',
      '2027-02-15',
      '2027-02-18',
    ]);
  });

  it('AC-004: no day after the end of the series, none before its start', () => {
    expect(february()).not.toContain('2027-02-22');
    expect(plannedDays([], [sport], [], '2026-12-01', '2026-12-31').size).toBe(0);
  });

  it('AC-005: a cancelled Termin leaves its day empty, a moved one marks only its new day', () => {
    expect(february()).not.toContain('2027-02-08');
    expect(february()).not.toContain('2027-02-11');
    expect(february()).toContain('2027-02-13');
  });

  it('AC-006: single entries count as before; parked ones and other months do not', () => {
    const days = february([
      single('lauf', '2027-02-04'),
      single('yoga', '2027-02-10'),
      single('parked', null),
      single('march', '2027-03-01'),
    ]);
    expect(days).toEqual([
      '2027-02-01',
      '2027-02-04',
      '2027-02-10',
      '2027-02-13',
      '2027-02-15',
      '2027-02-18',
    ]);
  });
});

describe('series of recipes and restaurants (spec 0071, REQ-007)', () => {
  it('a recipe series gives recipe Termine with a portion per person, a restaurant series restaurant ones', () => {
    const { activityId: _activityId, ...plain } = tuesdays;
    const pizza = {
      ...plain,
      id: 'pizza-series',
      recipeId: 'pizza',
      eaterIds: ['enrico', 'nadja'],
      guests: 1,
    };
    const enzo = { ...plain, id: 'enzo-series', restaurantId: 'enzo' };
    const entries = seriesPlanEntries([pizza, enzo], [], '2026-12-01', '2026-12-07');
    expect(entries).toEqual([
      expect.objectContaining({
        kind: 'recipe',
        recipeId: 'pizza',
        portions: 3,
        series: { seriesId: 'pizza-series', on: '2026-12-01' },
      }),
      expect.objectContaining({
        kind: 'restaurant',
        restaurantId: 'enzo',
        series: { seriesId: 'enzo-series', on: '2026-12-01' },
      }),
    ]);
    expect(entries[0]).not.toHaveProperty('activityId');
  });
});

describe('firstSeriesDay (spec 0162)', () => {
  it('REQ-001: the first Termin by the rule, none when the series has none', () => {
    expect(firstSeriesDay(tuesdays)).toBe('2026-12-01');
    expect(firstSeriesDay({ ...tuesdays, startsOn: '2026-12-02' })).toBe('2026-12-08');
    expect(firstSeriesDay({ ...tuesdays, startsOn: '2026-12-02', endsOn: '2026-12-03' })).toBe(
      undefined,
    );
  });
});

describe('planSeriesEnd', () => {
  // A Saturday, as when Enrico deleted "Takumi, jeden Samstag" (spec 0239).
  const today = '2027-01-02';
  const saturdays: ActivitySeries = {
    ...tuesdays,
    id: 'takumi',
    rule: { type: 'weekly', every: 1, weekdays: [6] },
    startsOn: '2026-12-05',
    endsOn: undefined,
  };
  const at = (id: string, on: string, movedTo?: string): ActivitySeriesException => ({
    id,
    seriesId: saturdays.id,
    on,
    ...(movedTo ? { movedTo } : {}),
  });
  /** The days left once the plan is carried out. */
  const daysAfter = (series: ActivitySeries, exceptions: ActivitySeriesException[]) => {
    const plan = planSeriesEnd(series, exceptions, [], today);
    if (plan.kind === 'delete') return plan.past ? 'delete past' : 'delete';
    const kept = exceptions.filter(
      (exception) =>
        !plan.goneExceptionIds.includes(exception.id) && !plan.cancel.includes(exception.on),
    );
    return dates({ ...series, endsOn: plan.endsOn }, '2026-11-01', '2028-01-01', [
      ...kept,
      ...plan.cancel.map((on) => at(`cancel-${on}`, on)),
    ]);
  };

  it('AC-001: the past Termine stay, none from today on', () => {
    expect(planSeriesEnd(saturdays, [], [], today)).toEqual({
      kind: 'end',
      endsOn: '2027-01-01',
      cancel: [],
      goneExceptionIds: [],
      goneNoteIds: [],
    });
    expect(daysAfter(saturdays, [])).toEqual([
      '2026-12-05',
      '2026-12-12',
      '2026-12-19',
      '2026-12-26',
    ]);
  });

  it('AC-001: Notizen and exceptions after the end go, the past ones stay', () => {
    const notes: SeriesNote[] = [
      { id: 'old', seriesId: 'takumi', on: '2026-12-12', notes: 'Ramen' },
      { id: 'new', seriesId: 'takumi', on: '2027-01-09', notes: 'Tisch' },
      { id: 'other', seriesId: 'else', on: '2027-01-09', notes: 'x' },
    ];
    const exceptions = [at('past', '2026-12-26'), at('future', '2027-01-16')];
    expect(planSeriesEnd(saturdays, exceptions, notes, today)).toMatchObject({
      goneExceptionIds: ['future'],
      goneNoteIds: ['new'],
    });
  });

  it('AC-002: cancelled stays cancelled, moved to a past day stays, moved to today or later goes', () => {
    expect(
      daysAfter(saturdays, [at('c', '2026-12-12'), at('m', '2026-12-19', '2026-12-21')]),
    ).toEqual(['2026-12-05', '2026-12-21', '2026-12-26']);
    expect(daysAfter(saturdays, [at('later', '2026-12-26', today)])).toEqual([
      '2026-12-05',
      '2026-12-12',
      '2026-12-19',
    ]);
    // Brought forward to yesterday: its own day is still to come, and it did happen.
    expect(daysAfter(saturdays, [at('early', '2027-01-09', '2027-01-01')])).toEqual([
      '2026-12-05',
      '2026-12-12',
      '2026-12-19',
      '2026-12-26',
      '2027-01-01',
    ]);
  });

  it('AC-003: nothing past, the whole series goes', () => {
    expect(daysAfter({ ...saturdays, startsOn: today }, [])).toBe('delete');
    // Begun on Wednesday, its first Saturday is today.
    expect(daysAfter({ ...saturdays, startsOn: '2026-12-30' }, [])).toBe('delete');
    expect(daysAfter({ ...saturdays, startsOn: '2026-12-26' }, [at('c', '2026-12-26')])).toBe(
      'delete',
    );
  });

  it('AC-004: nothing from today on, the whole series goes', () => {
    expect(daysAfter({ ...saturdays, endsOn: '2027-01-01' }, [])).toBe('delete past');
    expect(daysAfter({ ...saturdays, endsOn: today }, [at('c', today)])).toBe('delete past');
    // One moved into the future is still to come.
    expect(
      daysAfter({ ...saturdays, endsOn: '2026-12-26' }, [at('m', '2026-12-26', '2027-01-05')]),
    ).toEqual(['2026-12-05', '2026-12-12', '2026-12-19']);
  });
});

describe('planSeriesEdit', () => {
  const exceptions: ActivitySeriesException[] = [
    { id: 'past', seriesId: tuesdays.id, on: '2026-12-08' },
    { id: 'future', seriesId: tuesdays.id, on: '2027-02-02' },
  ];

  it('AC-009: "Serie bearbeiten" → 19:00 moves every future Termin, the past stays 18:00', () => {
    const plan = planSeriesEdit(tuesdays, exceptions, { startsAt: '19:00' }, '2027-01-14');
    expect(plan).toEqual({
      kind: 'split',
      endsOld: '2027-01-13',
      cancelOld: [],
      nextExceptions: [],
      next: expect.objectContaining({
        startsOn: '2027-01-14',
        startsAt: '19:00',
        endsOn: '2027-03-31',
      }),
      movedExceptionIds: ['future'],
      movedNoteIds: [],
    });
    if (plan.kind !== 'split' || !plan.next) return;
    const old = { ...tuesdays, endsOn: plan.endsOld };
    const next = { ...plan.next, id: 'new' };
    expect(seriesOccurrences(old, [], '2027-01-01', '2027-01-31').map((o) => o.startsAt)).toEqual([
      '18:00',
      '18:00',
    ]);
    expect(
      seriesOccurrences(next, [], '2027-01-01', '2027-01-31').map((o) => [o.date, o.startsAt]),
    ).toEqual([
      ['2027-01-19', '19:00'],
      ['2027-01-26', '19:00'],
    ]);
  });

  it('spec 0162 AC-005: the Notizen of future Termine move to the new series, past ones stay', () => {
    const notes: SeriesNote[] = [
      { id: 'past-note', seriesId: tuesdays.id, on: '2027-01-12', notes: 'war gut' },
      { id: 'today-note', seriesId: tuesdays.id, on: '2027-01-19', notes: 'Kreide' },
      { id: 'other-note', seriesId: birthday.id, on: '2027-03-14', notes: 'Kuchen' },
    ];
    const plan = planSeriesEdit(tuesdays, exceptions, { startsAt: '19:00' }, '2027-01-14', notes);
    expect(plan.kind === 'split' && plan.movedNoteIds).toEqual(['today-note']);
    const ended = planSeriesEdit(
      tuesdays,
      exceptions,
      { endsOn: '2027-01-01' },
      '2027-01-14',
      notes,
    );
    expect(ended.kind === 'split' && [ended.next, ended.movedNoteIds]).toEqual([undefined, []]);
  });

  it('AC-009: a series that has not started yet is changed as a whole', () => {
    expect(planSeriesEdit(tuesdays, exceptions, { startsAt: '19:00' }, '2026-11-26')).toEqual({
      kind: 'update',
      changes: { startsAt: '19:00' },
    });
  });

  it('keeps the phase of "alle 2 Wochen" and the day of a yearly series', () => {
    const fortnight: ActivitySeries = {
      ...tuesdays,
      rule: { type: 'weekly', every: 2, weekdays: [2] },
    };
    // From 01.12.2026 every other week: the Tuesday 12.01.2027 is past on 14.01., the next one is
    // 26.01.2027, so the new series starts in its week.
    const plan = planSeriesEdit(fortnight, [], { guests: 1 }, '2027-01-14');
    expect(plan.kind === 'split' && plan.next?.startsOn).toBe('2027-01-25');
    const yearly = planSeriesEdit(birthday, [], { startsAt: '10:00' }, '2028-05-01');
    expect(yearly.kind === 'split' && [yearly.endsOld, yearly.next?.startsOn]).toEqual([
      '2028-04-30',
      '2029-03-14',
    ]);
  });

  it('says so when the series has no Termin ahead any more', () => {
    expect(planSeriesEdit(tuesdays, [], { startsAt: '19:00' }, '2027-04-01')).toEqual({
      kind: 'ended',
    });
  });
});

describe('another target from a Termin on (spec 0239)', () => {
  const takumi: ActivitySeries = {
    ...tuesdays,
    id: 'takumi',
    activityId: undefined,
    restaurantId: 'nine-1',
    startsOn: '2026-12-01',
    endsOn: undefined,
  };

  it('AC-007: the new restaurant from the chosen Termin on, the weeks before keep the old', () => {
    const exceptions: ActivitySeriesException[] = [
      { id: 'near', seriesId: 'takumi', on: '2027-01-12' },
      { id: 'far', seriesId: 'takumi', on: '2027-02-02' },
    ];
    const plan = planSeriesEdit(takumi, exceptions, { restaurantId: 'nine-2' }, '2027-01-26');
    expect(plan).toMatchObject({
      kind: 'split',
      endsOld: '2027-01-25',
      next: { restaurantId: 'nine-2', startsOn: '2027-01-26' },
      movedExceptionIds: ['far'],
    });
  });

  it('AC-008: a Termin brought forward to a past day keeps the old restaurant', () => {
    // Tue 12.1. took place on Fr 8.1., Tue 19.1. is moved to Wed 20.1.
    const exceptions: ActivitySeriesException[] = [
      { id: 'early', seriesId: 'takumi', on: '2027-01-12', movedTo: '2027-01-08' },
      { id: 'later', seriesId: 'takumi', on: '2027-01-19', movedTo: '2027-01-20' },
    ];
    const notes: SeriesNote[] = [
      { id: 'n', seriesId: 'takumi', on: '2027-01-12', notes: 'gut' },
      { id: 'm', seriesId: 'takumi', on: '2027-01-19', notes: 'Tisch' },
    ];
    expect(
      planSeriesEdit(takumi, exceptions, { restaurantId: 'nine-2' }, '2027-01-10', notes),
    ).toMatchObject({
      kind: 'split',
      endsOld: '2027-01-12',
      cancelOld: [],
      nextExceptions: [{ on: '2027-01-12' }],
      movedExceptionIds: ['later'],
      movedNoteIds: ['m'],
    });
    // The days between which did not take place leave the old series, with what they had.
    const far: ActivitySeriesException[] = [
      { id: 'far', seriesId: 'takumi', on: '2027-01-26', movedTo: '2027-01-08' },
      { id: 'later', seriesId: 'takumi', on: '2027-01-19', movedTo: '2027-01-20' },
    ];
    expect(
      planSeriesEdit(takumi, far, { restaurantId: 'nine-2' }, '2027-01-10', notes),
    ).toMatchObject({
      endsOld: '2027-01-26',
      cancelOld: ['2027-01-12', '2027-01-19'],
      nextExceptions: [{ on: '2027-01-26' }, { on: '2027-01-19', movedTo: '2027-01-20' }],
      movedExceptionIds: [],
      movedNoteIds: ['n', 'm'],
    });
    // Also when the new end leaves no Termin of the new series.
    expect(
      planSeriesEdit(takumi, exceptions, { endsOn: '2027-01-09' }, '2027-01-10', notes),
    ).toMatchObject({ endsOld: '2027-01-12', next: undefined, movedExceptionIds: [] });
    // Not started by its rule, but its first Termin was brought forward and is over.
    expect(
      planSeriesEdit(
        { ...takumi, startsOn: '2027-01-12' },
        exceptions,
        { restaurantId: 'nine-2' },
        '2027-01-10',
      ),
    ).toMatchObject({ kind: 'split', endsOld: '2027-01-12', next: { startsOn: '2027-01-12' } });
  });

  it('AC-010: not started yet, the whole series is replaced with its exceptions and Notizen', () => {
    const exceptions: ActivitySeriesException[] = [
      { id: 'e', seriesId: 'takumi', on: '2026-12-08' },
    ];
    const notes: SeriesNote[] = [{ id: 'n', seriesId: 'takumi', on: '2026-12-15', notes: 'x' }];
    expect(
      planSeriesEdit(takumi, exceptions, { restaurantId: 'nine-2' }, '2026-11-20', notes),
    ).toMatchObject({
      kind: 'replace',
      next: { restaurantId: 'nine-2', startsOn: '2026-12-01' },
      movedExceptionIds: ['e'],
      movedNoteIds: ['n'],
    });
    // The same restaurant again is a plain change.
    expect(planSeriesEdit(takumi, [], { restaurantId: 'nine-1' }, '2026-11-20').kind).toBe(
      'update',
    );
  });

  it('AC-009: from the opened Termin only when another one comes before it', () => {
    const start = (on: string, exceptions: ActivitySeriesException[] = []) =>
      seriesEditStart(takumi, exceptions, on, '2027-01-02');
    expect(start('2027-01-26')).toBe('2027-01-26');
    expect(start('2027-01-05')).toBe('2027-01-02');
    expect(start('2026-12-22')).toBe('2027-01-02');
    // The one before is cancelled, so nothing comes before it.
    expect(start('2027-01-12', [{ id: 'c', seriesId: 'takumi', on: '2027-01-05' }])).toBe(
      '2027-01-02',
    );
  });
});

describe('seriesDraftProblem', () => {
  it('names what keeps a series from being saved', () => {
    expect(
      seriesDraftProblem({ ...tuesdays, rule: { type: 'weekly', every: 1, weekdays: [] } }),
    ).toBe('Wähl mindestens einen Wochentag.');
    expect(
      seriesDraftProblem({ ...tuesdays, rule: { type: 'weekly', every: 60, weekdays: [2] } }),
    ).toBe('Alle 1 bis 52 Wochen.');
    expect(seriesDraftProblem({ ...tuesdays, endsOn: '2026-11-01' })).toBe(
      '„Bis“ liegt vor dem Start.',
    );
    expect(seriesDraftProblem(tuesdays)).toBeUndefined();
  });
});

describe('SeriesRuleSchema', () => {
  it('reads the rules the database accepts and refuses others', () => {
    expect(SeriesRuleSchema.parse({ type: 'yearly' })).toEqual({ type: 'yearly' });
    expect(SeriesRuleSchema.safeParse({ type: 'weekly', every: 1, weekdays: [8] }).success).toBe(
      false,
    );
    expect(SeriesRuleSchema.safeParse({ type: 'monthly', day: 0 }).success).toBe(false);
    expect(SeriesRuleSchema.safeParse({ type: 'daily' }).success).toBe(false);
  });
});

describe('labels', () => {
  it('names the rhythm', () => {
    expect(seriesRuleLabel(tuesdays.rule, tuesdays.startsOn)).toBe('wöchentlich Di');
    expect(seriesRuleLabel({ type: 'weekly', every: 2, weekdays: [4, 1] }, '2026-12-03')).toBe(
      'alle 2 Wochen Mo, Do',
    );
    expect(seriesRuleLabel({ type: 'monthly', day: 15 }, '2026-12-15')).toBe('monatlich am 15.');
    expect(seriesRuleLabel(birthday.rule, birthday.startsOn)).toBe('jährlich am 14. März');
  });

  const members: Record<string, Member> = {
    enrico: {
      id: 'enrico',
      name: 'Enrico',
      color: '#000',
      dietPreference: 'flexible',
      dislikes: [],
    },
    nadja: { id: 'nadja', name: 'Nadja', color: '#000', dietPreference: 'flexible', dislikes: [] },
  };

  it('AC-014: Enrico and 2 guests read "Enrico + 2"', () => {
    expect(peopleLabel(['enrico'], 2, members)).toBe('Enrico + 2');
    expect(peopleLabel(['enrico', 'nadja'], 0, members)).toBe('Enrico, Nadja');
    expect(peopleLabel([], 1, members)).toBe('1 Gast');
    expect(peopleLabel([], 3, members)).toBe('3 Gäste');
    expect(peopleLabel(['gone'], 0, members)).toBe('');
  });
});

describe('repeat in the form', () => {
  it('AC-006, AC-007: "Einmalig" by default; the day gives weekday, day of month and date', () => {
    const repeat = defaultRepeat('2026-12-01');
    expect(REPEAT_OPTIONS.map((option) => option.label)).toEqual([
      'Einmalig',
      'Wöchentlich',
      'Monatlich',
      'Jährlich',
    ]);
    expect(repeatRule(repeat)).toBeUndefined();
    expect(repeatRule({ ...repeat, kind: 'weekly' })).toEqual({
      type: 'weekly',
      every: 1,
      weekdays: [2],
    });
    expect(repeatRule({ ...repeat, kind: 'weekly', every: 2, weekdays: [4, 1] })).toEqual({
      type: 'weekly',
      every: 2,
      weekdays: [1, 4],
    });
    expect(repeatRule({ ...repeat, kind: 'monthly' })).toEqual({ type: 'monthly', day: 1 });
    expect(repeatRule({ ...repeat, kind: 'yearly' })).toEqual({ type: 'yearly' });
  });
});

describe('monthly on a weekday (spec 0074, REQ-001)', () => {
  const firstFriday: ActivitySeries = {
    id: 'pizza-series',
    recipeId: 'pizza',
    rule: { type: 'monthlyWeekday', ordinal: 1, weekday: 5 },
    startsOn: '2026-12-04',
    slotId: 'abend',
    eaterIds: [],
    guests: 0,
  };

  it('AC-001: „am ersten Freitag“ from Fr 4.12. stands on 4.12., 1.1., 5.2.', () => {
    expect(dates(firstFriday, '2026-12-01', '2027-02-28')).toEqual([
      '2026-12-04',
      '2027-01-01',
      '2027-02-05',
    ]);
  });

  it('AC-002: January moved to Sa 2.1. or cancelled; February stays on 5.2.', () => {
    const moved: ActivitySeriesException = {
      id: 'x1',
      seriesId: 'pizza-series',
      on: '2027-01-01',
      movedTo: '2027-01-02',
    };
    expect(dates(firstFriday, '2026-12-01', '2027-02-28', [moved])).toEqual([
      '2026-12-04',
      '2027-01-02',
      '2027-02-05',
    ]);
    const cancelled: ActivitySeriesException = {
      id: 'x2',
      seriesId: 'pizza-series',
      on: '2027-01-01',
    };
    expect(dates(firstFriday, '2026-12-01', '2027-02-28', [cancelled])).toEqual([
      '2026-12-04',
      '2027-02-05',
    ]);
  });

  it('AC-003: the 29.12. offers „am letzten Dienstag“, never „am 5. Dienstag“', () => {
    expect(monthWeekdayOptions('2026-12-29')).toEqual([{ ordinal: -1, weekday: 2 }]);
    expect(monthWeekdayOptions('2026-12-04')).toEqual([{ ordinal: 1, weekday: 5 }]);
    expect(monthWeekdayOptions('2026-12-22')).toEqual([{ ordinal: 4, weekday: 2 }]);
    expect(monthWeekdayOptions('2026-12-25')).toEqual([
      { ordinal: 4, weekday: 5 },
      { ordinal: -1, weekday: 5 },
    ]);
    expect(monthWeekdayLabel({ ordinal: -1, weekday: 2 })).toBe('am letzten Dienstag');
    expect(monthWeekdayLabel({ ordinal: 1, weekday: 5 })).toBe('am ersten Freitag');
  });

  it('„am letzten Dienstag“ is the last one of each month', () => {
    const lastTuesday = {
      ...firstFriday,
      rule: { type: 'monthlyWeekday' as const, ordinal: -1 as const, weekday: 2 },
      startsOn: '2026-12-29',
    };
    expect(dates(lastTuesday, '2026-12-01', '2027-03-31')).toEqual([
      '2026-12-29',
      '2027-01-26',
      '2027-02-23',
      '2027-03-30',
    ]);
  });

  it('the form gives the rule, the label names it, the schema checks it', () => {
    const repeat = defaultRepeat('2026-12-04');
    expect(
      repeatRule({ ...repeat, kind: 'monthly', monthWeekday: { ordinal: 1, weekday: 5 } }),
    ).toEqual({ type: 'monthlyWeekday', ordinal: 1, weekday: 5 });
    expect(seriesRuleLabel(firstFriday.rule, firstFriday.startsOn)).toBe(
      'monatlich am ersten Freitag',
    );
    expect(SeriesRuleSchema.parse(firstFriday.rule)).toEqual(firstFriday.rule);
    expect(
      SeriesRuleSchema.safeParse({ type: 'monthlyWeekday', ordinal: 5, weekday: 5 }).success,
    ).toBe(false);
    expect(
      SeriesRuleSchema.safeParse({ type: 'monthlyWeekday', ordinal: 1, weekday: 8 }).success,
    ).toBe(false);
  });
});

describe('occurrenceNotesChanged (spec 0178, REQ-001)', () => {
  it('AC-001: a typed Notiz differs from the stored one', () => {
    expect(occurrenceNotesChanged('R7c Mitbringen', undefined)).toBe(true);
    expect(occurrenceNotesChanged('Neu', 'Alt')).toBe(true);
    expect(occurrenceNotesChanged('', 'Alt')).toBe(true);
  });

  it('AC-001: no field open, or the stored text again, is no change', () => {
    expect(occurrenceNotesChanged(undefined, 'Alt')).toBe(false);
    expect(occurrenceNotesChanged(' Alt ', 'Alt')).toBe(false);
    expect(occurrenceNotesChanged('  ', undefined)).toBe(false);
  });
});
