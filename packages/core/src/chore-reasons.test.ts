import { describe, expect, it } from 'vitest';

import { choreReasons, choresMovedBy, movedChoresText, tripSavedText } from './chore-reasons';
import {
  choreDueLabel,
  choreDueOn,
  choreNextDate,
  choreTurn,
  type ChoreAway,
} from './chore-schedule';
import { householdRow } from './household-row';
import { enrico, nadja, trip, vera } from './test-fixtures';
import type { Chore, ChorePostponed, ISODate, Trip } from './types';

// Spec 0080. Today is Thursday 3.12.2026; household "Enrico & Nadja".
const today = '2026-12-03';
const members = [enrico, nadja];
const holiday = (id: string, ids: string[], from: ISODate, to: ISODate): Trip => ({
  ...trip(id, ids, from, to),
  kind: 'holiday',
});
const away = (...trips: Trip[]): ChoreAway => ({ members, trips });

const bad: Chore = {
  id: 'bad',
  title: 'Bad putzen',
  recurrence: { type: 'weekly', every: 1, weekdays: [5] },
  assignment: { type: 'fixed', memberId: enrico.id },
  effort: 2,
  nextDueOn: '2026-12-11',
  nextAssigneeId: enrico.id,
};
const rotating: Chore = {
  ...bad,
  assignment: { type: 'rotating', memberIds: [enrico.id, nadja.id] },
};
const reise = trip('t-reise', [enrico.id], '2026-12-07', '2026-12-13');
const urlaub = holiday('t-urlaub', [enrico.id], '2026-12-07', '2026-12-13');
const texts = (chore: Chore, where: ChoreAway, day: ISODate = today) =>
  choreReasons(chore, day, where).map((reason) => reason.text);
const lines = (chore: Chore, where: ChoreAway, day: ISODate = today) =>
  choreReasons(chore, day, where).map((reason) => reason.line);
const byNadja: ChorePostponed = {
  from: '2026-12-11',
  by: nadja.id,
  at: new Date(2026, 11, 9, 18, 30).toISOString(),
};

describe('only a Reise moves chores (REQ-002)', () => {
  it('AC-003: during a holiday the chore stays on its day with its person', () => {
    expect(choreDueOn(bad, away(urlaub))).toBe('2026-12-11');
    expect(choreTurn(rotating, today, away(urlaub)).actingId).toBe(enrico.id);
    expect(texts(bad, away(urlaub))).toEqual([]);
    expect(texts(rotating, away(urlaub))).toEqual([]);
  });

  // Spec 0196, REQ-007: a fixed weekday ("Bad putzen", Fr) waits for its next Friday.
  it('AC-004: during a trip it is due on its next Friday after it', () => {
    expect(choreDueOn(bad, away(reise))).toBe('2026-12-18');
  });

  it('AC-005: a trip inside a holiday counts', () => {
    const long = holiday('t-lang', [enrico.id], '2026-12-07', '2026-12-20');
    const short = trip('t-kurz', [enrico.id], '2026-12-10', '2026-12-13');
    expect(choreDueOn(bad, away(long, short))).toBe('2026-12-18');
    expect(choreReasons(bad, today, away(long, short))).toEqual([
      {
        key: 'trip',
        text: 'Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.',
        line: 'Fr 18.12. · verschoben von Fr 11.12. (Enrico auf Reise)',
        tripId: 't-kurz',
      },
    ]);
  });
});

