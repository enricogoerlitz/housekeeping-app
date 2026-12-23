// Spec 0191, REQ-003 (Z11-02): "Rückgängig" takes back the own changes only while nobody changed
// their rows since. The device remembers each own change's rows with the server's `updated_at`
// once a pull confirmed it; at undo the newest own change per row is compared with the cache.
import type { RowOp } from './sync-overlay';
import type { TableRows } from './sync-delta';
import type { Id } from './types';

const key = (table: string, id: string) => `${table}:${id}`;

function touched(op: RowOp): { table: string; id: string } {
  return { table: op.table, id: op.kind === 'insert' ? op.row.id : op.id };
}

/** The `updated_at` of every row `ops` touched as `base` has it now; null for a row that is gone. */
export function settledRows(ops: readonly RowOp[], base: TableRows): Record<string, string | null> {
  const rows: Record<string, string | null> = {};
  for (const op of ops) {
    const { table, id } = touched(op);
    const at = base[table]?.[id]?.updated_at;
    rows[key(table, id)] = at === undefined ? null : String(at);
  }
  return rows;
}

/** An own change to undo: its rows, and their `updated_at` once a pull confirmed it. */
export interface UndoEntry {
  ops: readonly RowOp[];
  settled?: Readonly<Record<string, string | null>>;
}

export interface UndoConflict {
  table: string;
  id: string;
  /** changed: the row is different now; deleted: it is gone. */
  kind: 'changed' | 'deleted';
  /** The row's `updated_by`, where the table has one. */
  updatedBy?: Id;
}

/**
 * The first row someone changed since the own change, or undefined when "Rückgängig" may go.
 * `entries` newest first: per row only the newest own change counts (a later own change of the
 * same row is no conflict, AC-009); one not yet confirmed leaves its row unchecked (AC-011).
 */
export function undoConflict(
  entries: readonly UndoEntry[],
  base: TableRows,
): UndoConflict | undefined {
  const seen = new Set<string>();
  for (const entry of entries) {
    for (const op of entry.ops) {
      const { table, id } = touched(op);
      const rowKey = key(table, id);
      if (seen.has(rowKey)) continue;
      seen.add(rowKey);
      const recorded = entry.settled?.[rowKey];
      if (recorded === undefined) continue;
      const row = base[table]?.[id];
      const now = row?.updated_at === undefined ? null : String(row.updated_at);
      if (now === recorded) continue;
      if (!row) return { table, id, kind: 'deleted' };
      const by = row.updated_by;
      return {
        table,
        id,
        kind: 'changed',
        ...(typeof by === 'string' && by !== '' ? { updatedBy: by } : {}),
      };
    }
  }
  return undefined;
}

const isNothing = (value: unknown) =>
  value === undefined || value === null || (Array.isArray(value) && value.length === 0);

/** What people see of an object: without its stamps, key order and empty values. */
function contentOf(value: object): string {
  return JSON.stringify(
    { ...value, editedAt: undefined, updatedBy: undefined, createdAt: undefined },
    (_, part: unknown) =>
      part !== null && typeof part === 'object' && !Array.isArray(part)
        ? Object.fromEntries(
            Object.entries(part)
              .filter(([, inner]) => !isNothing(inner))
              .sort(([a], [b]) => (a < b ? -1 : 1)),
          )
        : part,
  );
}

/**
 * Spec 0221: for a "Rückgängig" that deletes what the own action made (a training of a join, a dish
 * planned twice), outside `undoConflict`: `now` differs from `seen` or was changed last by someone
 * else. Undefined when it may be deleted.
 */
export function changedSince(
  seen: object | undefined,
  now: { updatedBy?: Id | null } | undefined,
  me: Id,
): Pick<UndoConflict, 'kind' | 'updatedBy'> | undefined {
  if (!now) return { kind: 'deleted' };
  const by = now.updatedBy ?? undefined;
  const byOther = by !== undefined && by !== me;
  if (seen && !byOther && contentOf(seen) === contentOf(now)) return undefined;
  return { kind: 'changed', ...(by === undefined ? {} : { updatedBy: by }) };
}

/** What "Rückgängig" says when it took nothing back (AC-007, AC-010, AC-012). */
export function undoRefusedMessage(
  conflict: Pick<UndoConflict, 'kind' | 'updatedBy'> & Partial<UndoConflict>,
  me: Id,
  members: readonly { id: Id; name: string }[],
): string {
  if (conflict.kind === 'deleted') return 'Inzwischen gelöscht – nichts rückgängig gemacht';
  const other =
    conflict.updatedBy !== undefined && conflict.updatedBy !== me
      ? members.find((member) => member.id === conflict.updatedBy)
      : undefined;
  return other
    ? `Inzwischen von ${other.name} geändert – nichts rückgängig gemacht`
    : 'Inzwischen geändert – nichts rückgängig gemacht';
}
