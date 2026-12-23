// Offline queue (ADR-0008 addendum, docs/architecture/sync.md): the four store-mode actions that
// work offline, packing (ADR-0013), the shared Einkaufsgang (spec 0108, ADR-0008 Nachtrag
// 2026-12-10) and trainings (spec 0111, ADR-0024). Entries are kept on the device, take effect
// locally at once and are sent later in order: one RPC each, a run of pack entries as one call
// (packBatch). A training entry the server refused stays on the device, marked, until it is
// changed again or discarded (ADR-0024, 5).
import { z } from 'zod';

import { changeTimes } from './sport/merge-workout';
import type { Row, TableRows } from './sync-delta';
import { WorkoutSchema, type Workout } from './workouts';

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
 * Spec 0223 (ADR-0024, Nachtrag 2026-12-23): what a waiting training was built on, so a change of
 * another device meanwhile is merged instead of replaced. Read leniently: one that does not parse
 * makes the entry one of the old kind (the later state wins as a whole), never a lost entry.
 */
const MERGE_FIELDS = {
  /** The server's state before the first waiting change; null: no such training yet. */
  base: WorkoutSchema.nullable().optional().catch(undefined),
  /**
   * The base is a state this device was still sending: the server may never have had it (merged,
   * refused), so it is pulled and merged first instead of naming that state (Entscheidung 16).
   */
  baseUnconfirmed: z.literal(true).optional(),
  /** States already sent whose answer got lost: one of them may be on the server. */
  maybeSent: z.array(WorkoutSchema).optional().catch(undefined),
  /** When this device changed which place (`changeTimes`). */
  times: z
    .record(z.string(), z.iso.datetime({ offset: true }))
    .optional()
    .catch(undefined),
};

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
  // Spec 0111, ADR-0024: a training as a whole document; with a base it is merged with what another
  // device saved meanwhile (spec 0223), without one the last edited wins on the server.
  z
    .object({
      kind: z.literal('saveWorkout'),
      householdId: z.string().min(1),
      workout: WorkoutSchema,
      /** "Rückgängig" of a deletion: the only save that re-creates a deleted training. */
      restore: z.boolean().optional(),
      /** The server refused it for good (ADR-0024, 5): kept, shown, never sent again. */
      rejected: z.literal(true).optional(),
      ...MERGE_FIELDS,
    })
    .refine((entry) => entry.workout.householdId === entry.householdId),
  z.object({
    kind: z.literal('deleteWorkout'),
    householdId: z.string().min(1),
    id: z.string().min(1),
    /** When the device deleted it (the RPC takes it; deleting wins either way). */
    editedAt: z.iso.datetime({ offset: true }),
    /** Spec 0229, AC-034: goes with its Termin, only while the server still has it as planned. */
    onlyPlanned: z.literal(true).optional(),
    rejected: z.literal(true).optional(),
    /**
     * Spec 0228: a deletion of this training was sent and its answer never came, so the server may
     * have it. Only then does „Rückgängig“ in its place create the training again.
     */
    maybeArrived: z.literal(true).optional().catch(undefined),
    // Only for „Rückgängig“ of a deletion that never left the device.
    ...MERGE_FIELDS,
  }),
]);

export type QueuedContribution = z.infer<typeof QueuedContributionSchema>;
export type OfflineQueueEntry = z.infer<typeof OfflineQueueEntrySchema>;
export type PackEntry = Extract<OfflineQueueEntry, { kind: 'pack' }>;
export type WorkoutEntry = Extract<OfflineQueueEntry, { kind: 'saveWorkout' | 'deleteWorkout' }>;

export function isWorkoutEntry(entry: OfflineQueueEntry): entry is WorkoutEntry {
  return entry.kind === 'saveWorkout' || entry.kind === 'deleteWorkout';
}

/** The training an entry is about. */
export function workoutIdOf(entry: WorkoutEntry): string {
  return entry.kind === 'saveWorkout' ? entry.workout.id : entry.id;
}

