// The offline queue (ADR-0008 addendum, ADR-0013): the offline actions of store mode and packing,
// one RPC per action, a run of pack entries as one set_packing_items_packed call. Spec 0108 adds
// starting, ending and "ein andermal" of the shared Einkaufsgang, spec 0111 (ADR-0024) trainings:
// a refused training is kept, marked, instead of being dropped.
import {
  applyQueue,
  confirmBase,
  discardRejected,
  dispatched,
  enqueue,
  isWorkoutEntry,
  markRejected,
  mergeWorkouts,
  remapQueue,
  requeue,
  sameTraining,
  workoutIdOf,
  workoutKeptMessage,
  workoutMergedMessage,
  workoutNotSavedMessage,
  WorkoutSchema,
  type PackEntry,
  type Row,
  type OfflineQueueEntry,
  type TableRows,
  type Workout,
} from '@housekeeping/core';

import { readableWorkout } from './db/mapping';
import type { EngineContext } from './engine-context';
import { unsent } from './engine-context';
import { persistQueue } from './engine-persistence';
import type { StoreAction } from './store';
import {
  isNetworkFailure,
  isTransient,
  TransportError,
  type AddEntry,
  type WorkoutSaveResult,
} from './transport';

function toAddEntry(entry: Extract<OfflineQueueEntry, { kind: 'add' }>): AddEntry {
  const first = entry.contributions[0];
  return {
    client_item_id: entry.clientItemId,
    client_article_id: entry.clientArticleId,
    article_name: first?.articleName ?? '',
    name_key: first?.nameKey ?? '',
    contributions: entry.contributions.map((contribution) => ({
      id: contribution.clientContributionId,
      source: { kind: 'manual' },
      count: contribution.count ?? null,
      qty: contribution.qty ?? null,
      unit: contribution.unit ?? null,
      note: contribution.note ?? null,
    })),
  };
}

function withSeq(
  ctx: EngineContext,
  entry: OfflineQueueEntry,
  from: OfflineQueueEntry,
): OfflineQueueEntry {
  const value = ctx.entrySeq.get(from);
  if (value !== undefined && !ctx.entrySeq.has(entry)) ctx.entrySeq.set(entry, value);
  return entry;
}

/** Items with a store action that has not been answered yet (the small dot). */
export function pendingItemIds(
  ctx: EngineContext,
  base: TableRows,
  householdId: string,
): Set<string> {
  const after = applyQueue(base, unsent(ctx), householdId);
  const ids = new Set<string>();
  if (after === base) return ids;
  for (const [id, row] of Object.entries(after.shopping_items ?? {})) {
    if (base.shopping_items?.[id] !== row) ids.add(id);
  }
  for (const [id, row] of Object.entries(after.shopping_contributions ?? {})) {
    if (base.shopping_contributions?.[id] !== row) ids.add(String(row.item_id));
  }
  return ids;
}

function scheduleRetry(ctx: EngineContext): void {
  if (ctx.retryTimer) return;
  const { retryDelays } = ctx;
  const delay = retryDelays[Math.min(ctx.retryAttempt, retryDelays.length - 1)] ?? 30_000;
  ctx.retryAttempt += 1;
  ctx.retryTimer = setTimeout(() => {
    ctx.retryTimer = undefined;
    void ctx.drain();
  }, delay);
}

export function noteFailure(ctx: EngineContext, error: unknown): void {
  if (isNetworkFailure(error) && !ctx.transport.isBlocked()) ctx.networkFailed = true;
}

export function noteSuccess(ctx: EngineContext): void {
  if (ctx.networkFailed) {
    ctx.networkFailed = false;
    ctx.rebuild();
  }
}

function rewriteQueue(
  ctx: EngineContext,
  rewrite: (entries: OfflineQueueEntry[]) => OfflineQueueEntry[],
): void {
  const before = ctx.queue;
  const after = rewrite(before);
  ctx.queue = after.map((entry, index) => {
    const from = before[index];
    return from ? withSeq(ctx, entry, from) : entry;
  });
}

/**
 * Sends the first offline-queue entry, or the run of pack entries at the front as one
 * set_packing_items_packed call (ADR-0013). False when it has to wait (transient failure).
 */
