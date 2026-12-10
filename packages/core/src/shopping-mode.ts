// "Einkaufen" (spec 0006, REQ-007, D26): the groups in the walking order of the store chosen on
// this device, the Einkaufsgang (spec 0025, REQ-013) and the hint after "Fertig".
import { groupItems, listProgress, type ItemGroup } from './shopping';
import { compareTimestamps } from './sync-delta';
import type { Area, Article, Id, ShoppingItem, ShoppingRun, Store } from './types';

/**
 * The rows of "Einkaufen" grouped by area in the store's walking order; without a store in the
 * areas' own order (AC-043). Rows marked "nicht da" join "Woanders kaufen" at the end, also while
 * the check window still holds them checked.
 */
export function shoppingModeGroups(
  rows: readonly ShoppingItem[],
  articlesById: Record<Id, Article>,
  areas: Area[],
  store: Store | undefined,
): ItemGroup[] {
  const notHere = rows.filter((row) => row.notAvailable);
  const groups = groupItems(
    rows.filter((row) => !row.notAvailable),
    articlesById,
    areas,
    store,
  );
  if (notHere.length === 0) return groups;
  const elsewhere = groups.find((group) => group.key === 'elsewhere');
  if (elsewhere) {
    return groups.map((group) =>
      group === elsewhere ? { ...group, items: [...group.items, ...notHere] } : group,
    );
  }
  return [...groups, { key: 'elsewhere', title: 'Woanders kaufen', items: notHere }];
}

// ---------- Einkaufsgang (spec 0025, REQ-013; spec 0108) ----------

/**
 * The running Einkaufsgang of the household (spec 0108, REQ-001): at most one (the database keeps
 * one per household); should the local view ever show two, the one started first.
 */
export function currentShoppingRun(runs: readonly ShoppingRun[]): ShoppingRun | undefined {
  let first: ShoppingRun | undefined;
  for (const run of runs) {
    if (!first || compareTimestamps(run.startedAt, first.startedAt) < 0) first = run;
  }
  return first;
}

/**
 * Whether an item counts in the Einkaufsgang (AC-042; spec 0108, Entscheidung 2): open, or checked
 * since it started. A check not yet at the server has no time and counts (it happened now). No
 * gang yet means one starting now: only open items.
 */
export function inShoppingRun(run: ShoppingRun | undefined, item: ShoppingItem): boolean {
  if (!item.checked) return true;
  if (!run) return false;
  return item.checkedAt === undefined || compareTimestamps(item.checkedAt, run.startedAt) >= 0;
}

// ---------- Ein andermal (spec 0102, spec 0108) ----------

/**
 * The rows for today and the ones "ein andermal" in this gang, both in list order. A postponed
 * item someone checked anyway is bought and belongs to today (AC-009, checking wins).
 */
export function splitLater(
  run: ShoppingRun | undefined,
  rows: readonly ShoppingItem[],
): { today: ShoppingItem[]; later: ShoppingItem[] } {
  const today: ShoppingItem[] = [];
  const later: ShoppingItem[] = [];
  for (const row of rows) {
    const postponed = run !== undefined && row.laterRunId === run.id && !row.checked;
    (postponed ? later : today).push(row);
  }
  return { today, later };
}

export interface RunProgress {
  done: number;
  total: number;
  /** "Im Wagen": the checked items of this Einkaufsgang. */
  inCart: ShoppingItem[];
}

/**
 * Progress of the Einkaufsgang: its items still on the list, checked out of all (AC-042, AC-044);
 * what is "ein andermal" does not count (spec 0102, AC-005).
 */
export function runProgress(
  run: ShoppingRun | undefined,
  items: readonly ShoppingItem[],
): RunProgress {
  const rows = splitLater(run, items).today.filter((item) => inShoppingRun(run, item));
  const { done, total } = listProgress(rows);
  return { done, total, inCart: rows.filter((item) => item.checked) };
}

export interface FinishSummary {
  /** Checked in this Einkaufsgang. */
  bought: number;
  /** Checked before it began, from "Erledigt" (spec 0119, REQ-001). */
  tidied: number;
  remaining: number;
  /** "3 gekauft · 1 aus „Erledigt“ aufgeräumt · 13 bleiben" (AC-043; spec 0119, AC-001–AC-003). */
  label: string;
}

/**
 * What "Fertig" reports: what this Einkaufsgang bought, the older checked items it tidies away
 * and what stays open. All checked items leave the list, also older ones (AC-043), so the hint
 * names both (spec 0119, REQ-001); what is "ein andermal" stays on the list, so it stays too
 * (spec 0102, AC-006).
 */
export function finishSummary(
  run: ShoppingRun | undefined,
  items: readonly ShoppingItem[],
): FinishSummary {
  const { done, total } = listProgress(items.filter((item) => inShoppingRun(run, item)));
  const tidied = items.filter((item) => item.checked).length - done;
  const remaining = total - done;
  const parts = [
    ...(done > 0 || tidied === 0 ? [`${done} gekauft`] : []),
    ...(tidied > 0 ? [`${tidied} aus „Erledigt“ aufgeräumt`] : []),
    `${remaining} bleiben`,
  ];
  return { bought: done, tidied, remaining, label: parts.join(' · ') };
}

/**
 * "Fertig" (spec 0119, REQ-001): online with checked items it clears all of them and reports
 * them; offline nothing is cleared (spec 0108, Entscheidung 5); without checked items nothing
 * happens.
 */
export type FinishOutcome =
  { kind: 'nothing' } | { kind: 'offline' } | { kind: 'clear'; label: string };

export function finishOutcome(
  run: ShoppingRun | undefined,
  items: readonly ShoppingItem[],
  offline: boolean,
): FinishOutcome {
  if (!items.some((item) => item.checked)) return { kind: 'nothing' };
  if (offline) return { kind: 'offline' };
  return { kind: 'clear', label: finishSummary(run, items).label };
}