describe('choreReasons (REQ-003)', () => {
  it('AC-006: a trip is named with both days and its id', () => {
    expect(choreReasons(bad, today, away(reise))).toEqual([
      {
        key: 'trip',
        text: 'Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.',
        line: 'Fr 18.12. · verschoben von Fr 11.12. (Enrico auf Reise)',
        tripId: 't-reise',
      },
    ]);
  });

  it('AC-006: after the trip it reads "war"; without the trip or as a draft it is gone', () => {
    expect(texts(bad, away(reise), '2026-12-15')).toEqual([
      'Verschoben von Fr 11.12.: Enrico war auf Reise bis So 13.12.',
    ]);
    expect(texts(bad, away())).toEqual([]);
    expect(texts(bad, away({ ...reise, draft: true }))).toEqual([]);
  });

  it('AC-006: of two overlapping trips the last one is named and opened', () => {
    const second = trip('t-zwei', [enrico.id], '2026-12-13', '2026-12-16');
    expect(choreReasons(bad, today, away(reise, second))).toEqual([
      {
        key: 'trip',
        text: 'Verschoben von Fr 11.12.: Enrico ist auf Reise bis Mi 16.12.',
        line: 'Fr 18.12. · verschoben von Fr 11.12. (Enrico auf Reise)',
        tripId: 't-zwei',
      },
    ]);
  });

  it('AC-006: "egal wer" waits for everyone, "zu zweit" for who is away', () => {
    const both = trip('t-beide', [enrico.id, nadja.id], '2026-12-07', '2026-12-13');
    expect(texts({ ...bad, assignment: { type: 'anyone' } }, away(both))).toEqual([
      'Verschoben von Fr 11.12.: Enrico und Nadja sind auf Reise bis So 13.12.',
    ]);
    expect(texts({ ...bad, assignment: { type: 'anyone' } }, away(reise))).toEqual([]);
    expect(texts({ ...bad, assignment: { type: 'together' } }, away(reise))).toEqual([
      'Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.',
    ]);
  });

  it('AC-006: a flexible chore that is nearly due only waits, its day has not moved', () => {
    const plants: Chore = {
      ...bad,
      recurrence: { type: 'flexible', everyDays: 10 },
      nextDueOn: '2026-12-14',
    };
    expect(choreDueLabel(plants, '2026-12-12', away(reise))).toBe('nach der Reise am Mo 14.12.');
    expect(texts(plants, away(reise), '2026-12-12')).toEqual([
      'Wartet: Enrico ist auf Reise bis So 13.12.',
    ]);
    expect(texts({ ...plants, nextDueOn: '2026-12-12' }, away(reise), '2026-12-12')).toEqual([
      'Verschoben von Sa 12.12.: Enrico ist auf Reise bis So 13.12.',
    ]);
  });

  it('REQ-003: the stand-in because of a trip names it', () => {
    expect(choreReasons(rotating, today, away(reise))).toEqual([
      {
        key: 'standIn',
        text: 'Nadja vertritt Enrico: auf Reise bis So 13.12.',
        // Spec 0213, REQ-009 (L14-09): the row's line names the day first.
        line: 'Fr 11.12. · Nadja vertritt Enrico (auf Reise bis So 13.12.)',
        tripId: 't-reise',
      },
    ]);
  });

  it('AC-007: moved by hand: the old day, who and when', () => {
    const chore = { ...bad, nextDueOn: '2026-12-12', postponed: byNadja };
    expect(texts(chore, away())).toEqual(['Verschoben von Fr 11.12. (Nadja, Mi 9.12.)']);
  });

  it('AC-007 (review 03.12., finding 4): a row says the new day first, "heute" for today', () => {
    const chore = {
      ...bad,
      nextDueOn: '2026-12-05',
      postponed: { ...byNadja, from: '2026-12-04', at: new Date(2026, 11, 3, 9).toISOString() },
    };
    expect(lines(chore, away())).toEqual(['Sa 5.12. · verschoben von Fr 4.12. (Nadja, heute)']);
    expect(lines(chore, away(), '2026-12-05')).toEqual([
      'heute · verschoben von Fr 4.12. (Nadja, Do 3.12.)',
    ]);
  });

  it('review 03.12., finding 22: the whole household away, the row names only the trip', () => {
    const both = trip('t-beide', [enrico.id, nadja.id], '2026-12-07', '2026-12-13');
    expect(lines({ ...bad, assignment: { type: 'anyone' } }, away(both))).toEqual([
      'Fr 18.12. · verschoben von Fr 11.12. (Reise)',
    ]);
  });

  it('AC-007: who moved it has left the household: the days stay', () => {
    const chore = { ...bad, nextDueOn: '2026-12-12' };
    const text = ['Verschoben von Fr 11.12. (Mi 9.12.)'];
    expect(texts({ ...chore, postponed: { ...byNadja, by: vera.id } }, away())).toEqual(text);
    expect(texts({ ...chore, postponed: { ...byNadja, by: undefined } }, away())).toEqual(text);
  });

  it('REQ-003: by hand and by a trip: both lines', () => {
    expect(texts({ ...bad, nextDueOn: '2026-12-12', postponed: byNadja }, away(reise))).toEqual([
      'Verschoben von Fr 11.12. (Nadja, Mi 9.12.)',
      'Verschoben von Sa 12.12.: Enrico ist auf Reise bis So 13.12.',
    ]);
  });

  it('AC-008: back on the old day, without a day or on a day after the trip: no reason', () => {
    expect(texts({ ...bad, postponed: byNadja }, away())).toEqual([]);
    expect(texts({ ...bad, nextDueOn: undefined, postponed: byNadja }, away())).toEqual([]);
    expect(texts({ ...bad, nextDueOn: '2026-12-18' }, away(reise))).toEqual([]);
    // Its own day is the first one after the trip: nothing moved.
    expect(texts({ ...bad, nextDueOn: '2026-12-14' }, away(reise))).toEqual([]);
    expect(
      householdRow({
        chores: [{ ...bad, nextDueOn: '2026-12-14' }],
        events: [],
        members,
        trips: [reise],
        from: today,
        to: '2026-12-14',
        today,
      })['2026-12-14']?.[0]?.reasons,
    ).toBeUndefined();
  });

  it('REQ-003: outside its season a chore has no reason', () => {
    const paused = { ...bad, activeMonths: [6], nextDueOn: '2026-11-27' };
    expect(texts(paused, away(reise))).toEqual([]);
  });
});

