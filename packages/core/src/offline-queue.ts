// Offline queue (ADR-0008 addendum, docs/architecture/sync.md): the four store-mode actions that
// work offline, packing (ADR-0013) and the shared Einkaufsgang (spec 0108, ADR-0008 Nachtrag
// 2026-12-10). Entries are kept on the device, take effect locally at
// once and are sent later in order: one RPC each, a run of pack entries as one call (packBatch).
import { z } from 'zod';

import type { Row, TableRows } from './sync-delta';

const QueuedContributionSchema = z.object({
  clientContributionId: z.string().min(1),
  articleName: z.string().min(1),
  /** `normalizeText(articleName)`; the server resolves the article with it. */
  nameKey: z.string().min(1),
  count: z.number().optional(),
  qty: z.number().optional(),
  unit: z.string().optional(),
  note: z.string().optional(),
});

const AddEntrySchema = z
  .object({
    kind: z.literal('add'),
    /** The household whose shopping list gets the contributions. */
    householdId: z.string().min(1),
    /** Id of the item if a new one is needed; replaced by the server's id via remapQueue. */
    clientItemId: z.string().min(1),
    /** Id of the article if no article has this name yet; replaced like clientItemId. */
    clientArticleId: z.string().min(1),
    /** All for the same article (same nameKey). */
    contributions: z.array(QueuedContributionSchema),
  })
  .refine(namesOneArticle);

/**
 * One entry of the offline queue. The queue is stored on the device and read back after a reload
 * or an app update, so a stored entry is input: it is parsed with this schema, never cast.
 */
export const OfflineQueueEntrySchema = z.union([
  z.object({
    kind: z.literal('check'),
    itemId: z.string().min(1),
    checked: z.boolean(),
    seenCheckSeq: z.number().int().nonnegative(),
    /**
     * Checked on "Liste" rather than in "Einkaufen" (spec 0025, REQ-006): no "kauft gerade ein".
     * An entry stored by an older app has none and counts as a check in the store.
     */
    onList: z.boolean().default(false),
  }),
  z.object({ kind: z.literal('notAvailable'), itemId: z.string().min(1), value: z.boolean() }),
  AddEntrySchema,
  z.object({
    kind: z.literal('assignArea'),
    articleId: z.string().min(1),
    areaId: z.string().min(1).nullable(),
  }),
  // Spec 0108: the Einkaufsgang. Starting carries a client id; the server joins a gang that runs
  // already and answers with its id (remapQueue). startedAt is the device's time, for the local
  // view only.
  z.object({
    kind: z.literal('startRun'),
    householdId: z.string().min(1),
    runId: z.string().min(1),
    startedAt: z.string().min(1),
  }),
  z.object({
    kind: z.literal('endRun'),
    householdId: z.string().min(1),
    runId: z.string().min(1),
  }),
  /** "Ein andermal" (later) or back (spec 0108, REQ-003): the item's mark of this gang. */
  z.object({
    kind: z.literal('later'),
    itemId: z.string().min(1),
    runId: z.string().min(1),
    later: z.boolean(),
  }),
  z.object({
    kind: z.literal('pack'),
    /** The household of the Packstück; a run of one household goes as one call. */
    householdId: z.string().min(1),
    itemId: z.string().min(1),
    packed: z.boolean(),
    seenPackSeq: z.number().int().nonnegative(),
  }),
]);

export type QueuedContribution = z.infer<typeof QueuedContributionSchema>;
export type OfflineQueueEntry = z.infer<typeof OfflineQueueEntrySchema>;
export type PackEntry = Extract<OfflineQueueEntry, { kind: 'pack' }>;

/** At most this many changes go in one `set_packing_items_packed` call (ADR-0013). */
export const PACK_BATCH_LIMIT = 200;

function namesOneArticle(entry: { contributions: readonly QueuedContribution[] }): boolean {
  return new Set(entry.contributions.map((contribution) => contribution.nameKey)).size === 1;
}

/**
 * The stored queue as read from the device: the entries that parse, in order, and how many did
 * not. A lost entry is a lost action, so the caller must tell the user (never drop silently).
 */
export function parseStoredQueue(stored: unknown): {
  entries: OfflineQueueEntry[];
  dropped: number;
} {
  if (stored === undefined) return { entries: [], dropped: 0 };
  if (!Array.isArray(stored)) return { entries: [], dropped: 1 };
  const entries: OfflineQueueEntry[] = [];
  for (const candidate of stored) {
    const parsed = OfflineQueueEntrySchema.safeParse(candidate);
    if (parsed.success) entries.push(parsed.data);
  }
  return { entries, dropped: stored.length - entries.length };
}

type ToggleEntry = Extract<
  OfflineQueueEntry,
  { kind: 'check' | 'notAvailable' | 'pack' | 'later' }
>;

