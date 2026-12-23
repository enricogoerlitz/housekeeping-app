import { describe, expect, it } from 'vitest';

import { choreReasons } from './chore-reasons';
import {
  choreBucket,
  choreDueLabel,
  choreNextDate,
  choreNextLabel,
  dueChores,
  type ChoreAway,
} from './chore-schedule';
import { choreGoneMessage, rotationFrom, rotationSummary, turnsSummary } from './chores';
import { householdRow } from './household-row';
import { choresOfDay } from './overview';
import { enrico, nadja, trip, vera } from './test-fixtures';
import type { Chore, ISODate, Trip } from './types';

// Spec 0213. Today is Wednesday 23.12.2026; household "Enrico & Nadja".
const today = '2026-12-23';
const members = [enrico, nadja];
const away = (...trips: Trip[]): ChoreAway => ({ members, trips });

const bad: Chore = {
  id: 'bad',
  title: 'Bad putzen',
  recurrence: { type: 'weekly', every: 1, weekdays: [2] },
  assignment: { type: 'fixed', memberId: enrico.id },
  effort: 2,
  nextDueOn: '2026-12-22',
  nextAssigneeId: enrico.id,
};
const dienstag = trip('t-di', [enrico.id], '2026-12-22', '2026-12-22');
const ostsee = trip('t-ostsee', [enrico.id], '2026-12-28', '2026-12-31');
const mallorca = trip('t-mallorca', [enrico.id], '2027-01-03', '2027-01-09');

const calendar = (chore: Chore, where: ChoreAway, to: ISODate = '2027-01-24') =>
  householdRow({
    chores: [chore],
    events: [],
    members,
    trips: [...where.trips],
    from: '2026-12-21',
    to,
    today,
  });
const daysOf = (chore: Chore, where: ChoreAway, to?: ISODate) =>
  Object.entries(calendar(chore, where, to))
    .filter(([, items]) => items.some((item) => item.choreId === chore.id))
    .map(([day]) => day)
    .sort();

describe('spec 0213, REQ-001 (A14-02, D14-01, L14-01): one day everywhere', () => {
  it('AC-001: due on a trip day, back today: not today in the calendar, only Di 29.12., as everywhere', () => {
    const where = away(dienstag);
    // Kalender
    expect(daysOf(bad, where, '2027-01-03')).toEqual(['2026-12-29']);
    // Fenster
    expect(choreNextDate(bad, today, where)?.date).toBe('2026-12-29');
    expect(choreNextLabel(bad, today, where, false)).toBe('Nächstes Mal Di 29.12.');
    // Übersicht „Zu tun“
    expect(dueChores([bad], today, where)).toEqual([]);
    const overview = choresOfDay({
      chores: [bad],
      events: [],
      members,
      trips: [dienstag],
      shown: today,
      today,
    });
    expect(overview.kind === 'due' ? overview.chores : undefined).toEqual([]);
    // Haushalt: not „Heute“/„Noch offen“, the line names the new day
    expect(choreBucket(bad, today, where)).toBe('later');
    expect(choreDueLabel(bad, today, where)).toBe('nach der Reise am Di 29.12.');
    expect(choreReasons(bad, today, where).map((reason) => reason.line)).toEqual([
      'Di 29.12. · verschoben von Di 22.12. (Enrico auf Reise)',
    ]);
    // Grund: the calendar says what the window says
    const window = choreReasons(bad, today, where).map((reason) => reason.text);
    expect(calendar(bad, where)['2026-12-29']?.[0]?.reasons).toEqual(window);
  });

  it('AC-002: two more trips: only Di 12.1.2027, with the same reason as the window', () => {
    const where = away(dienstag, ostsee, mallorca);
    expect(daysOf(bad, where, '2027-01-17')).toEqual(['2027-01-12']);
    expect(choreNextDate(bad, today, where)?.date).toBe('2027-01-12');
    const text = 'Verschoben von Di 22.12.: Enrico ist auf Reise bis Sa 9.1.2027';
    expect(choreReasons(bad, today, where).map((reason) => reason.text)).toEqual([text]);
    expect(calendar(bad, where)['2027-01-12']?.[0]?.reasons).toEqual([text]);
    expect(calendar(bad, where)[today]).toBeUndefined();
  });

  it('AC-003: Tuesday and Wednesday, away only on Tuesday: open today everywhere', () => {
    const both: Chore = { ...bad, recurrence: { type: 'weekly', every: 1, weekdays: [2, 3] } };
    const where = away(dienstag);
    expect(calendar(both, where)[today]?.map((item) => item.status)).toEqual(['open']);
    expect(dueChores([both], today, where)).toEqual([both]);
    expect(choreDueLabel(both, today, where)).toBe('heute, nach der Reise');
    expect(choreBucket(both, today, where)).toBe('today');
  });

  it('AC-003: overdue since before the trip and at home today: open today, as in „Zu tun“', () => {
    const late: Chore = { ...bad, nextDueOn: '2026-12-15' };
    const where = away(dienstag);
    expect(calendar(late, where)[today]?.map((item) => item.status)).toEqual(['open']);
    expect(dueChores([late], today, where)).toEqual([late]);
  });
});

