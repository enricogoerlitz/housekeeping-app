import { describe, expect, it } from 'vitest';

import { choreDraftFrom, choreFieldsOf, newChoreDraft } from './chore-form';
import { choreTurnLabel, choreTurnPlace, choreTurnPosition, choreTurnText } from './chore-schedule';
import { completionOutcome, reassignOutcome, rotationTurns, turnsSummary } from './chores';
import { householdRow } from './household-row';
import { enrico, nadja, vera, withoutTrips } from './test-fixtures';
import type { Assignment, Chore, ChoreEvent, Id } from './types';

// Spec 0206: "Abwechselnd" with Durchgänge, e.g. Enrico twice, then Nadja once.
// Friday, 20 November 2026.
const today = '2026-11-20';
const members = [enrico, nadja];
const home = withoutTrips(members);

const rotating = (turns?: Record<Id, unknown>): Assignment =>
  ({
    type: 'rotating',
    memberIds: [enrico.id, nadja.id],
    ...(turns && { turns }),
  }) as Assignment;

const bath = (partial: Partial<Chore> = {}): Chore => ({
  id: 'bad',
  title: 'Bad putzen',
  recurrence: { type: 'weekly', every: 1, weekdays: [1] },
  assignment: rotating({ [enrico.id]: 2 }),
  effort: 3,
  nextDueOn: today,
  nextAssigneeId: enrico.id,
  ...partial,
});

let booked = 0;
/** An entry of "Bad putzen", booked after every entry made before it in the test. */
function entry(doneBy: Id, kind: 'done' | 'skipped' = 'done', choreId = 'bad'): ChoreEvent {
  booked += 1;
  return {
    id: `e${booked}`,
    choreId,
    title: 'Bad putzen',
    kind,
    doneOn: today,
    doneBy,
    createdAt: `2026-11-20T10:${String(booked).padStart(2, '0')}:00Z`,
  };
}

const done = (chore: Chore, doneBy: Id, events: ChoreEvent[]) =>
  completionOutcome(chore, { kind: 'done', doneOn: today, doneBy }, events).nextAssigneeId;

describe('spec 0206, REQ-001: Durchgänge are read safely', () => {
  it('AC-004: 0, 12, 2.5 and text count as 1×, 9×, 2× and 1×; missing as 1×', () => {
    expect(rotationTurns(rotating({ [enrico.id]: 0 }), enrico.id)).toBe(1);
    expect(rotationTurns(rotating({ [enrico.id]: 12 }), enrico.id)).toBe(9);
    expect(rotationTurns(rotating({ [enrico.id]: 2.5 }), enrico.id)).toBe(2);
    expect(rotationTurns(rotating({ [enrico.id]: 'drei' }), enrico.id)).toBe(1);
    expect(rotationTurns(rotating({ [enrico.id]: 3 }), nadja.id)).toBe(1);
    expect(rotationTurns(rotating(), enrico.id)).toBe(1);
    expect(rotationTurns({ type: 'fixed', memberId: enrico.id }, enrico.id)).toBe(1);
  });

  it('AC-001: without Durchgänge the summary is „Enrico 1×, dann Nadja 1×“', () => {
    expect(turnsSummary(members, undefined)).toBe('Enrico 1×, dann Nadja 1×');
  });

  it('AC-005: three members read „Enrico 3×, dann Nadja 1×, dann Vera 2×“', () => {
    expect(turnsSummary([enrico, nadja, vera], { [enrico.id]: 3, [vera.id]: 2 })).toBe(
      'Enrico 3×, dann Nadja 1×, dann Vera 2×',
    );
  });
});