export async function sendEntry(
  ctx: EngineContext,
  entry: OfflineQueueEntry,
  run: readonly PackEntry[],
): Promise<boolean> {
  const { transport } = ctx;
  // Refused trainings before them stay where they are (spec 0111, AC-026).
  const leaving = new Set<OfflineQueueEntry>(run.length > 0 ? run : [entry]);
  // Spec 0223, AC-013: a training on its way may arrive although its answer gets lost.
  const sent = [...leaving].map((leaves) => withSeq(ctx, dispatched(leaves), leaves));
  let done = sent;
  let untaken = false;
  ctx.queue = ctx.queue.filter((candidate) => !leaving.has(candidate));
  ctx.inFlight = sent;
  void persistQueue(ctx);
  try {
    const ids: Record<string, string> = {};
    if (entry.kind === 'check') {
      const answer = await transport.setItemChecked(
        entry.itemId,
        entry.checked,
        entry.seenCheckSeq,
        entry.onList,
      );
      if (answer) {
        ctx.knownCheckSeq.set(answer.item_id, answer.check_seq);
        if (answer.item_id !== entry.itemId) ids[entry.itemId] = answer.item_id;
        // Later toggles of the same item were queued against the seq before this one.
        rewriteQueue(ctx, (entries) =>
          entries.map((candidate) =>
            candidate.kind === 'check' && candidate.itemId === entry.itemId
              ? { ...candidate, seenCheckSeq: answer.check_seq }
              : candidate,
          ),
        );
      }
    } else if (entry.kind === 'notAvailable') {
      await transport.setItemNotAvailable(entry.itemId, entry.value);
    } else if (entry.kind === 'assignArea') {
      await transport.assignArticleArea(entry.articleId, entry.areaId);
    } else if (entry.kind === 'startRun') {
      // Someone else started first: this device joins that gang, its queued marks follow.
      const answer = await transport.startShoppingRun(entry.householdId, entry.runId);
      if (answer.run_id !== entry.runId) ids[entry.runId] = answer.run_id;
    } else if (entry.kind === 'endRun') {
      await transport.endShoppingRun(entry.householdId, entry.runId);
    } else if (entry.kind === 'later') {
      await transport.setItemLater(entry.itemId, entry.runId, entry.later);
    } else if (entry.kind === 'saveWorkout') {
      // saved, stale and deleted all complete the entry; the pull brings the valid state.
      const { result, workout, lost } = await sendTraining(ctx, entry);
      if (workout !== entry.workout) done = [{ ...entry, workout }];
      else if (result === 'saved') {
        rewriteQueue(ctx, (entries) => confirmBase(entries, workout.id));
      }
      untaken = result !== 'saved';
      stopAfterSignOut(ctx);
      if (entry.restore === true && result !== 'deleted') await restorePhotos(ctx, entry);
      if (lost.length > 0) tellLost(ctx, workout, lost);
      // Spec 0201, REQ-001 (SA11-02): a change that was not taken is said, so nothing claims
      // „gesendet“; a „Rückgängig“ the server already has is the wanted state (AC-006).
      if (result !== 'saved' && entry.restore !== true) {
        ctx.options.onWriteRejected?.(workoutNotSavedMessage(entry.workout, result));
      }
    } else if (entry.kind === 'deleteWorkout') {
      if (entry.onlyPlanned !== true) {
        await transport.deleteWorkout(entry.householdId, entry.id, entry.editedAt);
      } else if ((await transport.deletePlannedWorkout(entry.householdId, entry.id)) === 'kept') {
        // Spec 0229, AC-034: trained meanwhile; the pull shows it again.
        untaken = true;
        const row = ctx.cache?.households[entry.householdId]?.tables.workouts?.[entry.id];
        const workout = row && readableWorkout(row);
        if (workout) ctx.options.onWriteRejected?.(workoutKeptMessage(workout));
      }
    } else if (entry.kind === 'pack') {
      const answer = await transport.setPackingItemsPacked(
        entry.householdId,
        run.map((packing) => ({
          item_id: packing.itemId,
          packed: packing.packed,
          seen_pack_seq: packing.seenPackSeq,
        })),
      );
      // Packstücke missing from the answer are gone meanwhile: their entries are done (AC-024).
      // The counters are known before anything else can be queued, so a later unpack of the
      // same Packstück carries the new one.
      const seqs = new Map(answer.map((row) => [row.item_id, row.pack_seq]));
      for (const [itemId, packSeq] of seqs) ctx.knownPackSeq.set(itemId, packSeq);
      rewriteQueue(ctx, (entries) =>
        entries.map((candidate) => {
          const packSeq = candidate.kind === 'pack' ? seqs.get(candidate.itemId) : undefined;
          return candidate.kind === 'pack' && packSeq !== undefined
            ? { ...candidate, seenPackSeq: packSeq }
            : candidate;
        }),
      );
    } else {
      const [answer] = await transport.addShoppingContributions(entry.householdId, [
        toAddEntry(entry),
      ]);
      if (answer && answer.item_id !== entry.clientItemId) {
        ids[entry.clientItemId] = answer.item_id;
      }
      if (answer && answer.article_id !== entry.clientArticleId) {
        ids[entry.clientArticleId] = answer.article_id;
      }
    }
    if (Object.keys(ids).length > 0) rewriteQueue(ctx, (entries) => remapQueue(entries, ids));
    noteSuccess(ctx);
    ctx.retryAttempt = 0;
    for (const settled of done) {
      ctx.settling.push({ entry: settled, confirmedAt: ctx.startedGeneration, untaken });
    }
    ctx.inFlight = [];
    void persistQueue(ctx);
    ctx.rebuild();
    void ctx.requestPull();
    return true;
  } catch (error) {
    ctx.inFlight = [];
    // Spec 0201, REQ-002 (SC11-04): a token not renewed yet is no refusal of a training.
    if (isTransient(error) || (isWorkoutEntry(entry) && isAuthFailure(error))) {
      noteFailure(ctx, error);
      // Back in front, merged with entries queued meanwhile, so counter entries cancel.
      ctx.queue = requeue(sent, ctx.queue).map((candidate) => withSeq(ctx, candidate, entry));
      void persistQueue(ctx);
      ctx.rebuild();
      if (entry.kind === 'saveWorkout' && setAside(ctx, entry.workout.id, error)) return true;
      scheduleRetry(ctx);
      return false;
    }
    const code = error instanceof TransportError ? error.code : 'unknown';
    if (isWorkoutEntry(entry) && ctx.cache?.householdIds.includes(entry.householdId)) {
      // Spec 0111, AC-026: kept as "Nicht gespeichert" until changed again or discarded; never
      // blocking the queue. A household the user does not belong to keeps nothing.
      ctx.queue = markRejected(ctx.queue, entry).map((candidate) => withSeq(ctx, candidate, entry));
      console.warn(`Training not saved: ${code}`);
      ctx.options.onWriteRejected?.(
        entry.kind === 'saveWorkout'
          ? workoutNotSavedMessage(entry.workout, 'rejected')
          : DROPPED_MESSAGE,
      );
    } else {
      // Permanent: dropped and logged, never blocking the queue (sync.md). No row data in logs.
      console.warn(`Store action dropped: ${code}`);
      // Spec 0201, REQ-001 (AC-004): no „Alle Änderungen gesendet“ after a dropped one. Nothing
      // of a household the user does not belong to is named.
      ctx.options.onWriteRejected?.(DROPPED_MESSAGE);
    }
    void persistQueue(ctx);
    ctx.rebuild();
    return true;
  }
}