const isRejected = (entry: OfflineQueueEntry) => isWorkoutEntry(entry) && entry.rejected === true;

/** So many states perhaps on the server are remembered (spec 0223, Entscheidung 8). */
const MAYBE_SENT_LIMIT = 10;

/**
 * A training as it goes out; its state (spec 0223, AC-013) or its deletion (spec 0228) may arrive
 * although the answer is lost.
 */
export function dispatched(entry: OfflineQueueEntry): OfflineQueueEntry {
  if (entry.kind === 'deleteWorkout') return { ...entry, maybeArrived: true };
  if (entry.kind !== 'saveWorkout' || entry.base === undefined) return entry;
  const before = entry.maybeSent ?? [];
  if (before.some((state) => state.editedAt === entry.workout.editedAt)) return entry;
  return { ...entry, maybeSent: [...before, entry.workout].slice(-MAYBE_SENT_LIMIT) };
}

/**
 * Spec 0223: `next` in the place of the training's unsent entry `previous`. It is still built on
 * what `previous` was built on; the times of the earlier changes stay. After an entry without a
 * base (an older app version) there is none either.
 */
function inPlaceOf<T extends WorkoutEntry>(previous: WorkoutEntry, next: T): T {
  const {
    base: _base,
    baseUnconfirmed: _unconfirmed,
    maybeSent: _maybeSent,
    times: _times,
    ...rest
  } = next;
  const { base, baseUnconfirmed, maybeSent } = previous;
  if (base === undefined) return rest as T;
  const times =
    previous.kind === 'saveWorkout'
      ? changeTimes({
          base,
          before: previous.workout,
          times: previous.times,
          after: next.kind === 'saveWorkout' ? next.workout : previous.workout,
        })
      : previous.times;
  return {
    ...rest,
    base,
    ...(baseUnconfirmed && { baseUnconfirmed }),
    ...(maybeSent && { maybeSent }),
    ...(times && { times }),
  } as T;
}

/** The server took the training exactly as sent: a change waiting on top of it has its base there. */
export function confirmBase(
  queue: readonly OfflineQueueEntry[],
  workoutId: string,
): OfflineQueueEntry[] {
  return queue.map((entry) => {
    if (!isWorkoutEntry(entry) || workoutIdOf(entry) !== workoutId || !entry.baseUnconfirmed) {
      return entry;
    }
    const { baseUnconfirmed: _confirmed, ...confirmed } = entry;
    return confirmed;
  });
}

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
  return { entries: onePerTraining(entries), dropped: stored.length - entries.length };
}

/**
 * Spec 0223: stored while one entry of a training was under way and the next waited; read back
 * they are one, as after a lost answer (`requeue`).
 */
function onePerTraining(entries: readonly OfflineQueueEntry[]): OfflineQueueEntry[] {
  return entries.reduce<OfflineQueueEntry[]>((merged, entry) => {
    if (!isWorkoutEntry(entry)) return [...merged, entry];
    return enqueueWorkout(merged, entry, { id: workoutIdOf(entry) });
  }, []);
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
  if (
    entry.kind === 'add' ||
    entry.kind === 'startRun' ||
    entry.kind === 'endRun' ||
    isWorkoutEntry(entry)
  ) {
    return undefined;
  }
  return toggleValue(entry);
}

function assertOneArticle(entry: Extract<OfflineQueueEntry, { kind: 'add' }>): void {
  if (!namesOneArticle(entry)) throw new Error('An add entry must name exactly one article.');
}

/**
 * ADR-0024, 2: one entry per training. A new entry takes the place of the training's unsent or
 * refused entry; deleting a training that never reached the server (`baseState` undefined: no
 * server row, nothing confirmed or in flight) leaves nothing to send (AC-023). "Rückgängig" of a
 * deletion that never left the device is a plain save: a tombstone on the server is then another
 * member's deletion, and that one wins (security check 0111). Only when the deletion may have
 * reached the server (`maybeArrived`, spec 0228) does it keep restoring, and so does a save after
 * such an unsent "Rückgängig"; deleted once more, the entry still knows. What the replaced entry was
 * built on stays (`inPlaceOf`, spec 0223).
 */