function targetOf(entry: OfflineQueueEntry): string | undefined {
  if (entry.kind === 'check' || entry.kind === 'notAvailable' || entry.kind === 'pack') {
    return entry.itemId;
  }
  // The mark of one item in one gang: never merged with the same item in another gang.
  if (entry.kind === 'later') return `${entry.runId}:${entry.itemId}`;
  if (entry.kind === 'assignArea') return entry.articleId;
  return undefined;
}

function toggleValue(entry: ToggleEntry): boolean {
  if (entry.kind === 'check') return entry.checked;
  if (entry.kind === 'pack') return entry.packed;
  if (entry.kind === 'later') return entry.later;
  return entry.value;
}

function baseValue(entry: OfflineQueueEntry, base: Row | undefined): unknown {
  if (!base) return undefined;
  if (entry.kind === 'check') return base.checked === true;
  if (entry.kind === 'notAvailable') return base.not_available === true;
  if (entry.kind === 'pack') return base.packed === true;
  if (entry.kind === 'assignArea') return base.area_id ?? null;
  if (entry.kind === 'later') return base.later_run_id === entry.runId;
  return undefined;
}

function entryValue(entry: OfflineQueueEntry): unknown {
  if (entry.kind === 'assignArea') return entry.areaId;
  if (entry.kind === 'add' || entry.kind === 'startRun' || entry.kind === 'endRun') {
    return undefined;
  }
  return toggleValue(entry);
}

function assertOneArticle(entry: Extract<OfflineQueueEntry, { kind: 'add' }>): void {
  if (!namesOneArticle(entry)) throw new Error('An add entry must name exactly one article.');
}

/**
 * Appends an entry, collapsing repeated actions on the same item, Packstück or article into the
 * final state (packing collapses like checking, ADR-0013):
 * - an entry whose value equals the base state is not queued (`baseState` = the item's or
 *   article's server row; undefined for things created offline);
 * - a toggle back to the state the item had when first queued removes the queued entry;
 * - a new area replaces the queued one, and disappears when it equals the base area;
 * - entries are never merged across an `add`, so their order relative to it is kept;
 * - starting and ending an Einkaufsgang are never merged (spec 0108).
 * The entry that is being sent must already be out of the queue, so it is never merged into.
 */
export function enqueue(
  queue: readonly OfflineQueueEntry[],
  entry: OfflineQueueEntry,
  baseState: Row | undefined,
): OfflineQueueEntry[] {
  if (entry.kind === 'add') {
    assertOneArticle(entry);
    return [...queue, entry];
  }
  if (entry.kind === 'startRun' || entry.kind === 'endRun') return [...queue, entry];
  const target = targetOf(entry);

  let previousIndex = -1;
  for (let index = queue.length - 1; index >= 0; index -= 1) {
    const candidate = queue[index];
    if (!candidate || candidate.kind === 'add') break;
    if (candidate.kind === entry.kind && targetOf(candidate) === target) {
      previousIndex = index;
      break;
    }
  }

  const previous = queue[previousIndex];
  if (!previous) {
    // Behind an add, an earlier entry for the same target will still change the server state, so
    // the base state says nothing about whether this one is needed.
    const queuedBeforeAdd = queue.some(
      (candidate) => candidate.kind === entry.kind && targetOf(candidate) === target,
    );
    if (!queuedBeforeAdd && baseState && baseValue(entry, baseState) === entryValue(entry)) {
      return [...queue];
    }
    return [...queue, entry];
  }

  const without = queue.filter((_, index) => index !== previousIndex);
  if (entry.kind === 'assignArea') {
    if (baseState && baseValue(entry, baseState) === entry.areaId) return without;
    return queue.map((candidate, index) => (index === previousIndex ? entry : candidate));
  }
  // A queued toggle only exists while it differs from the state when it was queued, so the
  // opposite value is that state again: nothing left to send.
  if (entryValue(previous) !== entryValue(entry)) return without;
  return [...queue];
}

/**
 * The queue after a transient failure: the entries that were being sent go back in front, merged
 * with what was queued meanwhile as if they had never left. A counter entry queued while they
 * were in flight ("Rückgängig", a second tap) cancels its sent entry, so a run never names the
 * same Packstück or item twice (security check spec 0012).
 */
export function requeue(
  sent: readonly OfflineQueueEntry[],
  queue: readonly OfflineQueueEntry[],
): OfflineQueueEntry[] {
  return [...sent, ...queue].reduce<OfflineQueueEntry[]>(
    (merged, entry) => enqueue(merged, entry, undefined),
    [],
  );
}

/**
 * Rewrites temporary ids (items and articles created offline, an Einkaufsgang the server joined
 * to the running one, spec 0108) to the ids the server returned. Packstücke are never created
 * offline, so pack entries stay as they are.
 */