/** Spec 0223, REQ-002: names the places where this device's change does not count. */
export function tellLost(ctx: EngineContext, workout: Workout, lost: readonly string[]): void {
  const other = ctx.appState?.members.find(
    (member) => member.id === workout.memberId && member.id !== ctx.userId,
  );
  ctx.options.onWriteRejected?.(workoutMergedMessage(workout, lost, other?.name));
}

/** Spec 0223, Entscheidung 9: so often a training is merged and saved again in one go. */
const MERGE_TRIES = 5;

/**
 * Spec 0223 (ADR-0024, Nachtrag 2026-12-23): saves a training on the state it was built on. When
 * the server has another one, that state is pulled, merged with this device's changes and saved
 * again; so is an entry whose base the server never confirmed, before anything is sent
 * (Entscheidung 16). Throws a permanent error when it cannot be merged or the tries are used up: the
 * entry then stays „Nicht gespeichert“ as this device has it. An entry without a base (an older app
 * version) goes out once, and the later state wins as a whole. Spec 0229, AC-033: a plan trained here
 * while someone deleted it is made again, since what is done always stays.
 */
async function sendTraining(
  ctx: EngineContext,
  entry: Extract<OfflineQueueEntry, { kind: 'saveWorkout' }>,
): Promise<{ result: WorkoutSaveResult; workout: Workout; lost: string[] }> {
  let { workout, base } = entry;
  let lost: string[] = [];
  let restore = entry.restore === true;
  let mergeFirst = entry.baseUnconfirmed === true;
  for (let tries = 0; tries < MERGE_TRIES;) {
    stopAfterSignOut(ctx);
    if (!mergeFirst) {
      tries += 1;
      const result = await ctx.transport.saveWorkout(
        entry.householdId,
        workout,
        restore,
        base === undefined ? undefined : (base?.editedAt ?? null),
      );
      if (result === 'deleted' && entry.base?.status === 'planned' && workout.status === 'done') {
        restore = true;
        continue;
      }
      if (result !== 'stale' || base === undefined) {
        return { result, workout, lost: result === 'saved' ? lost : [] };
      }
    }
    mergeFirst = false;
    const row = await pulledWorkoutRow(ctx, entry);
    // Deleted between the answer and the pull: the next try hears it from the server.
    if (!row) continue;
    const theirs = readableWorkout(row);
    // Always from this device's own state, so a second round repeats no decision of the first.
    const merged =
      theirs &&
      mergeWorkouts({
        known: [entry.base ?? null, ...(entry.maybeSent ?? [])],
        mine: entry.workout,
        theirs,
        times: entry.times,
      });
    if (!merged) throw new TransportError('permanent', 'merge_impossible');
    lost = merged.lost;
    // Nothing of mine is missing there, e.g. it had arrived and only the answer got lost.
    if (sameTraining(merged.workout, theirs)) return { result: 'saved', workout: theirs, lost };
    if (!WorkoutSchema.safeParse(merged.workout).success) {
      throw new TransportError('permanent', 'merge_invalid');
    }
    workout = merged.workout;
    base = theirs;
  }
  throw new TransportError('permanent', 'merge_tries');
}