function enqueueWorkout(
  queue: readonly OfflineQueueEntry[],
  entry: WorkoutEntry,
  baseState: Row | undefined,
): OfflineQueueEntry[] {
  const id = workoutIdOf(entry);
  const index = queue.findIndex(
    (candidate) => isWorkoutEntry(candidate) && workoutIdOf(candidate) === id,
  );
  const previous = queue[index];
  if (!previous || !isWorkoutEntry(previous)) return [...queue, entry];
  const replaced = (next: WorkoutEntry) =>
    queue.map((candidate, position) =>
      position === index ? inPlaceOf(previous, next) : candidate,
    );
  if (entry.kind === 'deleteWorkout') {
    // Perhaps there already (its answer got lost, or the app was closed meanwhile): it is sent.
    // So is one behind a „Rückgängig“: the server had the training (spec 0228).
    if (previous.kind === 'saveWorkout' && !(baseState || previous.maybeSent || previous.restore)) {
      return queue.filter((_, position) => position !== index);
    }
    const maybeArrived =
      previous.kind === 'deleteWorkout' ? previous.maybeArrived : previous.restore;
    return replaced(maybeArrived ? { ...entry, maybeArrived } : entry);
  }
  if (previous.kind === 'saveWorkout' && previous.restore === true) {
    return replaced({ ...entry, restore: true });
  }
  if (previous.kind === 'deleteWorkout' && entry.restore === true && !previous.maybeArrived) {
    const { restore: _unsent, ...plain } = entry;
    return replaced(plain);
  }
  return replaced(entry);
}

/**
 * Appends an entry, collapsing repeated actions on the same item, Packstück or article into the
 * final state (packing collapses like checking, ADR-0013; trainings see enqueueWorkout):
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
  if (isWorkoutEntry(entry)) return enqueueWorkout(queue, entry, baseState);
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
  // A training whose entry was sent may be on the server (the answer got lost): deleting it
  // afterwards must still be sent, so it counts as known.
  const maybeSent = new Set(sent.filter(isWorkoutEntry).map(workoutIdOf));
  return [...sent.map(dispatched), ...queue].reduce<OfflineQueueEntry[]>((merged, entry) => {
    const id = isWorkoutEntry(entry) ? workoutIdOf(entry) : undefined;
    const known = id !== undefined && maybeSent.has(id);
    return enqueue(merged, entry, known ? { id } : undefined);
  }, []);
}

/**
 * The entries that wait to be sent: all but the refused trainings (AC-026) and the changes of the
 * trainings `setAside`, which first need a pull that works (spec 0228, REQ-002). They stay in their
 * place; deleting such a training needs no pull and goes.
 */
export function sendableEntries(
  queue: readonly OfflineQueueEntry[],
  setAside: ReadonlySet<string> = new Set(),
): OfflineQueueEntry[] {
  return queue.filter(
    (entry) =>
      !isRejected(entry) && !(entry.kind === 'saveWorkout' && setAside.has(entry.workout.id)),
  );
}

/**
 * AC-026: the server refused a training entry for good. It stays on the device, marked, unless a
 * newer change of the training was queued meanwhile; that one is sent instead.
 */
export function markRejected(
  queue: readonly OfflineQueueEntry[],
  entry: WorkoutEntry,
): OfflineQueueEntry[] {
  const id = workoutIdOf(entry);
  if (queue.some((candidate) => isWorkoutEntry(candidate) && workoutIdOf(candidate) === id)) {
    return queue.map((candidate) =>
      isWorkoutEntry(candidate) && workoutIdOf(candidate) === id
        ? inPlaceOf(entry, candidate)
        : candidate,
    );
  }
  return [...queue, { ...entry, rejected: true }];
}

