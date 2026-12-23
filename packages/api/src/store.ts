import type {
  AiChat,
  Activity,
  ActivityKind,
  ActivitySeries,
  ActivitySeriesException,
  SeriesNote,
  Area,
  Article,
  Chore,
  ChoreEvent,
  CollectionRecipe,
  FeedbackEntry,
  Household,
  Id,
  ISODate,
  ItemComment,
  MealPlanEntry,
  Member,
  NotificationSettings,
  PackingBag,
  PackingBagItem,
  PackingItem,
  PackingListBag,
  Recipe,
  RecurringItem,
  SelectionItem,
  Restaurant,
  RowOp,
  SavedPrompt,
  ShoppingRun,
  ShoppingItem,
  Store,
  OfflineQueueEntry,
  Trip,
  Workout,
  Equipment,
  Exercise,
  SportType,
  BodyProfile,
  WeightEntry,
  SportGoal,
  WorkoutTemplate,
  CircuitTemplate,
} from '@housekeeping/core';
import { useSyncExternalStore } from 'react';

import { WRITE_REJECTED_MESSAGE } from './engine-context';
import { isNetworkFailure, isTransient, type ChangeOp, type Transport } from './transport';

/** Everything that belongs to one household (one tenant). */
export interface HouseholdData {
  household: Household;
  areas: Area[];
  articles: Article[];
  stores: Store[];
  recipes: Recipe[];
  /** Spec 0009: what each collection contains (in creation order; core orders them by sort). */
  collectionRecipes: CollectionRecipe[];
  restaurants: Restaurant[];
  activities: Activity[];
  /** Spec 0041: "Aktivitätsarten" (creation order), series and their exceptions. */
  activityKinds: ActivityKind[];
  activitySeries: ActivitySeries[];
  activitySeriesExceptions: ActivitySeriesException[];
  /** Spec 0162: the Notiz of single Termine of a series. */
  seriesNotes: SeriesNote[];
  planEntries: MealPlanEntry[];
  /** Spec 0098: comments at recipes, restaurants and activities, in creation order. */
  itemComments: ItemComment[];
  items: ShoppingItem[];
  /** Spec 0108: the household's running Einkaufsgang (at most one; empty when none runs). */
  shoppingRuns: ShoppingRun[];
  /** Spec 0060: "Dauerposten" in creation order. */
  recurringItems: RecurringItem[];
  /** Spec 0066: the household's KI-Agent chats, last used first. */
  aiChats: AiChat[];
  /** Spec 0070, REQ-002: the shared selection. */
  selectionItems: SelectionItem[];
  /** Spec 0101: the household's saved prompts of the AI Agent (creation order). */
  savedPrompts: SavedPrompt[];
  chores: Chore[];
  choreEvents: ChoreEvent[];
  /** Spec 0022: trips with their people (rows of trips and trip_members). */
  trips: Trip[];
  feedback: FeedbackEntry[];
  /** Spec 0012: Reisetaschen and their Packstücke (in creation order; sort with core). */
  packingBags: PackingBag[];
  packingBagItems: PackingBagItem[];
  /** Taschen der Packlisten and their Packstücke (in creation order). */
  packingListBags: PackingListBag[];
  packingItems: PackingItem[];
  /**
   * Spec 0111: the household's Trainingseinheiten (creation order), written only through
   * save_workout / delete_workout. A former member's training has `memberId` null.
   */
  workouts: Workout[];
  /**
   * Spec 0111: trainings with an entry in the offline queue not answered yet: "Wird gesendet"
   * (pending) or "Nicht gespeichert" (rejected, AC-026). A training not named here is saved.
   */
  workoutSync: Readonly<Record<Id, 'pending' | 'rejected'>>;
  /** Spec 0130: the Sportarten (read only), Geräte and Übungen of the household (creation order). */
  sportTypes: SportType[];
  equipment: Equipment[];
  exercises: Exercise[];
  /** Spec 0133: the Körperprofile and Gewichtseinträge of the household (creation order). */
  bodyProfiles: BodyProfile[];
  weightEntries: WeightEntry[];
  /** Spec 0138: the household's Ziele (creation order). */
  sportGoals: SportGoal[];
  /** Spec 0142: the household's Vorlagen (creation order). */
  workoutTemplates: WorkoutTemplate[];
  /** Spec 0234: the household's Timer-Vorlagen (creation order). */
  circuitTemplates: CircuitTemplate[];
  /**
   * The signed-in member's own row of notification_settings in this household (created by the
   * server; undefined until the first pull brought it): her acknowledged notices (spec 0051).
   */
  notificationSettings?: NotificationSettings;
}

