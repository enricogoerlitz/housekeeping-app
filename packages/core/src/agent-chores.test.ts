import { describe, expect, it } from 'vitest';

import { parseToolCall, runTool, toolReads, type ToolData } from './agent-tools';

// Spec 0214 (K14-01, K14-03, K14-04): the agent reads chores as calendar, list and window show
// them. Wednesday, 23.12.2026; Enrico and Nadja are on Mallorca from 3. to 9.1.
const TODAY = '2026-12-23';
const ENRICO = 'e0000000-0000-4000-8000-000000000001';
const NADJA = 'e0000000-0000-4000-8000-000000000002';
const BATH = 'c0000000-0000-4000-8000-000000000001';
const BINS = 'c0000000-0000-4000-8000-000000000002';
const STAIRS = 'c0000000-0000-4000-8000-000000000003';
const BALCONY = 'c0000000-0000-4000-8000-000000000004';
const TRIP = 't0000000-0000-4000-8000-000000000001';

const weekly = (weekday: number) => ({ type: 'weekly', every: 1, weekdays: [weekday] });

function household(rows: Partial<ToolData['rows']> = {}): ToolData {
  return {
    today: TODAY,
    members: [
      { id: ENRICO, name: 'Enrico' },
      { id: NADJA, name: 'Nadja' },
    ],
    mealSlots: [],
    rows: {
      chores: [
        {
          id: BATH,
          title: 'Bad putzen',
          room: 'Bad',
          recurrence: weekly(2),
          assignment: { type: 'fixed', memberId: ENRICO },
          next_due_on: '2026-12-22',
          next_assignee_id: ENRICO,
          last_done_on: '2026-12-15',
        },
        {
          id: BINS,
          title: 'Müll rausbringen',
          recurrence: weekly(4),
          assignment: { type: 'fixed', memberId: ENRICO },
          next_due_on: '2026-12-24',
          next_assignee_id: ENRICO,
        },
        {
          id: STAIRS,
          title: 'Treppe putzen',
          recurrence: weekly(1),
          assignment: { type: 'rotating', memberIds: [ENRICO, NADJA], turns: { [ENRICO]: 2 } },
          next_due_on: '2026-12-28',
          next_assignee_id: ENRICO,
        },
        {
          id: BALCONY,
          title: 'Balkon gießen',
          recurrence: { type: 'flexible', everyDays: 3 },
          assignment: { type: 'anyone' },
          active_months: [4, 5, 6, 7, 8, 9],
          last_done_on: '2026-09-30',
          next_due_on: '2026-10-03',
        },
      ],
      chore_events: [],
      trips: [{ id: TRIP, from_on: '2027-01-03', to_on: '2027-01-09', draft: false, kind: 'trip' }],
      trip_members: [
        { id: 'm1', trip_id: TRIP, member_id: ENRICO },
        { id: 'm2', trip_id: TRIP, member_id: NADJA },
      ],
      ...rows,
    },
  };
}

const run = (name: string, args: unknown, data: ToolData) => {
  const call = parseToolCall(name, JSON.stringify(args));
  return JSON.parse(runTool(call, data, 't1').output) as Record<string, unknown>;
};