/** "Verwerfen" (AC-026): the refused entry of the training goes; the server state shows again. */
export function discardRejected(
  queue: readonly OfflineQueueEntry[],
  workoutId: string,
): OfflineQueueEntry[] {
  return queue.filter(
    (entry) => !(isRejected(entry) && isWorkoutEntry(entry) && workoutIdOf(entry) === workoutId),
  );
}

/**
 * ADR-0024, 5: refused entries of a household the user no longer belongs to go with it (pending
 * ones are still sent and answered).
 */
export function dropRejectedOutside(
  queue: readonly OfflineQueueEntry[],
  householdIds: readonly string[],
): OfflineQueueEntry[] {
  const kept = new Set(householdIds);
  return queue.filter(
    (entry) => !(isRejected(entry) && isWorkoutEntry(entry) && !kept.has(entry.householdId)),
  );
}

/**
 * Per training of the household with an entry not answered yet: "Wird gesendet" (pending) or
 * "Nicht gespeichert" (rejected). A training without one is saved.
 */
export function workoutSyncMarks(
  unsent: readonly OfflineQueueEntry[],
  householdId: string,
): Record<string, 'pending' | 'rejected'> {
  const marks: Record<string, 'pending' | 'rejected'> = {};
  for (const entry of unsent) {
    if (!isWorkoutEntry(entry) || entry.householdId !== householdId) continue;
    marks[workoutIdOf(entry)] = entry.rejected === true ? 'rejected' : 'pending';
  }
  return marks;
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

/** The row of `workouts` as the cache keeps it (snake case, like the server's document). */
function workoutRow(workout: Workout): Row {
  return {
    id: workout.id,
    household_id: workout.householdId,
    member_id: workout.memberId,
    sport_key: workout.sportKey,
    name: workout.name,
    date: workout.date,
    // Spec 0132. `updated_by` stays the server's until the answer: only the server sets it.
    status: workout.status,
    duration_s: workout.durationS,
    note: workout.note,
    capture: workout.capture,
    exercises: workout.exercises,
    edited_at: workout.editedAt,
    // Spec 0136: the calendar entry it was trained at.
    plan_entry_id: workout.planEntryId,
    series_id: workout.seriesId,
    occurrence_date: workout.occurrenceDate,
    // Spec 0139: an unknown Strecke (absent) leaves the cached one, as the server does.
    ...(workout.track !== undefined ? { track: workout.track } : {}),
    // Spec 0144: unknown Routen (absent) leave the cached ones, as the server does.
    ...(workout.routes !== undefined ? { routes: workout.routes } : {}),
    // Spec 0143, Entscheidung 2: none leaves the cached group and origin, as the server does.
    ...(workout.groupId ? { group_id: workout.groupId } : {}),
    ...(workout.copiedFromId ? { copied_from_id: workout.copiedFromId } : {}),
  };
}

/**
 * A saved training shows as it was saved, also a refused one (AC-026); a deletion removes it,
 * unless it was refused: then the training shows with "Nicht gespeichert".
 */
function workoutEffect(entry: WorkoutEntry, tables: TableRows, householdId: string): TableRows {
  if (entry.householdId !== householdId) return tables;
  if (entry.kind === 'saveWorkout') {
    const current = tables.workouts?.[entry.workout.id];
    return withRow(tables, 'workouts', { ...current, ...workoutRow(entry.workout) });
  }
  if (entry.rejected === true || !tables.workouts?.[entry.id]) return tables;
  const rows = { ...tables.workouts };
  delete rows[entry.id];
  return { ...tables, workouts: rows };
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
 * `articles`, `packing_items`, `shopping_runs`, `workouts`) of the household `householdId` (`tables` are its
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
  if (isWorkoutEntry(entry)) return workoutEffect(entry, tables, householdId);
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
 * server, store actions, packing and trainings alike, refused trainings included (spec 0111,
 * AC-027). Each entry is one action as the person made it, since repeated taps on the same item
 * already collapse in the queue (enqueue).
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
