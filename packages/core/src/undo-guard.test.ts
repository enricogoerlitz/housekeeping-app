import { describe, expect, it } from 'vitest';

import type { TableRows } from './sync-delta';
import { changedSince, settledRows, undoConflict, undoRefusedMessage } from './undo-guard';

// Spec 0191, REQ-003 (Z11-02): "Rückgängig" only takes back what nobody changed since.

const move = {
  kind: 'patch' as const,
  table: 'meal_plan_entries',
  id: 'suppe',
  changes: { date: '2026-12-24' },
};
const cook = {
  kind: 'patch' as const,
  table: 'meal_plan_entries',
  id: 'suppe',
  changes: { cook_id: 'nadja' },
};

function base(row?: Record<string, unknown>): TableRows {
  return { meal_plan_entries: row ? { suppe: { id: 'suppe', ...row } } : {} };
}

const members = [
  { id: 'enrico', name: 'Enrico' },
  { id: 'nadja', name: 'Nadja' },
];

describe('settledRows', () => {
  it('remembers updated_at of every touched row, null for a row that is gone', () => {
    const ops = [
      move,
      { kind: 'insert' as const, table: 'meal_plan_entries', row: { id: 'neu' } },
      { kind: 'delete' as const, table: 'meal_plan_entries', id: 'alt' },
    ];
    const rows: TableRows = {
      meal_plan_entries: {
        suppe: { id: 'suppe', updated_at: 't1' },
        neu: { id: 'neu', updated_at: 't2' },
      },
    };
    expect(settledRows(ops, rows)).toEqual({
      'meal_plan_entries:suppe': 't1',
      'meal_plan_entries:neu': 't2',
      'meal_plan_entries:alt': null,
    });
  });
});

describe('undoConflict (spec 0191, REQ-003)', () => {
  it('AC-007: Enrico moved it after Nadja → conflict naming Enrico', () => {
    const entries = [{ ops: [move], settled: { 'meal_plan_entries:suppe': 't1' } }];
    const now = base({ updated_at: 't2', updated_by: 'enrico' });
    expect(undoConflict(entries, now)).toEqual({
      table: 'meal_plan_entries',
      id: 'suppe',
      kind: 'changed',
      updatedBy: 'enrico',
    });
  });

  it('AC-008: nobody changed it since → no conflict', () => {
    const entries = [{ ops: [move], settled: { 'meal_plan_entries:suppe': 't1' } }];
    expect(undoConflict(entries, base({ updated_at: 't1' }))).toBeUndefined();
  });

  it('AC-009: the own later change of the same row counts, not the earlier one', () => {
    // Newest first: the cook (t2) after the move (t1).
    const entries = [
      { ops: [cook], settled: { 'meal_plan_entries:suppe': 't2' } },
      { ops: [move], settled: { 'meal_plan_entries:suppe': 't1' } },
    ];
    expect(undoConflict(entries, base({ updated_at: 't2' }))).toBeUndefined();
  });

  it('AC-009: … and an own later change not yet confirmed leaves the row unchecked', () => {
    const entries = [
      { ops: [cook] },
      { ops: [move], settled: { 'meal_plan_entries:suppe': 't1' } },
    ];
    expect(undoConflict(entries, base({ updated_at: 't9' }))).toBeUndefined();
  });

  it('AC-010: deleted meanwhile → conflict "deleted"', () => {
    const entries = [{ ops: [move], settled: { 'meal_plan_entries:suppe': 't1' } }];
    expect(undoConflict(entries, base())).toEqual({
      table: 'meal_plan_entries',
      id: 'suppe',
      kind: 'deleted',
    });
  });

  it('AC-011: an own change not yet confirmed by a pull → undo as before', () => {
    expect(undoConflict([{ ops: [move] }], base({ updated_at: 't9' }))).toBeUndefined();
  });

  it('an own delete whose row came back counts as changed', () => {
    const entries = [
      {
        ops: [{ kind: 'delete' as const, table: 'meal_plan_entries', id: 'suppe' }],
        settled: { 'meal_plan_entries:suppe': null },
      },
    ];
    expect(undoConflict(entries, base({ updated_at: 't3' }))?.kind).toBe('changed');
    expect(undoConflict(entries, base())).toBeUndefined();
  });
});

