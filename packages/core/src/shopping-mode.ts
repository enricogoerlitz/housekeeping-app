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

/** A start the server keeps refusing must not loop (spec 0108, Risiken). */
export const MAX_RUN_STARTS = 3;

/** What the open "Einkaufen" remembers between renders (spec 0191, REQ-001). */
export interface RunJoinState {
  /** The household in which this screen saw a running gang since it was opened. */
  seenIn?: Id;
  /** This device ended the gang ("Fertig"): no new one until the screen is left. */
  finished: boolean;
  starts: number;
}

/**
 * The open "Einkaufen" (spec 0108, REQ-001; spec 0191, REQ-001): without a gang it starts one,
 * as opening the screen is the action; a gang this screen saw that ended elsewhere is not started
 * again by itself (`endedElsewhere`, AC-001); "Neu starten" (`restartRun`) does that. Leaving the
 * screen forgets everything; another household counts as opening.
 */
export function runJoinStep(
  state: RunJoinState,
  input: { focused: boolean; householdId: Id; run: ShoppingRun | undefined },
): { state: RunJoinState; action: 'start' | 'none'; endedElsewhere: boolean } {
  if (!input.focused) {
    return { state: { finished: false, starts: 0 }, action: 'none', endedElsewhere: false };
  }
  if (input.run) {
    return {
      state: { ...state, seenIn: input.householdId },
      action: 'none',
      endedElsewhere: false,
    };
  }
  if (state.finished) return { state, action: 'none', endedElsewhere: false };
  if (state.seenIn === input.householdId) return { state, action: 'none', endedElsewhere: true };
  if (state.starts >= MAX_RUN_STARTS) return { state, action: 'none', endedElsewhere: false };
  return { state: { ...state, starts: state.starts + 1 }, action: 'start', endedElsewhere: false };
}

/** "Neu starten" after the gang ended elsewhere (spec 0191, AC-002). */
export function restartRun(): RunJoinState {
  return { finished: false, starts: 0 };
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
}

/**
 * What ending the Einkaufsgang takes off the list: what it bought and the older checked items from
 * "Erledigt" (all checked items go, AC-043), and what stays open. What is "ein andermal" stays on
 * the list, so it stays too (spec 0102, AC-006).
 */
export function finishSummary(
  run: ShoppingRun | undefined,
  items: readonly ShoppingItem[],
): FinishSummary {
  const { done, total } = listProgress(items.filter((item) => inShoppingRun(run, item)));
  const tidied = items.filter((item) => item.checked).length - done;
  return { bought: done, tidied, remaining: total - done };
}

const ENDS_FOR_ALL = 'Der Einkauf endet für alle.';

export interface EndRunPrompt {
  /** "Von der Liste gehen: 3 gekauft, 1 aus „Erledigt“. 13 Posten bleiben. Der Einkauf …" */
  message: string;
  /** Whether ending clears the checked items: online and only when there are some. */
  clears: boolean;
}

/**
 * The question of "Einkauf beenden" (spec 0119, REQ-001): it names exactly what the clearing
 * takes off the list. Offline nothing is cleared (spec 0108, Entscheidung 5), and it says so.
 */
export function endRunPrompt(
  run: ShoppingRun | undefined,
  items: readonly ShoppingItem[],
  offline: boolean,
): EndRunPrompt {
  const anyChecked = items.some((item) => item.checked);
  if (offline) {
    return {
      clears: false,
      message: anyChecked
        ? `Ohne Netz bleiben die Abgehakten unter „Erledigt“. ${ENDS_FOR_ALL}`
        : ENDS_FOR_ALL,
    };
  }
  const { bought, tidied, remaining } = finishSummary(run, items);
  const gone = [
    ...(bought > 0 ? [`${bought} gekauft`] : []),
    ...(tidied > 0 ? [`${tidied} aus „Erledigt“`] : []),
  ];
  const parts = [
    gone.length > 0 ? `Von der Liste gehen: ${gone.join(', ')}.` : 'Abgehakt ist nichts.',
  ];
  if (remaining > 0)
    parts.push(remaining === 1 ? '1 Posten bleibt.' : `${remaining} Posten bleiben.`);
  return { clears: anyChecked, message: [...parts, ENDS_FOR_ALL].join(' ') };
}

/**
 * "Fertig" in "Einkaufen" only closes; it ends the Einkaufsgang too when nothing is left to do:
 * every item checked, none open, "nicht da" or "ein andermal" (spec 0119, REQ-009).
 */
export function finishEndsRun(items: readonly ShoppingItem[]): boolean {
  return items.every((item) => item.checked);
}

export interface StoreModeHead {
  /** "Beenden" beside the way out (spec 0196, AC-017). */
  endButton: boolean;
  closeLabel: 'Fertig' | 'Zur Liste';
  closeHint: string;
  /** The way out ends the Einkaufsgang too ("Fertig" with nothing left, spec 0119, REQ-009). */
  closeEnds: boolean;
}

/**
 * The buttons in the head of "Einkaufen". Ended by someone else (spec 0191, REQ-001) there is no
 * gang to end or to keep going: no "Beenden", and "Zur Liste" only leaves (spec 0202, REQ-008).
 */