export function remapQueue(
  queue: readonly OfflineQueueEntry[],
  ids: Readonly<Record<string, string>>,
): OfflineQueueEntry[] {
  return queue.map((entry) => {
    if (entry.kind === 'check' || entry.kind === 'notAvailable') {
      const itemId = ids[entry.itemId];
      return itemId === undefined ? entry : { ...entry, itemId };
    }
    if (entry.kind === 'assignArea') {
      const articleId = ids[entry.articleId];
      return articleId === undefined ? entry : { ...entry, articleId };
    }
    if (entry.kind === 'later') {
      return {
        ...entry,
        itemId: ids[entry.itemId] ?? entry.itemId,
        runId: ids[entry.runId] ?? entry.runId,
      };
    }
    if (entry.kind === 'startRun' || entry.kind === 'endRun') {
      const runId = ids[entry.runId];
      return runId === undefined ? entry : { ...entry, runId };
    }
    return entry;
  });
}

function withRow(tables: TableRows, table: string, row: Row): TableRows {
  return { ...tables, [table]: { ...tables[table], [row.id]: row } };
}

/**
 * Starting (spec 0108, REQ-001): the gang shows at once, unless one runs already; then the server
 * will join it too (start_shopping_run).
 */
function startRunEffect(
  entry: Extract<OfflineQueueEntry, { kind: 'startRun' }>,
  tables: TableRows,
  householdId: string,
): TableRows {
  if (entry.householdId !== householdId) return tables;
  if (Object.keys(tables.shopping_runs ?? {}).length > 0) return tables;
  return withRow(tables, 'shopping_runs', {
    id: entry.runId,
    household_id: householdId,
    created_at: entry.startedAt,
  });
}

/** "Fertig" (spec 0108, REQ-002): the gang ends and its marks go with it (on delete set null). */
function endRunEffect(
  entry: Extract<OfflineQueueEntry, { kind: 'endRun' }>,
  tables: TableRows,
  householdId: string,
): TableRows {
  if (entry.householdId !== householdId || !tables.shopping_runs?.[entry.runId]) return tables;
  const runs = Object.fromEntries(
    Object.entries(tables.shopping_runs).filter(([id]) => id !== entry.runId),
  );
  let next: TableRows = { ...tables, shopping_runs: runs };
  for (const item of Object.values(tables.shopping_items ?? {})) {
    if (item.later_run_id === entry.runId) {
      next = withRow(next, 'shopping_items', { ...item, later_run_id: null });
    }
  }
  return next;
}

/**
 * "Ein andermal" and back (spec 0108, REQ-003), as set_shopping_item_later: only while the gang
 * runs; back clears only the mark of this gang.
 */
function laterEffect(entry: Extract<OfflineQueueEntry, { kind: 'later' }>, tables: TableRows) {
  const item = tables.shopping_items?.[entry.itemId];
  if (!item) return tables;
  if (entry.later) {
    if (!tables.shopping_runs?.[entry.runId]) return tables;
    return withRow(tables, 'shopping_items', { ...item, later_run_id: entry.runId });
  }
  if (item.later_run_id !== entry.runId) return tables;
  return withRow(tables, 'shopping_items', { ...item, later_run_id: null });
}

function findArticle(tables: TableRows, nameKey: string): Row | undefined {
  return Object.values(tables.articles ?? {}).find(
    (article) =>
      article.name_key === nameKey ||
      (Array.isArray(article.synonym_keys) && article.synonym_keys.includes(nameKey)),
  );
}

function addEffect(
  entry: Extract<OfflineQueueEntry, { kind: 'add' }>,
  tables: TableRows,
  householdId: string,
): TableRows {
  const first = entry.contributions[0];
  if (!first || entry.householdId !== householdId) return tables;

  let next = tables;
  let article = findArticle(next, first.nameKey);
  if (!article) {
    article = {
      id: entry.clientArticleId,
      name: first.articleName,
      name_key: first.nameKey,
      synonym_keys: [],
      area_id: null,
    };
    next = withRow(next, 'articles', article);
  }

  // Same rules as addContribution and the server (one item per article, spec 0025): append to the
  // open item, else reopen the checked one with only the new contributions (old ones were bought,
  // "nicht da" belonged to that trip), else create.
  const forArticle = Object.values(next.shopping_items ?? {}).filter(
    (item) => item.article_id === article.id,
  );
  const open = forArticle.find((item) => item.checked !== true);
  const checked = forArticle.find((item) => item.checked === true);
  let itemId: string;
  if (open) {
    itemId = open.id;
  } else if (checked) {
    itemId = checked.id;
    next = withRow(next, 'shopping_items', {
      ...checked,
      checked: false,
      checked_at: null,
      checked_by: null,
      not_available: false,
      checked_on_list: false,
    });
    const kept = Object.entries(next.shopping_contributions ?? {}).filter(
      ([, contribution]) => contribution.item_id !== itemId,
    );
    next = { ...next, shopping_contributions: Object.fromEntries(kept) };
  } else {
    itemId = entry.clientItemId;
    next = withRow(next, 'shopping_items', {
      id: itemId,
      household_id: entry.householdId,
      article_id: article.id,
      checked: false,
      checked_at: null,
      checked_by: null,
      check_seq: 0,
      not_available: false,
      checked_on_list: false,
    });
  }

  for (const contribution of entry.contributions) {
    next = withRow(next, 'shopping_contributions', {
      id: contribution.clientContributionId,
      item_id: itemId,
      source: { kind: 'manual' },
      count: contribution.count ?? null,
      qty: contribution.qty ?? null,
      unit: contribution.unit ?? null,
      note: contribution.note ?? null,
    });
  }
  return next;
}