export interface AppState {
  today: ISODate;
  /** Members are people; they can belong to several households. */
  members: Member[];
  currentMemberId: Id;
  activeHouseholdId: Id;
  households: Record<Id, HouseholdData>;
  /**
   * Only store actions right now: no connection (also the simulated one of the offline switch),
   * or this app version is below the server's minimum (spec 0014, AC-025).
   */
  offline: boolean;
  /**
   * The store last chosen in "Einkaufen" on this device, per household (spec 0006, REQ-007);
   * null = "Ohne Markt – nach Bereichen". Never sent to the server; cleared at sign-out.
   */
  storeChoices?: Readonly<Record<Id, Id | null>>;
}

// The sync engine (spec 0003) owns the state and publishes it here; commands change it only
// through `commit`, which hands the change to the engine. Without a signed-in user there is no
// state: the app shows nothing that reads it (AuthGate).
let state: AppState | undefined;
const listeners = new Set<() => void>();

export function getState(): AppState {
  if (!state) throw new Error('No state: nobody is signed in or the backend has not loaded yet.');
  return state;
}

export function setState(update: (current: AppState) => AppState): void {
  const next = update(getState());
  if (next === state) return;
  state = next;
  notify();
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** Replaces the active household's data immutably. */
export function updateData(update: (data: HouseholdData) => HouseholdData): void {
  if (!committing) throw new Error('Data changes go through commit().');
  setState((current) => {
    const data = current.households[current.activeHouseholdId];
    if (!data) return current;
    const next = update(data);
    if (next === data) return current;
    return { ...current, households: { ...current.households, [current.activeHouseholdId]: next } };
  });
}

// ---------- The engine ----------

/** Thrown by an online-only command while offline (the UI disables them). */
/**
 * Spec 0192, REQ-005 (O11-01): a held save did not reach the server because of the connection; the
 * change is taken back, the window keeps what was typed and offers "Erneut versuchen".
 */
export class NotSavedError extends Error {
  constructor(network: boolean) {
    super(
      network
        ? 'Nicht gespeichert – keine Verbindung.'
        : 'Nicht gespeichert – der Server antwortet gerade nicht.',
    );
    this.name = 'NotSavedError';
  }
}

export class OfflineError extends Error {
  constructor() {
    super('Offline – zum Bearbeiten brauchst du Netz');
    this.name = 'OfflineError';
  }
}

export interface RpcContext<T> {
  /** What the command returned. */
  result: T;
  householdId: string;
  /** The local effect as row operations (shown until the server confirmed and a pull applied). */
  ops: RowOp[];
}

/**
 * One of the four store-mode actions, packing (ADR-0013) or a training (spec 0111, ADR-0024);
 * `seenCheckSeq` and `seenPackSeq` are filled in by the engine from what the device last saw of
 * the server.
 */
export type StoreAction =
  | { kind: 'check'; itemId: string; checked: boolean; onList?: boolean }
  | { kind: 'pack'; householdId: string; itemId: string; packed: boolean }
  | Exclude<OfflineQueueEntry, { kind: 'check' | 'pack' }>;

/**
 * How a command's change reaches the server (ADR-0011):
 * - diff: the rows before and after become one `apply_changes` call (or `send`), limited to the
 *   writable columns; every delete per table must be declared in `maxDeletes` (default 0).
 * - rpc: a dedicated RPC; the local effect is shown until it is confirmed. `inverse` makes it
 *   undoable.
 * The four store actions do not go through commit but through `queueStoreAction`.
 */
export type CommitSpec<T> = (
  | {
      path: 'diff';
      maxDeletes?: Partial<Record<string, number>>;
      /**
       * Sends the diff through another RPC than apply_changes that takes the same ops (spec 0037:
       * save_recipe_page). "Rückgängig" still goes through apply_changes.
       */
      send?: (
        transport: Transport,
        householdId: string,
        ops: readonly ChangeOp[],
      ) => Promise<unknown>;
    }
  | {
      path: 'rpc';
      send: (transport: Transport, context: RpcContext<T>) => Promise<unknown>;
      inverse?: (
        transport: Transport,
        context: RpcContext<T>,
        response: unknown,
      ) => Promise<unknown>;
    }
) & {
  /**
   * The hint when the server refuses this change, for refusals with a known cause (e.g. the
   * article was deleted meanwhile); undefined = "Hat nicht geklappt – bitte noch einmal versuchen".
   */
  rejectedMessage?: (error: unknown) => string | undefined;
  /**
   * Spec 0192, REQ-005: set by `commitHeld`. A failure of the connection takes the change back at
   * once and reports it, instead of waiting for a pull to show whether it arrived.
   */
  held?: boolean;
};

/** How the server took a change: no error = applied; otherwise refused (or lost) with the error. */
export type CommitOutcome = (error?: unknown) => void;

/** What the store needs from the sync engine. */
export interface BackendHooks {
  /** Commands are refused: offline, or below the minimum app version (spec 0014). */
  isOffline(): boolean;
  recordChange<T>(
    spec: CommitSpec<T>,
    before: AppState,
    after: AppState,
    result: T,
    onOutcome?: CommitOutcome,
  ): void;
  enqueueStoreAction(action: StoreAction): void;
  /** "Verwerfen" (spec 0111, AC-026): drops the refused queue entry of the training. */
  discardRejectedWorkout(workoutId: string): void;
  /** The restore returns false when it took nothing back (spec 0191, REQ-003). */
  undoable(): () => boolean;
  setSimulatedOffline(offline: boolean): void;
  /** Keeps the household chosen on this device for the next start. */
  rememberActiveHousehold(householdId: string): void;
  /** Keeps the store chosen in "Einkaufen" on this device (spec 0006, AC-042). */
  rememberShoppingStore(householdId: string, storeId: string | null): void;
}

let backend: BackendHooks | undefined;
let committing = false;

export function attachBackend(hooks: BackendHooks, initial: AppState): void {
  backend = hooks;
  state = initial;
  notify();
}

export function detachBackend(hooks: BackendHooks): void {
  if (backend !== hooks) return;
  backend = undefined;
  state = undefined;
  notify();
}

function requireBackend(): BackendHooks {
  if (!backend) throw new Error('Du bist nicht angemeldet.');
  return backend;
}

/** Only the store actions work: no connection, or below the minimum app version. */
export function isOffline(): boolean {
  return backend?.isOffline() ?? false;
}

/** The engine publishes the visible state. */
export function publishState(hooks: BackendHooks, next: AppState): void {
  if (backend !== hooks || next === state) return;
  state = next;
  notify();
}

export function rememberActiveHousehold(householdId: string): void {
  backend?.rememberActiveHousehold(householdId);
}

/** Kept on the device, bound to the user. */
export function rememberShoppingStore(storeId: Id | null): void {
  requireBackend().rememberShoppingStore(getState().activeHouseholdId, storeId);
}

export function simulateOffline(offline: boolean): void {
  requireBackend().setSimulatedOffline(offline);
}

/**
 * Runs a command: the change is computed from the state before and after and handed to the
 * engine.
 */
export function commit<T>(spec: CommitSpec<T>, run: () => T): T {
  // A command that uses another command (the assistant, a proposal) is still one change: the
  // inner one runs as part of the outer commit.
  if (committing) return run();
  return record(requireBackend(), spec, run);
}

/** One of the four store actions (ADR-0008 addendum): queued, shown at once, works offline. */
export function queueStoreAction(action: StoreAction): void {
  if (committing) throw new Error('A store action cannot run inside a command.');
  requireBackend().enqueueStoreAction(action);
}

/** "Verwerfen" of a refused training (spec 0111, AC-026); works offline. */
export function discardRejectedWorkout(workoutId: Id): void {
  requireBackend().discardRejectedWorkout(workoutId);
}

/**
 * Like commit, for a caller that must know whether the server took the change (a photo upload
 * deletes its file when the path was refused). Resolves with the command's result once the server
 * applied it, rejects with the server's error when it refused it or the change got lost. The
 * local effect shows at once, as with commit. Inside another command: right away.
 */
export async function commitConfirmed<T>(spec: CommitSpec<T>, run: () => T): Promise<T> {
  if (committing) return commit(spec, run);
  let report: CommitOutcome = () => {};
  const outcome = new Promise<void>((resolve, reject) => {
    report = (error) => (error === undefined ? resolve() : reject(error));
  });
  const result = record(requireBackend(), spec, run, report);
  await outcome;
  return result;
}

/** The changes `commitWatched` waits for; set only while its command runs. */
let watching: Promise<void>[] | undefined;
/** Set only while `commitHeld`'s command runs, never across the network. */
let holding = false;

/**
 * Spec 0192, REQ-005 (O11-01): `commitWatched` for a window that closes only once the server took
 * the change. A failure of the connection takes the change back at once and rejects with
 * `NotSavedError` (no toast: the window says it); a refusal rejects with the command's hint.
 * Only for commands that set a value: the change may have arrived after all, and "Erneut
 * versuchen" sends it again (no inserts with a server id, no counters).
 */
export function commitHeld<T>(run: () => T): Promise<T> {
  // Spec 0203 (C12-04): held only while the command runs. Across the network round trip another
  // window's save would be held too and taken back on a failure although it may have arrived.
  return commitWatched(() => {
    holding = true;
    try {
      return run();
    } finally {
      holding = false;
    }
  });
}

/**
 * Spec 0067, REQ-009: runs one of the app's commands as it is (its own commit and RPC) and
 * resolves once the server took every change it made; rejects with the command's own hint
 * ("Den Artikel gibt es nicht mehr …") when the server refused one. A validation error of the
 * command rejects at once, before anything changed.
 */
export async function commitWatched<T>(run: () => T): Promise<T> {
  const outcomes: Promise<void>[] = [];
  watching = outcomes;
  let result: T;
  try {
    result = run();
  } finally {
    watching = undefined;
  }
  await Promise.all(outcomes);
  return result;
}

/**
 * Spec 0180 (E8-13, F8-07): `commitWatched` for a window that shows the change at once and must
 * still hear a refusal: the result now, `saved` once the server took every change (it rejects
 * with the command's hint otherwise). A command that fails before anything changed throws at once.
 */
export function commitSaved<T>(run: () => T): { result: T; saved: Promise<void> } {
  let outcome: { result: T } | { error: unknown } = { error: new Error('not run') };
  const saved = commitWatched(() => {
    try {
      outcome = { result: run() };
    } catch (error) {
      outcome = { error };
    }
  });
  const done = outcome as { result: T } | { error: unknown };
  if ('error' in done) {
    saved.catch(() => undefined);
    throw done.error;
  }
  return { result: done.result, saved };
}

function watch<T>(spec: CommitSpec<T>): { report: CommitOutcome; outcome: Promise<void> } {
  let report: CommitOutcome = () => {};
  const outcome = new Promise<void>((resolve, reject) => {
    report = (error) =>
      error === undefined
        ? resolve()
        : reject(
            spec.held && isTransient(error)
              ? new NotSavedError(isNetworkFailure(error))
              : new Error(spec.rejectedMessage?.(error) ?? WRITE_REJECTED_MESSAGE),
          );
  });
  return { report, outcome };
}

function record<T>(
  hooks: BackendHooks,
  spec: CommitSpec<T>,
  run: () => T,
  onOutcome?: CommitOutcome,
): T {
  if (hooks.isOffline()) throw new OfflineError();
  const before = getState();
  committing = true;
  let result: T;
  try {
    result = run();
  } catch (error) {
    state = before;
    notify();
    throw error;
  } finally {
    committing = false;
  }
  const after = getState();
  const recorded = holding && !onOutcome && watching ? { ...spec, held: true } : spec;
  const watched = !onOutcome && watching ? watch(recorded) : undefined;
  try {
    hooks.recordChange(recorded, before, after, result, onOutcome ?? watched?.report);
  } catch (error) {
    state = before;
    notify();
    throw error;
  }
  if (watched) watching?.push(watched.outcome);
  return result;
}

/** The current state, undefined before anything was published (no throw, unlike getState). */
export function peekState(): AppState | undefined {
  return state;
}

export function getData(): HouseholdData {
  const current = getState();
  const data = current.households[current.activeHouseholdId];
  if (!data) throw new Error(`Unknown household ${current.activeHouseholdId}`);
  return data;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribes a component to a slice of the state. The selector must return a stored reference. */
export function useAppSelector<T>(select: (state: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(getState()),
    () => select(getState()),
  );
}

export function useDataSelector<T>(select: (data: HouseholdData) => T): T {
  return useAppSelector((current) => {
    const data = current.households[current.activeHouseholdId];
    if (!data) throw new Error(`Unknown household ${current.activeHouseholdId}`);
    return select(data);
  });
}

/**
 * "Rückgängig": take a snapshot, run the command, offer the returned restore in a toast. The
 * restore sends the inverse of the changes made since (`undoable`); it returns false and takes
 * nothing back when someone changed one of their rows meanwhile (spec 0191, REQ-003).
 */
export function snapshot(): () => boolean {
  return requireBackend().undoable();
}

/** Ids are created on the client (optimistic UI) as UUIDs, like the database's. */
export function newId(): Id {
  return crypto.randomUUID();
}

export function nowISO(): string {
  return new Date().toISOString();
}