describe('the calendar (REQ-003)', () => {
  const row = (chore: Chore, where: ChoreAway, day = today) =>
    householdRow({
      chores: [chore],
      events: [],
      members,
      trips: [...where.trips],
      from: day,
      to: '2026-12-26',
      today: day,
    });

  it('AC-006: a moved date carries its reason, the dates after it do not', () => {
    const days = row(bad, away(reise));
    expect(days['2026-12-18']?.[0]?.reasons).toEqual([
      'Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.',
    ]);
    expect(days['2026-12-25']?.[0]?.reasons).toBeUndefined();
  });

  it('AC-006: a later date of the rhythm inside a trip names the trip too', () => {
    const days = row({ ...bad, nextDueOn: '2026-12-04' }, away(reise), '2026-12-02');
    expect(days['2026-12-04']?.[0]?.reasons).toBeUndefined();
    expect(days['2026-12-18']?.[0]?.reasons).toEqual([
      'Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.',
    ]);
  });

  it('AC-007: moved by hand only on the moved date, also when it is open today', () => {
    const chore = { ...bad, nextDueOn: '2026-12-12', postponed: byNadja };
    const text = ['Verschoben von Fr 11.12. (Nadja, Mi 9.12.)'];
    expect(row(chore, away())['2026-12-12']?.[0]?.reasons).toEqual(text);
    expect(row(chore, away())['2026-12-18']?.[0]?.reasons).toBeUndefined();
    expect(row(chore, away(), '2026-12-12')['2026-12-12']?.[0]?.reasons).toEqual(text);
  });
});

describe('spec 0211, REQ-002 (L13-02): one day in the calendar, the same as in the window', () => {
  const friday = '2026-12-04';
  const heute = trip('t-heute', [enrico.id], friday, friday);
  const daysOf = (chore: Chore, where: ChoreAway) =>
    Object.entries(
      householdRow({
        chores: [chore],
        events: [],
        members,
        trips: [...where.trips],
        from: friday,
        to: '2026-12-26',
        today: friday,
      }),
    )
      .filter(([, items]) => items.some((item) => item.choreId === chore.id))
      .map(([day]) => day)
      .sort();

  it('AC-007: due today with fixed weekdays, Enrico away today: only Fr 11.12., as in the window', () => {
    const chore = { ...bad, nextDueOn: friday };
    expect(daysOf(chore, away(heute))).toEqual(['2026-12-11', '2026-12-18', '2026-12-25']);
    expect(choreNextDate(chore, friday, away(heute))?.date).toBe('2026-12-11');
  });

  it('AC-008: overdue since Fr 27.11., Enrico away today: tomorrow, as in the window', () => {
    const chore = { ...bad, nextDueOn: '2026-11-27' };
    expect(daysOf(chore, away(heute))).toEqual([
      '2026-12-05',
      '2026-12-11',
      '2026-12-18',
      '2026-12-25',
    ]);
    expect(choreNextDate(chore, friday, away(heute))?.date).toBe('2026-12-05');
  });

  it('AC-009: monthly on the 4th, away today: tomorrow, as in the window', () => {
    const chore: Chore = { ...bad, recurrence: { type: 'monthly', day: 4 }, nextDueOn: friday };
    expect(daysOf(chore, away(heute))).toEqual(['2026-12-05']);
    expect(choreNextDate(chore, friday, away(heute))?.date).toBe('2026-12-05');
  });
});

