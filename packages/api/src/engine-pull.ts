// The delta pull of the sync engine (docs/architecture/sync.md): realtime only signals, a pull
// applies what changed, and changes the base now contains leave the outbox.
import {
  applyMemberships,
  applyPull,
  createSyncCache,
  dropRejectedOutside,
  dropSettled,
  needsFullLoad,
  overriddenLabels,
  pullRequestFor,
  settledRows,
  type HouseholdCache,
  type PullResult,
  type SmallRow,
  type SyncCache,
  type SyncRow,
} from '@housekeeping/core';

import { isReflected } from './changes';
import { readableWorkout } from './db/mapping';
import {
  canReachServer,
  report,
  unsent,
  WRITE_REJECTED_MESSAGE,
  type EngineContext,
} from './engine-context';
import { resumeSetAside, tellLost } from './engine-offline-queue';
import { persistCache } from './engine-persistence';
import { isNetworkFailure, isTransient, TransportError } from './transport';

/**
 * Spec 0188, Entscheidung 2: a pull stage (the answer of the server, the write to the device) that
 * has not settled after this is given up. Twice the Supabase transport's 15 s: it sends a call
 * Postgres rolled back once more. A longer wait is a hang outside its timer.
 */
const PULL_STAGE_LIMIT_MS = 30_000;

/** The device write of a pull did not finish within the limit (IndexedDB stuck, spec 0188). */
class DeviceWriteStalled extends Error {
  override name = 'DeviceWriteStalled';
}

/**
 * Rejects with `late()` when `work` has not settled within the limit. Nobody waits for `work` any
 * more then, so a late answer is dropped (spec 0188, REQ-002).
 */
function withinStageLimit<T>(work: Promise<T>, late: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(late()), PULL_STAGE_LIMIT_MS);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

const serverStalled = () => new TransportError('transient', 'timeout', 0);

const smallKey = (row: SmallRow) =>
  typeof row.id === 'string' ? row.id : `${String(row.household_id)}:${String(row.profile_id)}`;

/**
 * Rows the safety window delivers again are new objects with the same content. Keeping the cached
 * object for the same version (`updated_at`) keeps domain objects identical, so screens only
 * re-render for real changes.
 */
function keepIdentity(previous: SyncCache, next: SyncCache): SyncCache {
  const small: SyncCache['small'] = {};
  for (const [table, rows] of Object.entries(next.small)) {
    const old = new Map((previous.small[table] ?? []).map((row) => [smallKey(row), row]));
    const kept = rows.map((row) => {
      const cached = old.get(smallKey(row));
      return cached && cached.updated_at === row.updated_at ? cached : row;
    });
    const before = previous.small[table];
    small[table] =
      before && before.length === kept.length && kept.every((row, index) => row === before[index])
        ? before
        : kept;
  }
  const households: SyncCache['households'] = {};
  for (const [householdId, household] of Object.entries(next.households)) {
    const old = previous.households[householdId];
    if (!old || old === household) {
      households[householdId] = household;
      continue;
    }
    const tables: HouseholdCache['tables'] = {};
    for (const [table, rows] of Object.entries(household.tables)) {
      const cachedRows = old.tables[table] ?? {};
      let changed = Object.keys(cachedRows).length !== Object.keys(rows).length;
      const kept: Record<string, SyncRow> = {};
      for (const [id, row] of Object.entries(rows)) {
        const cached = cachedRows[id];
        kept[id] = cached && cached.updated_at === row.updated_at ? cached : row;
        if (kept[id] !== cached) changed = true;
      }
      tables[table] = changed ? kept : cachedRows;
    }
    households[householdId] = { ...household, tables };
  }
  return { ...next, small, households };
}

/** One realtime channel per household while the engine runs. */
export function updateChannels(ctx: EngineContext): void {
  const { channels } = ctx;
  const wanted = new Set(ctx.running ? (ctx.cache?.householdIds ?? []) : []);
  for (const [householdId, unsubscribe] of channels) {
    if (!wanted.has(householdId)) {
      unsubscribe();
      channels.delete(householdId);
    }
  }
  for (const householdId of wanted) {
    if (!channels.has(householdId)) {
      channels.set(
        householdId,
        ctx.transport.subscribe(householdId, () => onSignal(ctx)),
      );
    }
  }
}

function onSignal(ctx: EngineContext): void {
  if (ctx.debounceTimer) clearTimeout(ctx.debounceTimer);
  ctx.debounceTimer = setTimeout(() => {
    ctx.debounceTimer = undefined;
    void requestPull(ctx);
  }, ctx.debounceMs);
}