describe('spec 0206, REQ-002: who is next', () => {
  it('AC-006: Enrico 2×, nothing done yet: after Enrico it is Enrico again', () => {
    expect(done(bath(), enrico.id, [])).toBe(enrico.id);
  });

  it('AC-007: after Enrico’s second time it is Nadja; after Nadja Enrico', () => {
    expect(done(bath(), enrico.id, [entry(enrico.id)])).toBe(nadja.id);
    const history = [entry(enrico.id), entry(enrico.id)];
    expect(done(bath({ nextAssigneeId: nadja.id }), nadja.id, history)).toBe(enrico.id);
  });

  it('AC-008: a skipped entry neither counts nor breaks the run', () => {
    expect(done(bath(), enrico.id, [entry(enrico.id), entry(nadja.id, 'skipped')])).toBe(nadja.id);
  });

  it('AC-009: a helper outside the rotation neither counts nor breaks the run, and keeps the turn', () => {
    const history = [entry(enrico.id), entry(vera.id)];
    expect(done(bath(), enrico.id, history)).toBe(nadja.id);
    expect(done(bath(), vera.id, [entry(enrico.id)])).toBe(enrico.id);
  });

  it('AC-010: without Durchgänge it alternates after every time, as before', () => {
    const plain = bath({ assignment: rotating() });
    expect(done(plain, enrico.id, [])).toBe(nadja.id);
    expect(done(plain, enrico.id, [entry(enrico.id)])).toBe(nadja.id);
  });

  it('counts only the entries of this chore and the run of the latest person', () => {
    const history = [entry(enrico.id), entry(nadja.id), entry(enrico.id, 'done', 'andere')];
    expect(done(bath(), enrico.id, history)).toBe(enrico.id);
  });

  it('a skip keeps the turn, also in the middle of a run', () => {
    const outcome = completionOutcome(
      bath(),
      { kind: 'skipped', doneOn: today, doneBy: enrico.id },
      [entry(enrico.id)],
    );
    expect(outcome.nextAssigneeId).toBe(enrico.id);
  });

  it('AC-012: „Erledigt von“ Nadja on Enrico’s first entry counts from the state before it', () => {
    const first: ChoreEvent = { ...entry(enrico.id), previous: { nextAssigneeId: enrico.id } };
    const chore = bath({ nextAssigneeId: enrico.id });
    expect(
      reassignOutcome({ chore, events: [first], eventId: first.id, doneBy: nadja.id }),
    ).toEqual({ nextAssigneeId: enrico.id });
    const second: ChoreEvent = { ...entry(enrico.id), previous: { nextAssigneeId: enrico.id } };
    expect(
      reassignOutcome({ chore, events: [first, second], eventId: second.id, doneBy: enrico.id }),
    ).toEqual({ nextAssigneeId: nadja.id });
  });

  it('AC-013: Enrico done once of 3×, now set to 2×: his next time hands on to Nadja', () => {
    const history = [entry(enrico.id)];
    expect(done(bath({ assignment: rotating({ [enrico.id]: 3 }) }), enrico.id, history)).toBe(
      enrico.id,
    );
    expect(done(bath(), enrico.id, history)).toBe(nadja.id);
  });
});

describe('spec 0206, REQ-003: the forecast follows the Durchgänge', () => {
  it('AC-014: weekly on Monday, Enrico 2×, Nadja 1×: Enrico, Enrico, Nadja', () => {
    const chore = bath({ nextDueOn: '2026-11-23' });
    const row = householdRow({
      chores: [chore],
      events: [],
      members,
      trips: [],
      from: '2026-11-21',
      to: '2026-12-13',
      today,
    });
    const who = (date: string) => row[date]?.[0]?.memberIds;
    expect(who('2026-11-23')).toEqual([enrico.id]);
    expect(who('2026-11-30')).toEqual([enrico.id]);
    expect(who('2026-12-07')).toEqual([nadja.id]);
  });

  it('the forecast starts from the run in the history', () => {
    const chore = bath({ nextDueOn: '2026-11-23' });
    const row = householdRow({
      chores: [chore],
      events: [entry(enrico.id)],
      members,
      trips: [],
      from: '2026-11-21',
      to: '2026-12-06',
      today,
    });
    expect(row['2026-11-23']?.[0]?.memberIds).toEqual([enrico.id]);
    expect(row['2026-11-30']?.[0]?.memberIds).toEqual([nadja.id]);
  });
});