describe('spec 0214: chores in the calendar as the household row shows them', () => {
  it('AC-001: next week names the weekly chores on each of their days (K14-01)', () => {
    const out = run('calendar', { from: '2026-12-28', to: '2027-01-03' }, household());
    expect(out.chores).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ date: '2026-12-28', title: 'Treppe putzen', people: ['Enrico'] }),
        expect.objectContaining({ date: '2026-12-29', title: 'Bad putzen', people: ['Enrico'] }),
        expect.objectContaining({ date: '2026-12-31', title: 'Müll rausbringen' }),
      ]),
    );
    expect(out).not.toHaveProperty('chores_due');
  });

  it('AC-002: „Zu tun“ of today comes along, overdue first, also for a later week (K14-01)', () => {
    const data = household();
    const chores = data.rows.chores ?? [];
    data.rows.chores = chores.map((row) =>
      row.id === BINS ? { ...row, next_due_on: TODAY } : row,
    );
    const out = run('calendar', { from: '2026-12-28', to: '2027-01-03' }, data);
    expect(out.chores_to_do).toEqual([
      { id: BATH, title: 'Bad putzen', due: 'fällig seit gestern', people: ['Enrico'] },
      { id: BINS, title: 'Müll rausbringen', due: 'heute', people: ['Enrico'] },
    ]);
  });

  it('AC-002: a range in the past has no overdue chores, but what was done', () => {
    const data = household({
      chore_events: [
        {
          id: 'ev1',
          chore_id: BATH,
          title: 'Bad putzen',
          kind: 'done',
          done_on: '2026-12-15',
          done_by: NADJA,
          created_at: '2026-12-15T10:00:00Z',
        },
      ],
    });
    const out = run('calendar', { from: '2026-12-14', to: '2026-12-20' }, data);
    expect(out).not.toHaveProperty('chores_to_do');
    expect(out.chores).toEqual([
      expect.objectContaining({
        date: '2026-12-15',
        title: 'Bad putzen',
        status: 'erledigt',
        people: ['Nadja'],
      }),
    ]);
  });

  it('AC-005: during the trip of both nobody does the stairs (K14-03)', () => {
    const out = run('calendar', { from: '2027-01-04', to: '2027-01-04' }, household());
    expect(out.chores).toEqual([]);
    expect(out.trips).toEqual([
      expect.objectContaining({ from_on: '2027-01-03', people: ['Enrico', 'Nadja'] }),
    ]);
  });

  it('reads the history and the trips for it', () => {
    const tables = toolReads(
      parseToolCall('calendar', '{"from":"2026-12-28","to":"2027-01-03"}'),
      TODAY,
    ).map((read) => read.table);
    expect(tables).toEqual(
      expect.arrayContaining(['chores', 'chore_events', 'trips', 'trip_members']),
    );
  });
});