describe('spec 0211, REQ-003 (L13-09): the reason names the trip that moves it last', () => {
  const zweite = trip('t-zwei', [enrico.id], '2026-12-17', '2026-12-19');
  const dienstag = trip('t-di', [enrico.id], '2026-12-15', '2026-12-15');
  const calendar = (where: ChoreAway) =>
    householdRow({
      chores: [bad],
      events: [],
      members,
      trips: [...where.trips],
      from: today,
      to: '2026-12-31',
      today,
    });

  it('AC-010: two trips skip Fr 11.12. and Fr 18.12.: the second one is named and opened', () => {
    const where = away(reise, zweite);
    const text = 'Verschoben von Fr 11.12.: Enrico ist auf Reise bis Sa 19.12.';
    expect(texts(bad, where)).toEqual([text]);
    expect(choreReasons(bad, today, where)[0]?.tripId).toBe('t-zwei');
    expect(calendar(where)['2026-12-25']?.[0]?.reasons).toEqual([text]);
  });

  it('AC-011, AC-012: one trip, or a trip on no Friday in between: the first trip as before', () => {
    const text = 'Verschoben von Fr 11.12.: Enrico ist auf Reise bis So 13.12.';
    expect(texts(bad, away(reise))).toEqual([text]);
    expect(texts(bad, away(reise, dienstag))).toEqual([text]);
    expect(choreReasons(bad, today, away(reise, dienstag))[0]?.tripId).toBe('t-reise');
  });
});

describe('the hint after saving (Risiken)', () => {
  it('a holiday that becomes a trip names how many chores move', () => {
    const other: Chore = { ...bad, id: 'kueche', nextDueOn: '2026-12-18' };
    const moved = choresMovedBy([bad, other], today, away(urlaub), away(reise));
    expect(moved.map((chore) => chore.id)).toEqual(['bad']);
    expect(movedChoresText(moved.length)).toBe('1 Aufgabe verschiebt sich');
    expect(movedChoresText(2)).toBe('2 Aufgaben verschieben sich');
  });

  it('nothing moves: no hint; "bei Bedarf" and paused chores never count', () => {
    expect(choresMovedBy([bad], today, away(), away(urlaub))).toEqual([]);
    expect(movedChoresText(0)).toBeUndefined();
    const asNeeded: Chore = { ...bad, recurrence: { type: 'asNeeded' }, nextDueOn: undefined };
    const paused: Chore = { ...bad, activeMonths: [6] };
    expect(choresMovedBy([asNeeded, paused], today, away(), away(reise))).toEqual([]);
  });
});

describe('tripSavedText (spec 0205, REQ-015, L12-10)', () => {
  it('AC-025: names the chores that move and, for the whole household, what is planned on its days', () => {
    expect(
      tripSavedText({
        moved: ['Staubsaugen', 'Bad putzen'],
        planned: ['Bouldern', 'Pizza Margherita', 'Grillabend'],
      }),
    ).toBe(
      '2 Aufgaben verschieben sich: Staubsaugen, Bad putzen · An den Reisetagen geplant: Bouldern, Pizza Margherita, Grillabend',
    );
  });

  it('AC-025: at most three names, then „+n“', () => {
    expect(tripSavedText({ moved: [], planned: ['A', 'B', 'C', 'D', 'E'] })).toBe(
      'An den Reisetagen geplant: A, B, C +2',
    );
    expect(tripSavedText({ moved: ['Bad putzen'], planned: [] })).toBe(
      '1 Aufgabe verschiebt sich: Bad putzen',
    );
  });

  it('AC-026: nothing moves and nothing is planned: no hint', () => {
    expect(tripSavedText({ moved: [], planned: [] })).toBeUndefined();
  });
});