function packEffect(entry: PackEntry, tables: TableRows, householdId: string): TableRows {
  const item = tables.packing_items?.[entry.itemId];
  if (!item || entry.householdId !== householdId) return tables;
  // Who packed and when is set by the server; unpacking clears it at once.
  const cleared = entry.packed ? {} : { packed_at: null, packed_by: null };
  return withRow(tables, 'packing_items', { ...item, packed: entry.packed, ...cleared });
}

/**
 * How one entry changes the visible rows (`shopping_items`, `shopping_contributions`,
 * `articles`, `packing_items`, `shopping_runs`) of the household `householdId` (`tables` are its
 * rows). An entry
 * whose item, Packstück or article no longer exists changes nothing (AC-025; spec 0012, AC-024,
 * AC-040); an add or pack entry of another household neither.
 */
export function queueEffect(
  entry: OfflineQueueEntry,
  tables: TableRows,
  householdId: string,
): TableRows {
  if (entry.kind === 'add') return addEffect(entry, tables, householdId);
  if (entry.kind === 'pack') return packEffect(entry, tables, householdId);
  if (entry.kind === 'startRun') return startRunEffect(entry, tables, householdId);
  if (entry.kind === 'endRun') return endRunEffect(entry, tables, householdId);
  if (entry.kind === 'later') return laterEffect(entry, tables);
  if (entry.kind === 'assignArea') {
    const article = tables.articles?.[entry.articleId];
    return article ? withRow(tables, 'articles', { ...article, area_id: entry.areaId }) : tables;
  }
  const item = tables.shopping_items?.[entry.itemId];
  if (!item) return tables;
  if (entry.kind === 'notAvailable') {
    return withRow(tables, 'shopping_items', { ...item, not_available: entry.value });
  }
  const cleared = entry.checked ? {} : { checked_at: null, checked_by: null };
  return withRow(tables, 'shopping_items', {
    ...item,
    checked: entry.checked,
    checked_on_list: entry.checked && entry.onList,
    ...cleared,
  });
}

/** All entries applied in order: what the offline queue adds to the household's server rows. */
export function applyQueue(
  tables: TableRows,
  queue: readonly OfflineQueueEntry[],
  householdId: string,
): TableRows {
  return queue.reduce((rows, entry) => queueEffect(entry, rows, householdId), tables);
}

/**
 * The pack entries sent together as one `set_packing_items_packed` call (ADR-0013): the
 * contiguous run of pack entries at the front of the queue, of the first entry's household, at
 * most PACK_BATCH_LIMIT, and never the same Packstück twice (the server refuses a call with a
 * repeated id as a whole). Empty when the queue does not start with a pack entry.
 */
export function packBatch(queue: readonly OfflineQueueEntry[]): PackEntry[] {
  const batch: PackEntry[] = [];
  const itemIds = new Set<string>();
  for (const entry of queue) {
    if (entry.kind !== 'pack' || batch.length === PACK_BATCH_LIMIT) break;
    if (batch[0] && entry.householdId !== batch[0].householdId) break;
    if (itemIds.has(entry.itemId)) break;
    itemIds.add(entry.itemId);
    batch.push(entry);
  }
  return batch;
}

/**
 * How many changes sign-out would lose (spec 0018, REQ-005): every entry not yet confirmed by the
 * server, store actions and packing alike. Each entry is one action as the person made it, since
 * repeated taps on the same item already collapse in the queue (enqueue).
 */
export function unsentChangeCount(unsent: readonly OfflineQueueEntry[]): number {
  return unsent.length;
}

/** The question before sign-out (AC-013); undefined = nothing waits, sign out at once (AC-014). */
export function signOutWarning(count: number): string | undefined {
  if (count <= 0) return undefined;
  return count === 1
    ? '1 Änderung ist noch nicht gesendet. Beim Abmelden geht sie verloren.'
    : `${count} Änderungen sind noch nicht gesendet. Beim Abmelden gehen sie verloren.`;
}