describe('undoRefusedMessage', () => {
  it('AC-007: names the other member', () => {
    expect(
      undoRefusedMessage(
        { table: 't', id: 'x', kind: 'changed', updatedBy: 'enrico' },
        'nadja',
        members,
      ),
    ).toBe('Inzwischen von Enrico geändert – nichts rückgängig gemacht');
  });

  it('AC-012: unknown or oneself (another device) → without a name', () => {
    const changed = { table: 't', id: 'x', kind: 'changed' as const };
    expect(undoRefusedMessage(changed, 'nadja', members)).toBe(
      'Inzwischen geändert – nichts rückgängig gemacht',
    );
    expect(undoRefusedMessage({ ...changed, updatedBy: 'nadja' }, 'nadja', members)).toBe(
      'Inzwischen geändert – nichts rückgängig gemacht',
    );
    expect(undoRefusedMessage({ ...changed, updatedBy: 'weg' }, 'nadja', members)).toBe(
      'Inzwischen geändert – nichts rückgängig gemacht',
    );
  });

  it('AC-010: deleted', () => {
    expect(undoRefusedMessage({ table: 't', id: 'x', kind: 'deleted' }, 'nadja', members)).toBe(
      'Inzwischen gelöscht – nichts rückgängig gemacht',
    );
  });
});

// Spec 0221: a "Rückgängig" that deletes what the own action made compares its content.
describe('changedSince (spec 0221)', () => {
  const seen = {
    id: 'w',
    name: 'Push',
    track: undefined as object | null | undefined,
    editedAt: 't1',
    updatedBy: null as string | null,
    exercises: [{ id: 'x', sets: [{ id: 's', reps: 8, weightKg: 60 }] }],
  };

  it('AC-002: only confirmed by the server (stamps, key order, empty values) → unchanged', () => {
    const now = {
      ...seen,
      track: null,
      routes: [],
      editedAt: 't2',
      updatedBy: 'enrico',
      exercises: [{ sets: [{ weightKg: 60, id: 's', reps: 8, doneAt: undefined }], id: 'x' }],
    };
    expect(changedSince(seen, now, 'enrico')).toBeUndefined();
  });

  it('AC-001: her set → changed, by her', () => {
    const now = {
      ...seen,
      updatedBy: 'nadja',
      exercises: [{ id: 'x', sets: [{ id: 's', reps: 8, weightKg: 60, doneAt: 't2' }] }],
    };
    expect(changedSince(seen, now, 'enrico')).toEqual({ kind: 'changed', updatedBy: 'nadja' });
  });

  it('AC-004: my own later set, a set taken away, a note → changed', () => {
    for (const change of [
      { exercises: [{ id: 'x', sets: [{ id: 's', reps: 9, weightKg: 60 }] }] },
      { exercises: [{ id: 'x', sets: [] }] },
      { note: 'Knie' },
    ]) {
      const now = { ...seen, ...change, updatedBy: 'enrico' };
      expect(changedSince(seen, now, 'enrico')).toEqual({ kind: 'changed', updatedBy: 'enrico' });
    }
  });

  it('AC-005: changed last by someone else, though it reads the same → changed', () => {
    expect(changedSince(seen, { ...seen, updatedBy: 'nadja' }, 'enrico')?.kind).toBe('changed');
  });

  it('AC-003, AC-008: gone → deleted; not there before → changed', () => {
    expect(changedSince(seen, undefined, 'enrico')).toEqual({ kind: 'deleted' });
    expect(changedSince(undefined, seen, 'enrico')).toEqual({ kind: 'changed' });
  });
});