/**
 * Spec 0228, REQ-003: the person signed out while a training was under way. The tabs of a browser
 * share the session, so another round would go out as whoever is signed in now.
 */
function stopAfterSignOut(ctx: EngineContext): void {
  if (ctx.cleared) throw new TransportError('transient', 'signed_out');
}

/** Spec 0228, Entscheidung 3: after so many failed pulls in a row a training holds up nothing. */
const MERGE_PULLS = 3;

/**
 * Spec 0228, REQ-002: a training that only waits for a pull is set aside once pulls keep failing, so
 * shopping, packing and other trainings go on. It stays in its place in the queue; the next pull
 * that works sends it again (`resumeSetAside`). False: it still holds the queue.
 */
function setAside(ctx: EngineContext, workoutId: string, error: unknown): boolean {
  if (!(error instanceof TransportError) || error.code !== PULL_FAILED) return false;
  ctx.failedMergePulls += 1;
  if (ctx.failedMergePulls < MERGE_PULLS) return false;
  ctx.setAside.add(workoutId);
  return true;
}

/** A pull was applied: the trainings set aside can be merged again. */
export function resumeSetAside(ctx: EngineContext): void {
  ctx.failedMergePulls = 0;
  if (ctx.setAside.size === 0) return;
  ctx.setAside.clear();
  void ctx.drain();
}

const PULL_FAILED = 'pull_failed';

/** The training as the server has it now, by the normal pull; waits like offline when it fails. */
async function pulledWorkoutRow(
  ctx: EngineContext,
  entry: Extract<OfflineQueueEntry, { kind: 'saveWorkout' }>,
): Promise<Row | undefined> {
  const before = ctx.startedGeneration;
  await ctx.pullFresh();
  if (ctx.appliedGeneration <= before) throw new TransportError('transient', PULL_FAILED);
  return ctx.cache?.households[entry.householdId]?.tables.workouts?.[entry.workout.id];
}

/** Spec 0201, REQ-001 (AC-004): a queue entry that was dropped for good. */
const DROPPED_MESSAGE = 'Eine Änderung ohne Netz wurde nicht übernommen.';

/** HTTP 401, `not_authenticated` and PostgREST's JWT errors: the token was not renewed yet. */
const AUTH_CODES = new Set(['not_authenticated', 'PGRST301', 'PGRST303']);
function isAuthFailure(error: unknown): boolean {
  return error instanceof TransportError && (error.status === 401 || AUTH_CODES.has(error.code));
}

/**
 * Spec 0201, REQ-003 (SC11-05): the pictures of the Mitschrift are no part of the document, so a
 * training created again by „Rückgängig“ gets them back here (idempotent). A refusal keeps the
 * training saved: only the pictures are lost (AC-010); a transient failure sends the entry again.
 */
async function restorePhotos(
  ctx: EngineContext,
  entry: Extract<OfflineQueueEntry, { kind: 'saveWorkout' }>,
): Promise<void> {
  const photos = entry.workout.capturePhotos ?? [];
  if (photos.length === 0) return;
  try {
    await ctx.transport.addWorkoutCapturePhotos(entry.householdId, entry.workout.id, photos);
  } catch (error) {
    // An expired token is retried with the training (REQ-002), as a network failure.
    if (isTransient(error) || isAuthFailure(error)) throw error;
    const code = error instanceof TransportError ? error.code : 'unknown';
    console.warn(`Pictures of a restored training not kept: ${code}`);
  }
}