describe('spec 0213, REQ-002 (Z14-01): a chore deleted while its window is open', () => {
  it('AC-005: nothing changed: it says the chore is gone', () => {
    expect(choreGoneMessage('Dach', undefined)).toBe('„Dach“ gibt es nicht mehr');
  });

  it('AC-006: a changed title is named, so it can be typed again', () => {
    expect(choreGoneMessage('Dach', { title: ' Dach und Rinne ' })).toBe(
      '„Dach“ gibt es nicht mehr. Nicht gespeichert: „Dach und Rinne“',
    );
  });

  it('AC-007: other changes are named in general', () => {
    expect(choreGoneMessage('Dach', { title: 'Dach' })).toBe(
      '„Dach“ gibt es nicht mehr. Deine Änderungen sind nicht gespeichert',
    );
  });
});

describe('spec 0213, REQ-004 (Z14-03): the summary starts with whose turn it is', () => {
  it('AC-012: Enrico next, Nadja 1×, Enrico 2×: „Enrico 2×, dann Nadja 1×“', () => {
    const order = rotationFrom([nadja, enrico], enrico.id);
    expect(order.map((member) => member.id)).toEqual([enrico.id, nadja.id]);
    expect(turnsSummary(order, { [enrico.id]: 2 })).toBe('Enrico 2×, dann Nadja 1×');
  });

  it('AC-013: three people keep the order of the round, starting with Nadja', () => {
    expect(rotationFrom([enrico, nadja, vera], nadja.id).map((member) => member.name)).toEqual([
      'Nadja',
      'Vera',
      'Enrico',
    ]);
  });

  it('nobody next or somebody outside the list: the order stays', () => {
    expect(rotationFrom([enrico, nadja], undefined)).toEqual([enrico, nadja]);
    expect(rotationFrom([enrico, nadja], 'fremd')).toEqual([enrico, nadja]);
  });
});

describe('spec 0216, REQ-002 (C15-04): one summary for window and agent', () => {
  it('AC-003: the order of the round from who is up, with her turns', () => {
    expect(rotationSummary([nadja, enrico], { [enrico.id]: 2 }, enrico.id)).toBe(
      'Enrico 2×, dann Nadja 1×',
    );
    expect(rotationSummary([nadja, enrico], undefined, undefined)).toBe('Nadja 1×, dann Enrico 1×');
  });
});

describe('spec 0213, REQ-009 (L14-09): a stand-in row names its day', () => {
  it('AC-019: „Fr 11.12. · Nadja vertritt Enrico (auf Reise bis So 13.12.)“', () => {
    const rotating: Chore = {
      ...bad,
      recurrence: { type: 'weekly', every: 1, weekdays: [5] },
      assignment: { type: 'rotating', memberIds: [enrico.id, nadja.id] },
      nextDueOn: '2026-12-11',
    };
    const reise = trip('t-reise', [enrico.id], '2026-12-07', '2026-12-13');
    const [reason] = choreReasons(rotating, '2026-12-03', away(reise));
    expect(reason?.line).toBe('Fr 11.12. · Nadja vertritt Enrico (auf Reise bis So 13.12.)');
    expect(reason?.text).toBe('Nadja vertritt Enrico: auf Reise bis So 13.12.');
  });
});
