// Spec 0138 "Sport: Ziele": goals on the diff path. An own goal only the person writes, a shared one
// every member; „Rückgängig“ for deleting and archiving; former members' goals are only deleted.
import { describe, expect, it } from 'vitest';

import { onWriteRejected, WRITE_REJECTED_MESSAGE } from './backend';
import { H, withBackend } from './backend-test-helpers';
import {
  archiveSportGoal,
  createSportGoal,
  deleteSportGoal,
  resumeSportGoal,
  updateSportGoal,
} from './commands-goals';
import { ENRICO, NADJA } from './seed/demo';
import { getData, getState, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const goals = () => getData().sportGoals;
const weekly = { kind: 'frequency' as const, shared: false, period: 'week' as const, target: 3 };

describe('setting goals (REQ-001 to REQ-004)', () => {
  it('AC-001: „3 × pro Woche“ is saved and sent, Nadja sees it', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createSportGoal({ ...weekly, startsOn: '2026-12-07' });
    expect(goals()).toMatchObject([
      { id, memberId: ENRICO, shared: false, kind: 'frequency', target: 3 },
    ]);
    await fx.settle(nadja);
    expect(fx.calls.map((call) => call.fn)).toEqual(['applyChanges']);
    expect(fx.server.rows(H, 'sport_goals')).toMatchObject([
      {
        id,
        member_id: ENRICO,
        shared: false,
        kind: 'frequency',
        period: 'week',
        metric: null,
        target: 3,
        starts_on: '2026-12-07',
        ends_on: null,
        archived_on: null,
      },
    ]);
    expect(fx.nadjaData(nadja).sportGoals).toMatchObject([{ id, memberId: ENRICO, target: 3 }]);
  });

  it('AC-006, AC-010: a Leistungsziel of the person, a shared Mengenziel without a person', async () => {
    await fx.startEnrico();
    createSportGoal({
      kind: 'performance',
      shared: false,
      metric: 'weight',
      exerciseId: '00000000-0000-4000-8000-000000000500',
      exerciseName: 'Bankdrücken',
      target: 90,
      startsOn: getState().today,
      endsOn: '2099-03-31',
    });
    createSportGoal({
      kind: 'amount',
      shared: true,
      metric: 'km',
      period: 'year',
      target: 400,
      startsOn: '2099-01-01',
      endsOn: '2099-12-31',
    });
    await fx.settle();
    expect(fx.server.rows(H, 'sport_goals')).toMatchObject([
      { member_id: ENRICO, kind: 'performance', exercise_name: 'Bankdrücken', target: 90 },
      { member_id: null, shared: true, kind: 'amount', metric: 'km', target: 400 },
    ]);
  });

  it('AC-002, AC-008, AC-011: invalid drafts are refused before anything is sent, and by the server', async () => {
    await fx.startEnrico();
    expect(() => createSportGoal({ ...weekly, target: 15, startsOn: '2026-12-07' })).toThrow(
      'Zwischen 1 und 14',
    );
    expect(() =>
      createSportGoal({
        kind: 'performance',
        shared: true,
        metric: 'weight',
        exerciseId: '00000000-0000-4000-8000-000000000500',
        exerciseName: 'Bankdrücken',
        target: 90,
        startsOn: getState().today,
        endsOn: '2099-03-31',
      }),
    ).toThrow('Ein Leistungsziel gehört einer Person');
    await fx.settle();
    expect(fx.calls).toEqual([]);
    await expect(
      fx.server.transport(ENRICO).applyChanges(H, [
        {
          kind: 'insert',
          table: 'sport_goals',
          row: {
            id: 'g-bad',
            member_id: ENRICO,
            shared: false,
            kind: 'frequency',
            period: 'week',
            target: 15,
            starts_on: '2026-12-07',
          },
        },
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('AC-015: offline it is refused, nothing is queued', async () => {
    await fx.startEnrico();
    fx.environment.setOnline(false);
    expect(() => createSportGoal({ ...weekly, startsOn: '2026-12-07' })).toThrow(OfflineError);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });
});

describe('changing, deleting, archiving (REQ-005, REQ-006)', () => {
  it('AC-012: a changed value reaches Nadja; kind and person stay', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createSportGoal({ ...weekly, startsOn: '2026-12-07' });
    await fx.settle(nadja);
    updateSportGoal(id, {
      ...weekly,
      kind: 'amount',
      shared: true,
      target: 4,
      startsOn: '2026-12-07',
    });
    await fx.settle(nadja);
    expect(fx.server.row(H, 'sport_goals', id)).toMatchObject({
      target: 4,
      kind: 'frequency',
      shared: false,
      member_id: ENRICO,
    });
    expect(fx.nadjaData(nadja).sportGoals).toMatchObject([{ id, target: 4 }]);
  });

  it('AC-013: deleted, „Rückgängig“ brings it back with the same values', async () => {
    await fx.startEnrico();
    const id = createSportGoal({ ...weekly, startsOn: '2026-12-07' });
    await fx.settle();
    const undo = deleteSportGoal(id);
    await fx.settle();
    expect(fx.server.rows(H, 'sport_goals')).toEqual([]);
    expect(goals()).toEqual([]);
    undo?.();
    await fx.settle();
    expect(fx.server.rows(H, 'sport_goals')).toMatchObject([{ id, target: 3, member_id: ENRICO }]);
  });

  it('AC-018: archived with „Rückgängig“, and taken up again', async () => {
    await fx.startEnrico();
    const id = createSportGoal({ ...weekly, startsOn: '2026-12-07' });
    await fx.settle();
    const undo = archiveSportGoal(id);
    await fx.settle();
    expect(fx.server.row(H, 'sport_goals', id)?.archived_on).toBe(getState().today);
    undo();
    await fx.settle();
    expect(fx.server.row(H, 'sport_goals', id)?.archived_on).toBeNull();
    archiveSportGoal(id);
    await fx.settle();
    resumeSportGoal(id);
    await fx.settle();
    expect(goals()[0]?.archivedOn).toBeUndefined();
  });

  it("AC-014: Nadja's goal is read-only for Enrico, in the app and at the server", async () => {
    await fx.startEnrico();
    await fx.server.transport(NADJA).applyChanges(H, [
      {
        kind: 'insert',
        table: 'sport_goals',
        row: {
          id: 'g-n',
          member_id: NADJA,
          shared: false,
          kind: 'frequency',
          period: 'week',
          target: 2,
          starts_on: '2026-12-07',
        },
      },
    ]);
    await fx.settle();
    expect(() => updateSportGoal('g-n', { ...weekly, startsOn: '2026-12-07' })).toThrow(
      'Nur die Person selbst kann ihr Ziel ändern.',
    );
    expect(() => deleteSportGoal('g-n')).toThrow('Nur die Person selbst kann ihr Ziel ändern.');
    expect(() => archiveSportGoal('g-n')).toThrow('Nur die Person selbst kann ihr Ziel ändern.');
    const transport = fx.server.transport(ENRICO);
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'insert',
          table: 'sport_goals',
          row: {
            id: 'g-x',
            member_id: NADJA,
            shared: false,
            kind: 'frequency',
            period: 'week',
            target: 2,
            starts_on: '2026-12-07',
          },
        },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      transport.applyChanges(H, [
        { kind: 'patch', table: 'sport_goals', id: 'g-n', changes: { target: 5 } },
      ]),
    ).rejects.toMatchObject({ code: 'row_not_found' });
    await transport.applyChanges(H, [{ kind: 'delete', table: 'sport_goals', id: 'g-n' }]);
    expect(fx.server.row(H, 'sport_goals', 'g-n')?.target).toBe(2);
  });

  it('REQ-004: a shared goal of Nadja Enrico changes, archives and deletes with „Rückgängig“', async () => {
    await fx.startEnrico();
    await fx.server.transport(NADJA).applyChanges(H, [
      {
        kind: 'insert',
        table: 'sport_goals',
        row: {
          id: 'g-s',
          member_id: null,
          shared: true,
          kind: 'frequency',
          period: 'month',
          target: 10,
          starts_on: '2026-12-01',
        },
      },
    ]);
    await fx.settle();
    updateSportGoal('g-s', {
      kind: 'frequency',
      shared: true,
      period: 'month',
      target: 12,
      startsOn: '2026-12-01',
    });
    await fx.settle();
    expect(fx.server.row(H, 'sport_goals', 'g-s')?.target).toBe(12);
    const undo = deleteSportGoal('g-s');
    await fx.settle();
    expect(undo).toBeDefined();
    undo?.();
    await fx.settle();
    expect(fx.server.row(H, 'sport_goals', 'g-s')).toMatchObject({ shared: true, member_id: null });
  });
});

describe('former members (REQ-014)', () => {
  it('AC-038, AC-039: her goal stays without the person; Enrico deletes it, no „Rückgängig“', async () => {
    await fx.startEnrico();
    await fx.server.transport(NADJA).applyChanges(H, [
      {
        kind: 'insert',
        table: 'sport_goals',
        row: {
          id: 'g-n',
          member_id: NADJA,
          shared: false,
          kind: 'frequency',
          period: 'week',
          target: 2,
          starts_on: '2026-12-07',
        },
      },
    ]);
    await fx.server.transport(NADJA).removeMember(H, NADJA);
    await fx.settle();
    expect(goals()).toMatchObject([{ id: 'g-n', memberId: null, shared: false }]);
    expect(() => updateSportGoal('g-n', { ...weekly, startsOn: '2026-12-07' })).toThrow(
      'Ehemaliges Mitglied – das Ziel lässt sich nur noch löschen.',
    );
    expect(() => archiveSportGoal('g-n')).toThrow(
      'Ehemaliges Mitglied – das Ziel lässt sich nur noch löschen.',
    );
    expect(deleteSportGoal('g-n')).toBeUndefined();
    await fx.settle();
    expect(fx.server.rows(H, 'sport_goals')).toEqual([]);
    expect(goals()).toEqual([]);
  });

  it("AC-039: nobody changes a former member's goal or creates one at the server", async () => {
    await fx.startEnrico();
    fx.server.insertRows(H, {
      sport_goals: [
        {
          id: 'g-old',
          member_id: null,
          shared: false,
          kind: 'frequency',
          period: 'week',
          target: 2,
          starts_on: '2026-10-05',
        },
      ],
    });
    const transport = fx.server.transport(ENRICO);
    await expect(
      transport.applyChanges(H, [
        { kind: 'patch', table: 'sport_goals', id: 'g-old', changes: { target: 3 } },
      ]),
    ).rejects.toMatchObject({ code: 'row_not_found' });
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'insert',
          table: 'sport_goals',
          row: {
            id: 'g-new',
            member_id: null,
            shared: false,
            kind: 'frequency',
            period: 'week',
            target: 2,
            starts_on: '2026-10-05',
          },
        },
      ]),
    ).rejects.toMatchObject({ code: '42501' });
  });
});

describe('a refused write (Risiken)', () => {
  it('the server refuses a new goal: it springs back in the cache with the message', async () => {
    const rejected: string[] = [];
    const stop = onWriteRejected((message) => rejected.push(message));
    try {
      await fx.startEnrico();
      fx.server.failNext('apply_changes', new TransportError('permanent', '23514', 400));
      const id = createSportGoal({ ...weekly, startsOn: '2026-12-07' });
      expect(goals().map((goal) => goal.id)).toEqual([id]);
      await fx.settle();
      expect(goals()).toEqual([]);
      expect(rejected).toEqual([WRITE_REJECTED_MESSAGE]);
      expect(fx.server.rows(H, 'sport_goals')).toEqual([]);
    } finally {
      stop();
    }
  });
});