function expectedRow(
  ctx: EngineContext,
  table: string,
  id: string,
): { server?: Row; expected?: Row } {
  for (const householdId of ctx.cache?.householdIds ?? []) {
    const tables = ctx.cache?.households[householdId]?.tables;
    if (!tables) continue;
    const confirmed = applyQueue(
      tables,
      [...ctx.settling.map((settled) => settled.entry), ...ctx.inFlight],
      householdId,
    );
    const expected = confirmed[table]?.[id];
    if (expected) return { server: tables[table]?.[id], expected };
  }
  return {};
}

/**
 * Spec 0223: the state a change is built on, null for a training not there yet; undefined (the old
 * rule) for one this version cannot read in full. Its pictures are no part of the document.
 */
function baseOf(row: Row | undefined): Workout | null | undefined {
  if (!row) return null;
  const workout = WorkoutSchema.safeParse({ ...readableWorkout(row), capturePhotos: undefined });
  return workout.success ? workout.data : undefined;
}

/** The training as shown is a state being sent, or one the server did not take. */
function isUnderWay(ctx: EngineContext, workoutId: string): boolean {
  return [
    ...ctx.inFlight,
    ...ctx.settling.flatMap(({ entry, untaken }) => (untaken ? [entry] : [])),
  ].some((entry) => isWorkoutEntry(entry) && workoutIdOf(entry) === workoutId);
}

export function enqueueStoreAction(ctx: EngineContext, action: StoreAction): void {
  let entry: OfflineQueueEntry;
  let baseRow: Row | undefined;
  if (action.kind === 'check') {
    const { server, expected } = expectedRow(ctx, 'shopping_items', action.itemId);
    const seen = Math.max(
      Number(server?.check_seq ?? 0),
      ctx.knownCheckSeq.get(action.itemId) ?? 0,
    );
    entry = { ...action, onList: action.onList ?? false, seenCheckSeq: seen };
    baseRow = expected;
  } else if (action.kind === 'notAvailable' || action.kind === 'later') {
    entry = action;
    baseRow = expectedRow(ctx, 'shopping_items', action.itemId).expected;
  } else if (action.kind === 'assignArea') {
    entry = action;
    baseRow = expectedRow(ctx, 'articles', action.articleId).expected;
  } else if (action.kind === 'saveWorkout' || action.kind === 'deleteWorkout') {
    // Known to the server, or on its way there: deleting it must be sent (ADR-0024, 2).
    baseRow = expectedRow(ctx, 'workouts', workoutIdOf(action)).expected;
    // Spec 0223: what this change was built on; an entry already waiting keeps its own (enqueue).
    const base = baseOf(baseRow);
    const unconfirmed = base !== undefined && isUnderWay(ctx, workoutIdOf(action));
    entry = { ...action, base, ...(unconfirmed && { baseUnconfirmed: true as const }) };
  } else if (action.kind === 'pack') {
    // The counter the device last saw: the cached row, or a newer answer to its own pack entry.
    // The expected row includes the run in flight, so an unpack queued meanwhile ("Rückgängig")
    // is kept instead of being taken for "no change" (ADR-0013).
    const { server, expected } = expectedRow(ctx, 'packing_items', action.itemId);
    const seen = Math.max(Number(server?.pack_seq ?? 0), ctx.knownPackSeq.get(action.itemId) ?? 0);
    entry = { ...action, seenPackSeq: seen };
    baseRow = expected;
  } else {
    entry = action;
  }
  const next = enqueue(ctx.queue, entry, baseRow);
  for (const candidate of next)
    if (!ctx.entrySeq.has(candidate)) ctx.entrySeq.set(candidate, ++ctx.seq);
  ctx.queue = next;
  void persistQueue(ctx);
  ctx.rebuild();
  // Sent after the current task: entries queued together ("Alles einpacken", one per
  // Packstück) leave as one run instead of the first one alone (ADR-0013).
  if (ctx.drainScheduled) return;
  ctx.drainScheduled = true;
  queueMicrotask(() => {
    ctx.drainScheduled = false;
    void ctx.drain();
  });
}

/** "Verwerfen" (spec 0111, AC-026): the refused entry goes, the server's state shows again. */
export function discardRejectedWorkout(ctx: EngineContext, workoutId: string): void {
  const next = discardRejected(ctx.queue, workoutId);
  if (next.length === ctx.queue.length) return;
  ctx.queue = next;
  void persistQueue(ctx);
  ctx.rebuild();
}