/** Drops what the base now contains; a write whose answer got lost counts only if it arrived. */
function settle(ctx: EngineContext): void {
  const kept = new Set(
    dropSettled(
      ctx.commits.map((entry) => entry.changeset),
      ctx.appliedGeneration,
    ).map((changeset) => changeset.id),
  );
  let lost = false;
  for (const entry of ctx.commits) {
    if (kept.has(entry.changeset.id)) continue;
    const base = ctx.baseTables(entry.changeset.householdId);
    // Spec 0191, REQ-003: the rows as this change left them, for a later "Rückgängig".
    if (base) entry.settled = settledRows(entry.changeset.ops, base);
    if (!entry.unknownOutcome) continue;
    if (!base || !isReflected(base, entry.changeset.ops)) {
      entry.rejected = true;
      lost = true;
      report(entry, new TransportError('permanent', 'write_lost'));
    } else {
      report(entry);
    }
  }
  ctx.commits = ctx.commits.filter((entry) => kept.has(entry.changeset.id));
  ctx.settling = ctx.settling.filter((settled) => settled.confirmedAt >= ctx.appliedGeneration);
  if (lost) ctx.options.onWriteRejected?.(WRITE_REJECTED_MESSAGE);
}

/**
 * Spec 0223, AC-007: another device merged a training, and its later version of a set replaced one
 * of this person's: said when the pull brings it. Not where a change of this device, waiting or
 * settling with this pull, has the same value: it merged that itself, or wants the same.
 */
function tellOverridden(ctx: EngineContext, before: SyncCache, after: SyncCache): void {
  const own = [...ctx.settling.map(({ entry }) => entry), ...unsent(ctx)].flatMap((entry) =>
    entry.kind === 'saveWorkout' ? [entry.workout] : [],
  );
  for (const [householdId, household] of Object.entries(after.households)) {
    const old = before.households[householdId]?.tables.workouts;
    const rows = household.tables.workouts;
    if (!old || !rows || old === rows) continue;
    for (const [id, row] of Object.entries(rows)) {
      if (old[id] === row) continue;
      const [was, is] = [readableWorkout(old[id]), readableWorkout(row)];
      if (!was || !is) continue;
      const mine = own.filter((workout) => workout.id === id);
      const labels = overriddenLabels(ctx.userId, was, is, mine);
      if (labels.length > 0) tellLost(ctx, is, labels);
    }
  }
}

/** Spec 0230, REQ-005: remembers what the pull says about deleted trainings. */
function noteGone(ctx: EngineContext, result: PullResult): void {
  for (const [householdId, household] of Object.entries(result.households)) {
    const there = ctx.cache?.households[householdId]?.tables.workouts;
    for (const { table, id, deletedBy } of household.tombstones) {
      if (table !== 'workouts') continue;
      // An older deletion, delivered again: „Rückgängig“ brought the training back.
      if (there?.[id]) ctx.goneWorkouts.delete(id);
      else ctx.goneWorkouts.set(id, deletedBy);
    }
  }
}

async function pullOnce(ctx: EngineContext): Promise<void> {
  // Spec 0228, REQ-003: after the sign-out a late answer must not pull with the next session.
  if (ctx.cleared || !canReachServer(ctx)) return;
  const { cacheVersion, transport, userId } = ctx;
  const at = ctx.epoch;
  const generation = ++ctx.startedGeneration;
  const base =
    ctx.cache && ctx.cache.version === cacheVersion ? ctx.cache : createSyncCache(cacheVersion);
  let request = pullRequestFor(base);
  let result = await withinStageLimit(transport.syncPull(request), serverStalled);
  const stale = needsFullLoad(base, result.serverTime, {
    retentionDays: ctx.retentionDays,
    cacheVersion,
  }).householdIds.filter((householdId) => request.households[householdId]?.full === false);
  if (stale.length > 0) {
    // Longer offline than the deletion log is kept: load these households in full (AC-017).
    request = pullRequestFor(base, stale);
    result = await withinStageLimit(transport.syncPull(request), serverStalled);
  }
  if (at !== ctx.epoch) return;
  if (!(result.small.profiles ?? []).some((row) => row.id === userId)) {
    // Every pull carries the own profile; without it the account was deleted (e.g. db reset).
    ctx.options.onAccountMissing?.();
    return;
  }

  const memberOf = (result.small.household_members ?? [])
    .filter((row) => row.profile_id === userId)
    .map((row) => String(row.household_id));
  const next = keepIdentity(base, applyMemberships(applyPull(base, result), memberOf));
  ctx.cache = next;
  ctx.appliedGeneration = generation;
  ctx.lastSyncedAt = result.serverTime;
  ctx.pullRetryAttempt = 0;
  ctx.networkFailed = false;
  ctx.lastPullFailed = false;
  tellOverridden(ctx, base, next);
  settle(ctx);
  noteGone(ctx, result);
  // Refused trainings of a household the user lost go with it (ADR-0024, 5).
  ctx.queue = dropRejectedOutside(ctx.queue, next.householdIds);
  ctx.rebuild();
  updateChannels(ctx);
  resumeSetAside(ctx);
  try {
    await withinStageLimit(persistCache(ctx, next), () => new DeviceWriteStalled());
  } catch (error) {
    // What reached the device is unknown: the next pull writes every household again (REQ-003).
    for (const householdId of ctx.persisted.keys()) ctx.persisted.set(householdId, undefined);
    throw error;
  }
  // A household joined since the last pull is loaded in full right away (first start: 2 trips).
  ctx.joinedPending = memberOf.some((householdId) => !next.households[householdId]?.pulledAt);
  if (ctx.joinedPending) ctx.pullAgain = true;
}