describe('spec 0214: list_chores says what the window says', () => {
  const chore = (title: string, args: Record<string, unknown> = {}) => {
    const out = run('list_chores', { query: title, ...args }, household());
    return (out.items as Record<string, unknown>[])[0] ?? {};
  };

  it('AC-003: Durchgänge: whose turn, how often, and the next times after the trip (K14-03)', () => {
    const stairs = chore('Treppe', { fields: ['title', 'turn', 'assignment', 'upcoming'] });
    expect(stairs.turn).toBe('dran: Enrico (1 von 2)');
    expect(stairs.assignment).toBe('abwechselnd Enrico 2×, dann Nadja 1×');
    const upcoming = stairs.upcoming as { date: string; people: string[] }[];
    expect(upcoming[0]).toEqual(
      expect.objectContaining({ date: '2026-12-28', people: ['Enrico'] }),
    );
    // Not during the trip; Enrico's second time comes after it, then Nadja.
    expect(upcoming.some((day) => day.date >= '2027-01-03' && day.date <= '2027-01-09')).toBe(
      false,
    );
    expect(upcoming[1]?.people).toEqual(['Enrico']);
    expect((upcoming[1]?.date ?? '') > '2027-01-09').toBe(true);
    expect(upcoming[2]?.people).toEqual(['Nadja']);
  });

  it('AC-004: a seasonal chore says it pauses until April, by default (K14-04)', () => {
    expect(chore('Balkon').status).toBe('Pausiert – wieder ab April');
  });

  it('AC-004: an overdue chore says since when by default', () => {
    expect(chore('Bad').status).toBe('Fällig seit gestern (Di 22.12.)');
  });

  it('AC-003: without Durchgänge the assignment stays as before; fixed has no turn', () => {
    const data = household();
    const rows = data.rows.chores ?? [];
    const plain = {
      ...data,
      rows: {
        ...data.rows,
        chores: rows.map((row) =>
          row.id === STAIRS
            ? { ...row, assignment: { type: 'rotating', memberIds: [ENRICO, NADJA] } }
            : row,
        ),
      },
    };
    const items = run('list_chores', { fields: ['title', 'turn', 'assignment'] }, plain)
      .items as Record<string, unknown>[];
    expect(items.find((item) => item.title === 'Treppe putzen')).toEqual({
      title: 'Treppe putzen',
      turn: 'dran: Enrico',
      assignment: 'abwechselnd Enrico, Nadja',
    });
    expect(items.find((item) => item.title === 'Bad putzen')?.turn).toBeNull();
  });

  // Spec 0216, C15-04: the order starts with who is up, as the window's line and steppers do.
  it('spec 0216, AC-003/AC-004: „abwechselnd …“ starts with who is up, as in the window', () => {
    const data = household();
    const rows = data.rows.chores ?? [];
    const swapped = (assignment: Record<string, unknown>) => ({
      ...data,
      rows: {
        ...data.rows,
        chores: rows.map((row) =>
          row.id === STAIRS ? { ...row, assignment, next_assignee_id: ENRICO } : row,
        ),
      },
    });
    const assignment = (input: ToolData) =>
      (
        run('list_chores', { fields: ['title', 'assignment'] }, input).items as Record<
          string,
          unknown
        >[]
      ).find((item) => item.title === 'Treppe putzen')?.assignment;
    expect(
      assignment(swapped({ type: 'rotating', memberIds: [NADJA, ENRICO], turns: { [ENRICO]: 2 } })),
    ).toBe('abwechselnd Enrico 2×, dann Nadja 1×');
    expect(assignment(swapped({ type: 'rotating', memberIds: [NADJA, ENRICO] }))).toBe(
      'abwechselnd Enrico, Nadja',
    );
  });

  it('AC-006: a date a trip moved is the day list and calendar show, also for the filters', () => {
    const data = household();
    const rows = data.rows.chores ?? [];
    // Stored on Monday 4.1., in the trip of both: list, window and calendar say Monday 11.1.
    data.rows.chores = rows.map((row) =>
      row.id === STAIRS ? { ...row, next_due_on: '2027-01-04' } : row,
    );
    const items = run('list_chores', { fields: ['title', 'next_due_on'] }, data).items;
    expect(items).toEqual(
      expect.arrayContaining([{ title: 'Treppe putzen', next_due_on: '2027-01-11' }]),
    );
    const before = run('list_chores', { due_before: '2027-01-08', fields: ['title'] }, data)
      .items as Record<string, unknown>[];
    expect(before.map((item) => item.title)).not.toContain('Treppe putzen');
  });

  it('AC-006: a date in a trip that is over moves on and is not overdue', () => {
    const data = household({
      trips: [{ id: TRIP, from_on: '2026-12-21', to_on: '2026-12-22', draft: false, kind: 'trip' }],
    });
    const rows = data.rows.chores ?? [];
    data.rows.chores = rows.map((row) =>
      row.id === STAIRS ? { ...row, next_due_on: '2026-12-21' } : row,
    );
    const items = run('list_chores', { fields: ['title', 'next_due_on', 'overdue'] }, data)
      .items as Record<string, unknown>[];
    expect(items.find((item) => item.title === 'Treppe putzen')).toEqual({
      title: 'Treppe putzen',
      next_due_on: '2026-12-28',
      overdue: false,
    });
    const overdue = run('list_chores', { overdue: true, fields: ['title'] }, data).items as Record<
      string,
      unknown
    >[];
    expect(overdue.map((item) => item.title)).not.toContain('Treppe putzen');
  });

  it('a broken stored rhythm does not break the list', () => {
    const data = household({
      chores: [{ id: 'x', title: 'Kaputt', recurrence: 'weekly', assignment: null }],
    });
    const items = run('list_chores', { fields: ['title', 'status', 'upcoming'] }, data).items;
    expect(items).toEqual([{ title: 'Kaputt', status: null, upcoming: [] }]);
  });
});