describe('spec 0206, REQ-004: „1 von 2“', () => {
  it('AC-015: Enrico 2× is „dran: Enrico (1 von 2)“, after his first time „(2 von 2)“', () => {
    expect(choreTurnText(bath(), today, home, [])).toBe('dran: Enrico (1 von 2)');
    expect(choreTurnLabel(bath(), today, home, [])).toBe('dran: Enrico (1 von 2)');
    expect(choreTurnText(bath(), today, home, [entry(enrico.id)])).toBe('dran: Enrico (2 von 2)');
    expect(choreTurnPosition(bath(), [entry(enrico.id)])).toEqual({ position: 2, of: 2 });
  });

  it('AC-011: taking Enrico’s entry back is the state before: „1 von 2“ again', () => {
    expect(choreTurnText(bath(), today, home, [])).toBe('dran: Enrico (1 von 2)');
  });

  it('AC-016: Nadja 1× shows no position', () => {
    const chore = bath({ nextAssigneeId: nadja.id });
    expect(choreTurnText(chore, today, home, [entry(enrico.id), entry(enrico.id)])).toBe(
      'dran: Nadja',
    );
    expect(choreTurnPosition(chore, [])).toBeUndefined();
  });

  it('AC-017: a stand-in shows no position', () => {
    const away = {
      members,
      trips: [
        {
          id: 't',
          from: '2026-11-19',
          to: '2026-11-22',
          members: [{ id: 'tm', memberId: enrico.id }],
        },
      ],
    };
    expect(choreTurnText(bath(), today, away, [])).toBe('dran: Nadja (für Enrico, unterwegs)');
  });

  it('AC-018: a run longer than the Durchgänge shows „(2 von 2)“', () => {
    const history = [entry(enrico.id), entry(enrico.id), entry(enrico.id)];
    expect(choreTurnText(bath(), today, home, history)).toBe('dran: Enrico (2 von 2)');
  });

  it('AC-015, AC-016, AC-017: the rows show „1 von 2“ only for the person herself with several Durchgänge', () => {
    expect(choreTurnPlace(bath(), today, home, [])).toBe('1 von 2');
    expect(choreTurnPlace(bath({ nextAssigneeId: nadja.id }), today, home, [])).toBeUndefined();
    const away = {
      members,
      trips: [{ id: 't', from: today, to: today, members: [{ id: 'tm', memberId: enrico.id }] }],
    };
    expect(choreTurnPlace(bath(), today, away, [])).toBeUndefined();
  });

  it('without the history the text is as before', () => {
    expect(choreTurnText(bath({ assignment: rotating() }), today, home)).toBe('dran: Enrico');
  });
});

describe('spec 0206, REQ-001: the form', () => {
  it('AC-001: a new chore has no Durchgänge and saves none', () => {
    const draft = newChoreDraft(today, enrico.id);
    expect(draft.turns).toEqual({});
    expect(choreFieldsOf(draft, members).assignment).toEqual({
      type: 'rotating',
      memberIds: [enrico.id, nadja.id],
    });
  });

  it('AC-002: Enrico 3× is saved without the 1× of Nadja and fills the form again', () => {
    const draft = {
      ...choreDraftFrom(bath(), today, enrico.id),
      turns: { [enrico.id]: 3, [nadja.id]: 1 },
      touched: { rhythm: false, assignment: true, season: false, nextDue: false },
    };
    const fields = choreFieldsOf(draft, members, bath());
    expect(fields.assignment).toEqual({
      type: 'rotating',
      memberIds: [enrico.id, nadja.id],
      turns: { [enrico.id]: 3 },
    });
    const saved = bath({ assignment: fields.assignment });
    expect(choreDraftFrom(saved, today, enrico.id).turns).toEqual({ [enrico.id]: 3 });
  });

  it('Durchgänge of someone who left are not saved', () => {
    const draft = {
      ...newChoreDraft(today, enrico.id),
      turns: { [enrico.id]: 2, weg: 4 },
      touched: { rhythm: false, assignment: true, season: false, nextDue: false },
    };
    expect(choreFieldsOf(draft, members).assignment).toEqual({
      type: 'rotating',
      memberIds: [enrico.id, nadja.id],
      turns: { [enrico.id]: 2 },
    });
  });
});