/**
 * Spec 0219, REQ-001 (L15-04, L15-06): after a pull ended, the ones waiting for a pull that started
 * after them go on, unless a household joined in it still waits for its full load (the next pull,
 * already due). `all`: the loop ended, nobody waits for more.
 */
function releaseWaiters(ctx: EngineContext, all: boolean): void {
  if (ctx.pullWaiters.length === 0) return;
  const done = (waiter: { after: number }) =>
    all || (ctx.startedGeneration > waiter.after && !ctx.joinedPending);
  const waiting = ctx.pullWaiters.filter((waiter) => !done(waiter));
  for (const waiter of ctx.pullWaiters) if (done(waiter)) waiter.resolve();
  ctx.pullWaiters = waiting;
}

/**
 * Pulls now, or once more after the pull that is running, and resolves when a pull that started
 * after this call ended (spec 0219, REQ-001). `requestPull` resolves only with the end of the loop,
 * which realtime signals of a busy household kept going for minutes ("Wird angelegt …" 100 s).
 */
export function pullFresh(ctx: EngineContext): Promise<void> {
  const after = ctx.startedGeneration;
  const fresh = new Promise<void>((resolve) => ctx.pullWaiters.push({ after, resolve }));
  void requestPull(ctx);
  return fresh;
}

/**
 * Spec 0192, REQ-006 (O11-02): a pull that failed on the network while the browser says online
 * (a flaky connection, no `online` event will come) is tried again after the queue's delays
 * (1, 2, 5, 10, then every 30 s), not only by the 60-s interval.
 */
function schedulePullRetry(ctx: EngineContext): void {
  if (ctx.pullRetryTimer || !ctx.running) return;
  const { retryDelays } = ctx;
  const delay = retryDelays[Math.min(ctx.pullRetryAttempt, retryDelays.length - 1)] ?? 30_000;
  ctx.pullRetryAttempt += 1;
  ctx.pullRetryTimer = setTimeout(() => {
    ctx.pullRetryTimer = undefined;
    if (ctx.running) void requestPull(ctx);
  }, delay);
}

/** Pulls now, or once more after the pull that is running. */
export function requestPull(ctx: EngineContext): Promise<void> {
  if (ctx.pullPromise) {
    ctx.pullAgain = true;
    return ctx.pullPromise;
  }
  ctx.pullPromise = (async () => {
    try {
      do {
        ctx.pullAgain = false;
        try {
          ctx.joinedPending = false;
          await pullOnce(ctx);
        } catch (error) {
          if (isNetworkFailure(error)) {
            ctx.networkFailed = !ctx.transport.isBlocked();
            if (ctx.networkFailed) schedulePullRetry(ctx);
          } else ctx.lastPullFailed = !isTransient(error);
          if (!(error instanceof TransportError)) {
            console.warn(`Sync failed: ${error instanceof Error ? error.name : 'unknown'}`);
          }
          ctx.pullAgain = false;
          ctx.joinedPending = false;
        }
        releaseWaiters(ctx, false);
      } while (ctx.pullAgain && ctx.running);
    } finally {
      ctx.pullPromise = undefined;
      releaseWaiters(ctx, true);
      ctx.firstPullDone = true;
      ctx.rebuild();
    }
  })();
  ctx.publishSyncState();
  return ctx.pullPromise;
}