export function storeModeHead(input: { endsRun: boolean; endedElsewhere: boolean }): StoreModeHead {
  if (input.endedElsewhere) {
    return {
      endButton: false,
      closeLabel: 'Zur Liste',
      closeHint: 'Einkaufen verlassen',
      closeEnds: false,
    };
  }
  return input.endsRun
    ? {
        endButton: false,
        closeLabel: 'Fertig',
        closeHint: 'Einkauf beenden und Einkaufen verlassen',
        closeEnds: true,
      }
    : {
        endButton: true,
        closeLabel: 'Zur Liste',
        closeHint: 'Einkaufen verlassen, der Einkauf läuft weiter',
        closeEnds: false,
      };
}

// ---------- A tick right after rows moved from elsewhere (spec 0202, REQ-012, L12-09) ----------

/** An own action and the list change it causes lie this close together. */
const OWN_CHANGE_MS = 1000;
/** A tick this soon after rows moved from elsewhere may have hit the wrong row. */
export const MISTAP_MS = 1500;

export interface RowShift {
  /** The open rows and where they stand ("nicht da", "ein andermal"). */
  key: string;
  ownAt?: number;
  shiftedAt?: number;
}

function openRowsKey(items: readonly ShoppingItem[]): string {
  return items
    .filter((item) => !item.checked)
    .map((item) => `${item.id}:${item.notAvailable ? 1 : 0}:${item.laterRunId ?? ''}`)
    .sort()
    .join(',');
}

/** The rows as they are now; a change no own action explains counts as moved from elsewhere. */
export function noteRows(
  state: RowShift | undefined,
  items: readonly ShoppingItem[],
  now: number,
): RowShift {
  const key = openRowsKey(items);
  if (state === undefined) return { key };
  if (key === state.key) return state;
  const own = state.ownAt !== undefined && now - state.ownAt <= OWN_CHANGE_MS;
  return { ...state, key, ...(own ? {} : { shiftedAt: now }) };
}

/** An own tick, "nicht da", "ein andermal" or added row: the change that follows is ours. */
export function noteOwnChange(state: RowShift, now: number): RowShift {
  return { ...state, ownAt: now };
}

/** Whether a tick now came right after rows moved from elsewhere. */
export function tickMayMiss(state: RowShift, now: number): boolean {
  return state.shiftedAt !== undefined && now - state.shiftedAt <= MISTAP_MS;
}

/**
 * Spec 0215, REQ-021 (Z14-02): ⊘ on an item someone else ticked at the same moment. Checking wins
 * (ADR-0008 addendum): the item lies in the cart, not under „Woanders kaufen“, and the toast that
 * said so must say what happened instead. Undefined while the item is not ticked (or gone).
 */
export function notHereOvertaken(
  item: ShoppingItem | undefined,
  name: string,
  me: Id,
  members: readonly { id: Id; name: string }[],
): string | undefined {
  if (!item?.checked) return undefined;
  const by = item.checkedBy === me ? undefined : members.find((m) => m.id === item.checkedBy);
  return by
    ? `„${name}“ hat ${by.name} schon abgehakt – liegt im Wagen`
    : `„${name}“ liegt schon im Wagen`;
}

/**
 * Spec 0220, REQ-002 (Z15-01, C15-06): the ⊘ toast standing now. `away` once this device's list
 * showed the item under „Woanders kaufen“; before that, an open item is just the own write not
 * applied yet.
 */
export interface NotHereToast {
  id: number;
  itemId: Id;
  name: string;
  away: boolean;
}

export type NotHereEvent =
  /** ⊘ tapped: toast `id` says „X“ unter „Woanders kaufen“ · Rückgängig. */
  | { kind: 'notHere'; id: number; itemId: Id; name: string }
  /** Toast `id` ended: its „Rückgängig“, its time, or a toast that replaced it. */
  | { kind: 'ended'; id: number }
  /** Her own „doch da“ on a row. */
  | { kind: 'backHere'; itemId: Id }
  /** The list changed (here or from elsewhere). */
  | {
      kind: 'items';
      items: readonly ShoppingItem[];
      me: Id;
      members: readonly { id: Id; name: string }[];
    };

export interface NotHereStep {
  toast: NotHereToast | undefined;
  /** Shown in place of the ⊘ toast, without „Rückgängig“. */
  replace?: string;
  /** The ⊘ toast goes without a word. */
  hide?: boolean;
}

/**
 * Spec 0220, REQ-002: what the ⊘ toast does next. Someone else ticking the item (spec 0215,
 * REQ-021) or bringing it back („doch da“) makes it say so; her own „doch da“ takes it away. Once
 * it ended, nothing replaces it any more.
 */
export function notHereToastStep(
  toast: NotHereToast | undefined,
  event: NotHereEvent,
): NotHereStep {
  if (event.kind === 'notHere') {
    return { toast: { id: event.id, itemId: event.itemId, name: event.name, away: false } };
  }
  if (!toast) return { toast };
  if (event.kind === 'ended') return { toast: event.id === toast.id ? undefined : toast };
  if (event.kind === 'backHere') {
    return event.itemId === toast.itemId ? { toast: undefined, hide: true } : { toast };
  }
  const item = event.items.find((candidate) => candidate.id === toast.itemId);
  const ticked = notHereOvertaken(item, toast.name, event.me, event.members);
  if (ticked) return { toast: undefined, replace: ticked };
  if (!item) return { toast };
  if (item.notAvailable) return { toast: toast.away ? toast : { ...toast, away: true } };
  if (!toast.away) return { toast };
  return {
    toast: undefined,
    replace: `„${toast.name}“ wurde zurückgeholt – wieder offen`,
  };
}
