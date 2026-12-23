// Sign-in (spec 0003, REQ-001/REQ-002, ADR-0003): Google via PKCE, local test accounts behind the
// developer switch. The local cache belongs to the signed-in user: sign-out and a change of user
// clear it before anything else happens (AC-003).
import type { AccountDeletionPlan } from '@housekeeping/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

import { deleteAccountOnServer, SessionChangedError } from './account-deletion';
import {
  fetchPublishedVersion,
  readMinAppVersion,
  startAppVersionCheck,
  VERSION_FILE_PATH,
} from './app-version';
import { browserEnvironment, resetLocalData, startBackend } from './backend';
import { TEST_ACCOUNTS, TEST_PASSWORD, type TestAccountKey } from './dev-accounts';
import { createIndexedDbStorage, type Storage } from './storage';

export const NOT_INVITED_MESSAGE =
  'Diese Adresse ist nicht eingeladen. Bitte lass dich von jemandem aus deinem Haushalt einladen.';
export const SIGN_IN_FAILED_MESSAGE = 'Anmelden hat nicht geklappt – bitte noch einmal versuchen.';
export const ACCOUNT_GONE_MESSAGE = 'Dein Konto gibt es nicht mehr – bitte melde dich neu an.';
/** Spec 0222: after "Konto löschen" on this device. */
export const ACCOUNT_DELETED_MESSAGE = 'Dein Konto ist gelöscht.';
const DELETED_INCOMPLETE_MESSAGE = `${ACCOUNT_DELETED_MESSAGE} Die Daten auf diesem Gerät ließen sich nicht ganz löschen – das passiert beim nächsten Start.`;
export const SIGN_OUT_INCOMPLETE_MESSAGE =
  'Abgemeldet. Die Daten auf diesem Gerät ließen sich nicht ganz löschen – das passiert beim nächsten Start.';

/** Where supabase-js keeps the session (browser storage on the web, ADR-0003). */
const AUTH_STORAGE_KEY = 'housekeeping.auth';
/** Set while clearing the local data at sign-out is still owed (it failed once). */
const CLEAR_PENDING_KEY = 'housekeeping.clear-pending';

// ---------- configuration ----------

export interface AuthConfig {
  supabaseUrl: string;
  publishableKey: string;
  /** EXPO_PUBLIC_DEV_LOGIN=1: offers the local test accounts. */
  devLogin: boolean;
}

/** Only the public `EXPO_PUBLIC_*` values; the app passes them in (Expo inlines them there). */
export interface PublicEnv {
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  EXPO_PUBLIC_DEV_LOGIN?: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** Fails loudly on a missing value and on the developer switch against a non-local Supabase. */
export function readAuthConfig(env: PublicEnv): AuthConfig {
  const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!supabaseUrl) throw new Error('EXPO_PUBLIC_SUPABASE_URL is not set.');
  if (!publishableKey) throw new Error('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set.');
  let host: string;
  try {
    host = new URL(supabaseUrl).hostname;
  } catch {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL is not a URL.');
  }
  const devLogin = env.EXPO_PUBLIC_DEV_LOGIN === '1';
  if (devLogin && !LOCAL_HOSTS.has(host)) {
    // AC-007: test accounts never against a shared Supabase.
    throw new Error('EXPO_PUBLIC_DEV_LOGIN=1 is only allowed with a local Supabase.');
  }
  return { supabaseUrl, publishableKey, devLogin };
}

// ---------- error messages ----------

export interface AuthErrorLike {
  name?: string;
  message: string;
  code?: string;
  status?: number;
}

const REDIRECT_ERROR_PARAMS = ['error', 'error_code', 'error_description'] as const;

const mentionsNotInvited = (values: readonly unknown[]) =>
  values.some((value) => typeof value === 'string' && value.includes('not_invited'));

/** The German message for a failed sign-in; the hook's `not_invited` gets its own (AC-002). */
export function authErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    if (mentionsNotInvited([record.message, record.code, record.msg, record.error_description])) {
      return NOT_INVITED_MESSAGE;
    }
  }
  return SIGN_IN_FAILED_MESSAGE;
}

function redirectParams(href: string): URLSearchParams {
  const url = new URL(href);
  const params = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : '');
  url.searchParams.forEach((value, key) => params.set(key, value));
  return params;
}

/** The error Supabase Auth put into the redirect back to the app, as German message. */
export function readRedirectError(href: string): string | undefined {
  const params = redirectParams(href);
  const values = REDIRECT_ERROR_PARAMS.map((key) => params.get(key));
  if (values.every((value) => value === null)) return undefined;
  return mentionsNotInvited(values) ? NOT_INVITED_MESSAGE : SIGN_IN_FAILED_MESSAGE;
}

/** The address without the error parameters, so a reload does not show the error again. */
export function withoutRedirectError(href: string): string {
  const url = new URL(href);
  for (const key of REDIRECT_ERROR_PARAMS) url.searchParams.delete(key);
  if (url.hash.startsWith('#')) {
    const hash = new URLSearchParams(url.hash.slice(1));
    if (REDIRECT_ERROR_PARAMS.some((key) => hash.has(key))) {
      for (const key of REDIRECT_ERROR_PARAMS) hash.delete(key);
      url.hash = hash.toString();
    }
  }
  return url.toString();
}

/** Parameters of the PKCE redirect that supabase-js reads (`sb_flow_id`: its flow id). */
const CALLBACK_PARAMS = ['code', 'sb_flow_id', ...REDIRECT_ERROR_PARAMS] as const;

/**
 * The address without the sign-in callback (code, flow id, errors), once supabase-js has
 * exchanged the code or failed to: a reload must not try again, and the code must not linger in
 * the history.
 */
export function withoutAuthCallback(href: string): string {
  const url = new URL(withoutRedirectError(href));
  for (const key of CALLBACK_PARAMS) url.searchParams.delete(key);
  return url.toString();
}

// ---------- the Supabase client ----------

/** Where the session is kept; the web uses browser storage, native will use secure storage. */
export interface SessionStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
}

function browserSessionStorage(): SessionStorage | undefined {
  const target = globalThis as { localStorage?: SessionStorage };
  try {
    return target.localStorage;
  } catch {
    return undefined;
  }
}

const isBrowser = () => typeof (globalThis as { document?: unknown }).document !== 'undefined';

function createSupabaseClient(
  config: AuthConfig,
  storage: SessionStorage | undefined = browserSessionStorage(),
): SupabaseClient {
  return createClient(config.supabaseUrl, config.publishableKey, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: isBrowser(),
      persistSession: true,
      autoRefreshToken: true,
      storageKey: AUTH_STORAGE_KEY,
      storage,
    },
    global: { fetch: fetchWithAuthLimit },
  });
}

// ---------- the controller ----------

export interface SessionLike {
  user: { id: string; email?: string };
}

/** The part of `supabase.auth` the controller uses. */
export interface AuthApi {
  getSession(): Promise<{
    data: { session: SessionLike | null };
    error: AuthErrorLike | null;
  }>;
  onAuthStateChange(callback: (event: string, session: SessionLike | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
  signInWithOAuth(credentials: {
    provider: 'google';
    options: { redirectTo: string };
  }): Promise<{ error: AuthErrorLike | null }>;
  signInWithPassword(credentials: {
    email: string;
    password: string;
  }): Promise<{ data: { session: SessionLike | null }; error: AuthErrorLike | null }>;
  signOut(options: { scope: 'local' }): Promise<{ error: AuthErrorLike | null }>;
  /** Asks the server about the session's user (the account may have been deleted). */
  getUser(): Promise<{ data: { user: { id: string } | null }; error: AuthErrorLike | null }>;
}

/** A flag that survives a reload (localStorage on the web). */
export interface Marker {
  isSet(): Promise<boolean>;
  set(): Promise<void>;
  unset(): Promise<void>;
}

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn';
  user?: AuthUser;
  /** German message for the login screen. */
  error?: string;
  /** Good news for the login screen: "Dein Konto ist gelöscht." (spec 0222). */
  notice?: string;
  /**
   * Spec 0203, REQ-003 (L12-04): while loading, the cache of the signed-in user takes longer than
   * `loadPatienceMs` (`slow`, it goes on loading) or could not be loaded (`failed`). The session
   * stays either way; slow loading never signs out. Spec 0212, REQ-008 (T14-08): still loading after
   * `LOAD_GIVE_UP_MS` (`stuck`): a reload meets the same hang, so the way out shows too.
   */
  stalled?: 'slow' | 'stuck' | 'failed';
}

export interface AuthControllerOptions {
  auth: AuthApi;
  devLogin: boolean;
  /** Where Google sends the browser back to. */
  redirectUrl(): string;
  /** An error from the redirect back to the app (readRedirectError). */
  redirectError?: string;
  /** Loads this user's cache and starts the sync. */
  startData(userId: string): Promise<void>;
  /** After this long the splash says the cache is still loading (default LOAD_PATIENCE_MS). */
  loadPatienceMs?: number;
  /** Clears cache, offline queue and outbox on this device. */
  resetData(): Promise<void>;
  /** The user of the session in storage, when it cannot be refreshed for lack of network. */
  storedUser(): Promise<AuthUser | undefined>;
  /** Removes the stored session right away (supabase-js may still be busy refreshing it). */
  forgetSession?(): Promise<void>;
  /** Clearing the local data is still owed from a failed sign-out; retried on start. */
  clearMarker?: Marker;
  /** The address carries a PKCE `code`: without a session afterwards, the sign-in failed. */
  authCodeInUrl?: boolean;
  /** Removes the callback parameters from the address; called once the session was read. */
  cleanUrl?(): void;
}

export interface AuthController {
  getState(): AuthState;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  stop(): void;
  signInWithGoogle(): Promise<void>;
  signInWithTestAccount(key: TestAccountKey): Promise<void>;
  signOut(): Promise<void>;
  /**
   * Spec 0222: runs `work`, which deletes the account on the server, then clears this device like a
   * sign-out; the login says it is deleted. Rejects with the error of `work` while the account is
   * still there; the session stays then. `stillHer`: whether the session stored now is still this
   * person's; another tab may have changed it before this one hears of it.
   */
  deleteAccount(
    work: (userId: string, stillHer: () => Promise<boolean>) => Promise<void>,
  ): Promise<void>;
  /** Asks the server whether the signed-in account still exists (start, back online). */
  checkAccount(): Promise<void>;
  /** The sync found no profile of this user: the account was deleted. */
  accountMissing(userId: string): void;
}

/** A network failure while refreshing the token: the session is still valid (AC-004). */
const isRetryable = (error: AuthErrorLike) =>
  error.name === 'AuthRetryableFetchError' || error.status === 0;

/** Supabase Auth: "User from sub claim in JWT does not exist" (403 user_not_found). */
const isAccountGone = (error: AuthErrorLike) => error.code === 'user_not_found';

const errorName = (error: unknown) => (error instanceof Error ? error.name : 'unknown');

/** Spec 0093, REQ-002 / spec 0203, REQ-003: when the splash says that loading takes longer. */
const LOAD_PATIENCE_MS = 10_000;
/**
 * Spec 0212, REQ-008 (T14-08): a load still not done after this long hangs, e.g. on WebKit's
 * IndexedDB held by another tab of the same browser; "Neu laden" met the same hang for minutes.
 */
const LOAD_GIVE_UP_MS = 30_000;
/**
 * Spec 0212, REQ-009 (T14-08): the clearing of a sign-out waits so long at most; a storage that
 * never answers must not keep the way out from signing out.
 */
const RESET_PATIENCE_MS = 5_000;

/** `work`, or a `TimeoutError` once it took `RESET_PATIENCE_MS` (it goes on in the background). */
function withinPatience(work: Promise<void>): Promise<void> {
  let wait: ReturnType<typeof setTimeout> | undefined;
  const patience = new Promise<never>((_, reject) => {
    wait = setTimeout(
      () => reject(Object.assign(new Error('Clearing timed out'), { name: 'TimeoutError' })),
      RESET_PATIENCE_MS,
    );
  });
  return Promise.race([work, patience]).finally(() => clearTimeout(wait));
}

const toUser = (session: SessionLike): AuthUser => ({
  id: session.user.id,
  email: session.user.email ?? '',
});

export function createAuthController(options: AuthControllerOptions): AuthController {
  const { auth } = options;
  let state: AuthState = { status: 'loading' };
  const listeners = new Set<() => void>();
  /** The user whose data is loaded on this device right now, or is loading. */
  let active: string | undefined;
  /** The user whose cache has finished loading (spec 0203). */
  let loaded: string | undefined;
  /** Counts the loads, so only the latest one decides. */
  let loads = 0;
  /** Session changes are applied one after another, never interleaved. */
  let chain: Promise<void> = Promise.resolve();
  let unsubscribe: (() => void) | undefined;
  /** supabase-js's signOut of our last sign-out, while it still runs (spec 0093, AC-009). */
  let signingOut: Promise<void> | undefined;
  /** The user whose account is being deleted from here (spec 0222). */
  let deleting: string | undefined;
  /** Counts the clearings of this device, so only the latest one may remove the marker. */
  let clearings = 0;

  function set(next: AuthState): void {
    state = next;
    for (const listener of listeners) listener();
  }

  function enqueue(step: () => Promise<void>): Promise<void> {
    chain = chain.then(step, step);
    return chain;
  }

  /** Clears this device (`options.resetData`), counted. */
  function resetData(): Promise<void> {
    clearings += 1;
    return options.resetData();
  }

  /**
   * Spec 0212, REQ-009: a clearing that waits at most RESET_PATIENCE_MS; true when it ended in
   * time. Spec 0219, REQ-005 (C15-03): IndexedDB runs the requests in order, so one that answers
   * later still empties the device before anything this start writes. The marker goes then, unless
   * a newer clearing started meanwhile; before, the next start cleared again and took with it what
   * this one had written (an offline-queue entry not sent yet).
   */
  async function clearPatiently(): Promise<boolean> {
    const work = resetData();
    const run = clearings;
    try {
      await withinPatience(work);
      return true;
    } catch (error) {
      console.warn(`Clearing the local data failed: ${errorName(error)}`);
      const marked = options.clearMarker?.set().catch(() => undefined);
      void work.then(
        async () => {
          await marked;
          if (run === clearings) await options.clearMarker?.unset().catch(() => undefined);
        },
        () => undefined,
      );
      return false;
    }
  }

  async function enter(user: AuthUser): Promise<void> {
    if (active === user.id) {
      // Its cache still loads: that load opens the app (spec 0203, AC-006).
      if (loaded !== user.id) return;
      if (state.status !== 'signedIn' || state.user?.email !== user.email) {
        set({ status: 'signedIn', user });
      }
      return;
    }
    // Another user on this device: the previous cache goes before the new one is loaded. Until
    // the new one is ready the gate shows the splash, never the previous user's screens.
    if (active !== undefined) {
      set({ status: 'loading' });
      loaded = undefined;
      await resetData();
    }
    active = user.id;
    loaded = undefined;
    loads += 1;
    const load = loads;
    // Only while this load is the one of the user on this device (a sign-out meanwhile wins).
    const current = () => active === user.id && loads === load;
    // Spec 0203, REQ-003 (L12-04): a slow or failed load of the cache never signs out; the session
    // stays and the splash says so (before, an emergency brake after 10 s showed the login with
    // "Anmelden hat nicht geklappt", also under a busy device).
    const loading = options.startData(user.id).then(
      () => {
        if (!current()) return;
        loaded = user.id;
        set({ status: 'signedIn', user });
      },
      (error: unknown) => {
        if (!current()) return;
        console.warn(`Loading the local data failed: ${errorName(error)}`);
        set({ status: 'loading', stalled: 'failed' });
      },
    );
    // The queue waits so long at most: a sign-out or a rejected session must not wait for a load
    // that hangs (spec 0093, AC-009).
    let timer: ReturnType<typeof setTimeout> | undefined;
    const patience = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        if (current() && loaded !== user.id && state.stalled === undefined)
          set({ status: 'loading', stalled: 'slow' });
        resolve();
      }, options.loadPatienceMs ?? LOAD_PATIENCE_MS);
    });
    const giveUp = setTimeout(() => {
      if (current() && loaded !== user.id && state.stalled === 'slow')
        set({ status: 'loading', stalled: 'stuck' });
    }, LOAD_GIVE_UP_MS);
    void loading.then(() => clearTimeout(giveUp));
    await Promise.race([loading, patience]);
    clearTimeout(timer);
  }

  async function leave(error?: string): Promise<void> {
    if (active !== undefined) {
      active = undefined;
      loaded = undefined;
      set({ status: 'loading' });
      await resetData();
    } else if (state.status === 'signedOut' && !error) {
      // Our own signOut already showed the login (maybe with a message); its event changes nothing.
      return;
    }
    set(error ? { status: 'signedOut', error } : { status: 'signedOut' });
  }

  /**
   * Clears this device and removes the session. The session goes in any case: a cache that cannot
   * be cleared must not keep the user signed in (the clearing is retried on the next start).
   */
  async function signOutHere(message?: string, deleted = false): Promise<void> {
    // Spec 0212, REQ-009: only the way out of a load that hangs or failed stops waiting for the
    // clearing.
    const stalled = state.stalled === 'stuck' || state.stalled === 'failed';
    active = undefined;
    loaded = undefined;
    set({ status: 'loading' });
    let cleared = true;
    try {
      // AC-003: local data first, so nothing of it outlives the session. Spec 0212, REQ-009: out of a
      // stalled load at most RESET_PATIENCE_MS; a storage that never answers counts as not cleared.
      if (stalled) cleared = await clearPatiently();
      else await resetData();
    } catch (error) {
      cleared = false;
      console.warn(`Clearing the local data failed: ${errorName(error)}`);
      await options.clearMarker?.set().catch(() => undefined);
    } finally {
      // Spec 0093: supabase-js's signOut waits for a token refresh in flight (up to ~30 s on a
      // stalled connection). The stored session goes now, so a closed app cannot come back with
      // it; signOut finishes in the background, and session events meanwhile are dropped.
      await options.forgetSession?.().catch(() => undefined);
      const ending = auth.signOut({ scope: 'local' }).then(
        () => undefined,
        () => undefined,
      );
      signingOut = ending;
      void ending.then(() => {
        if (signingOut === ending) signingOut = undefined;
      });
    }
    if (deleted && cleared) {
      set({ status: 'signedOut', notice: ACCOUNT_DELETED_MESSAGE });
      return;
    }
    const incomplete = deleted ? DELETED_INCOMPLETE_MESSAGE : SIGN_OUT_INCOMPLETE_MESSAGE;
    const error = cleared ? message : incomplete;
    set(error ? { status: 'signedOut', error } : { status: 'signedOut' });
  }

  async function retryPendingClear(): Promise<void> {
    const marker = options.clearMarker;
    if (!marker || !(await marker.isSet().catch(() => false))) return;
    // Spec 0212, REQ-009: set after a storage that never answered, the retry must not hold the
    // start (and the way out behind it) for good; the marker stays until it answered (spec 0219,
    // REQ-005), and a cache of another user is cleared by its load anyway.
    if (await clearPatiently()) await marker.unset().catch(() => undefined);
  }

  function accountGone(userId: string): Promise<void> {
    return enqueue(async () => {
      if (active !== userId) return;
      // Another tab signed someone else in: that session is not ours to end (spec 0222, AC-023);
      // its event brings this tab along.
      const stored = await options.storedUser();
      if (stored && stored.id !== userId) return;
      await signOutHere(ACCOUNT_GONE_MESSAGE, deleting === userId);
    });
  }

  async function checkAccount(): Promise<void> {
    const userId = active;
    if (userId === undefined) return;
    let error: AuthErrorLike | null;
    try {
      ({ error } = await auth.getUser());
    } catch {
      return; // no answer, no verdict
    }
    if (error && isAccountGone(error)) await accountGone(userId);
  }

  /**
   * The verdict on a session opened from storage (spec 0093): a session (maybe another user's)
   * enters, a network failure keeps the stored one, anything else ended it for good. Applies only
   * while that user is still the one on this device (a sign-out meanwhile wins, AC-009).
   */
  async function confirmStored(userId: string): Promise<void> {
    let result: Awaited<ReturnType<AuthApi['getSession']>>;
    try {
      result = await auth.getSession();
    } catch {
      return; // no answer, no verdict
    }
    const { data, error } = result;
    if (!data.session && error && isRetryable(error)) return;
    await enqueue(async () => {
      if (active !== userId) return;
      if (data.session) return enter(toUser(data.session));
      await signOutHere(error && isAccountGone(error) ? ACCOUNT_GONE_MESSAGE : undefined);
    });
  }

  function onChange(session: SessionLike | null): void {
    // A refresh that ended during our sign-out must not sign back in (spec 0093, AC-009).
    if (session && signingOut) return;
    // Never await other supabase calls inside its callback (it holds a lock): queue instead.
    void enqueue(() => (session ? enter(toUser(session)) : leave()));
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async start() {
      if (unsubscribe) return;
      const { data } = auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION') return; // handled by getSession below
        onChange(session);
      });
      unsubscribe = () => data.subscription.unsubscribe();
      let opened: AuthUser | undefined;
      await enqueue(async () => {
        await retryPendingClear();
        // Spec 0093, REQ-001: a stored session opens its cache at once; getSession (which may
        // refresh the token over the network) is checked in the background. A code in the address
        // is exchanged first: the session it brings is the one to open.
        opened = options.authCodeInUrl ? undefined : await options.storedUser();
        if (opened) return enter(opened);
        // getSession waits until supabase-js has exchanged a code from the address (or failed).
        const { data: current, error } = await auth.getSession();
        options.cleanUrl?.();
        if (current.session) return enter(toUser(current.session));
        const stored = error && isRetryable(error) ? await options.storedUser() : undefined;
        if (stored) return enter(stored);
        const failedCallback = options.authCodeInUrl ? SIGN_IN_FAILED_MESSAGE : undefined;
        return leave(options.redirectError ?? failedCallback);
      });
      if (opened) {
        // Outside the queue: a refresh that hangs must not hold up a sign-out (AC-009).
        void confirmStored(opened.id).then(() => checkAccount());
        return;
      }
      // A stored session may belong to an account deleted meanwhile (e.g. after a db reset).
      void checkAccount();
    },

    stop() {
      unsubscribe?.();
      unsubscribe = undefined;
    },

    async signInWithGoogle() {
      // The previous signOut would remove the new flow's code verifier and session.
      await signingOut;
      const { error } = await auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: options.redirectUrl() },
      });
      if (error) set({ status: 'signedOut', error: authErrorMessage(error) });
    },

    async signInWithTestAccount(key) {
      if (!options.devLogin) {
        throw new Error('Test accounts need EXPO_PUBLIC_DEV_LOGIN=1 and a local Supabase.');
      }
      const account = TEST_ACCOUNTS.find((candidate) => candidate.key === key);
      if (!account) throw new Error(`Unknown test account ${key}`);
      await signingOut;
      const { data, error } = await auth.signInWithPassword({
        email: account.email,
        password: TEST_PASSWORD,
      });
      if (error || !data.session) {
        set({ status: 'signedOut', error: authErrorMessage(error) });
        return;
      }
      const session = data.session;
      await enqueue(() => enter(toUser(session)));
    },

    async signOut() {
      await enqueue(() => signOutHere());
    },

    async deleteAccount(work) {
      const userId = active;
      if (userId === undefined) throw new Error('Du bist nicht angemeldet.');
      deleting = userId;
      try {
        try {
          await work(
            userId,
            async () =>
              active === userId && (await options.storedUser())?.id === userId && active === userId,
          );
        } catch (error) {
          // A pull after a lost answer may have found the account gone (AC-016).
          await chain;
          if (active === userId || error instanceof SessionChangedError) throw error;
          return;
        }
        await accountGone(userId);
      } finally {
        deleting = undefined;
      }
    },

    checkAccount,

    accountMissing(userId) {
      void accountGone(userId);
    },
  };
}

// ---------- the app's sign-in (one per app) ----------

let controller: AuthController | undefined;
const LOADING: AuthState = { status: 'loading' };
const appListeners = new Set<() => void>();

function subscribeApp(listener: () => void): () => void {
  appListeners.add(listener);
  return () => {
    appListeners.delete(listener);
  };
}

/** Changes the address without a navigation; keeps the router's history state (expo-router). */
function replaceHref(href: string): void {
  const history = (
    globalThis as {
      history?: { state?: unknown; replaceState?: History['replaceState'] };
    }
  ).history;
  history?.replaceState?.(history.state ?? null, '', href);
}

function storageMarker(storage: SessionStorage | undefined, key: string): Marker | undefined {
  if (!storage) return undefined;
  return {
    isSet: async () => (await storage.getItem(key)) === '1',
    set: async () => {
      await storage.setItem(key, '1');
    },
    unset: async () => {
      await storage.removeItem(key);
    },
  };
}

function currentHref(): string | undefined {
  const location = (globalThis as { location?: { href?: string } }).location;
  return typeof location?.href === 'string' ? location.href : undefined;
}

/** What supabase-js keeps under AUTH_STORAGE_KEY; only a session it would use counts (spec 0093). */
const StoredSessionSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_at: z.number(),
  user: z.object({ id: z.string().min(1), email: z.string().optional() }),
});

/**
 * Reads the session stored by supabase-js without the network: the start opens this user's cache
 * at once (spec 0093, REQ-001) and the offline start keeps it (spec 0003, AC-004).
 */
async function readStoredUser(storage: SessionStorage | undefined): Promise<AuthUser | undefined> {
  try {
    const raw = await storage?.getItem(AUTH_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = StoredSessionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return undefined;
    const { user } = parsed.data;
    return { id: user.id, email: user.email ?? '' };
  } catch {
    return undefined;
  }
}

/** Spec 0093, REQ-002: a request to Supabase Auth that has not answered by then is aborted. */
const AUTH_REQUEST_LIMIT_MS = 10_000;

/**
 * The client's fetch: requests to Supabase Auth (`/auth/v1/`) end after AUTH_REQUEST_LIMIT_MS, so
 * a token refresh on a stalled connection fails as a network error instead of hanging; the
 * caller's own signal still aborts. Other requests keep their own limits (transport-supabase.ts).
 */
function fetchWithAuthLimit(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!new URL(url).pathname.startsWith('/auth/v1/')) return fetch(input, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_LIMIT_MS);
  const own = init?.signal;
  const forward = () => controller.abort();
  if (own?.aborted) controller.abort();
  else own?.addEventListener('abort', forward, { once: true });
  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
    own?.removeEventListener('abort', forward);
  });
}

/**
 * Starts the sign-in once: creates the Supabase client, reads an error from the redirect, and
 * loads the cache of the signed-in user (startBackend). Throws on a broken configuration.
 */
export function startAuth(
  config: AuthConfig,
  options: {
    sessionStorage?: SessionStorage;
    cacheStorage?: Storage;
    /** The app's own version (spec 0014): starts the version check, signed in or not. */
    appVersion?: string;
    /**
     * What the app keeps on the device besides the cache (kept drafts, the KI-Agent's recent
     * places): cleared with the local data on every sign-out, also a forced one (spec 0066, AC-013).
     */
    clearDevice?: () => void;
  } = {},
): AuthController {
  if (controller) return controller;
  const sessionStorage = options.sessionStorage ?? browserSessionStorage();
  const cacheStorage = options.cacheStorage ?? createIndexedDbStorage();

  // Read the error before the client starts, then drop it from the address bar.
  const href = currentHref();
  const redirectError = href ? readRedirectError(href) : undefined;
  if (href && redirectError) replaceHref(withoutRedirectError(href));
  const authCodeInUrl = href ? new URL(href).searchParams.has('code') : false;

  const supabase = createSupabaseClient(config, sessionStorage);
  if (options.appVersion !== undefined) {
    // Before the backend starts, so its offline queue waits for the first answer (AC-025).
    const origin = (globalThis as { location?: { origin?: string } }).location?.origin;
    startAppVersionCheck({
      own: options.appVersion,
      environment: browserEnvironment(),
      // Only the web app has a version file; native reads the minimum version alone.
      readLatest: origin
        ? () => fetchPublishedVersion((url, init) => fetch(url, init), origin + VERSION_FILE_PATH)
        : () => Promise.resolve(null),
      readMin: () => readMinAppVersion((fn) => supabase.rpc(fn)),
    });
  }
  controller = createAuthController({
    auth: supabase.auth,
    devLogin: config.devLogin,
    redirectError,
    redirectUrl: () => {
      const location = (globalThis as { location?: { origin?: string } }).location;
      return `${location?.origin ?? ''}/`;
    },
    startData: async (userId) => {
      await startBackend({
        supabase,
        storage: cacheStorage,
        userId,
        onAccountMissing: () => controller?.accountMissing(userId),
      });
    },
    resetData: async () => {
      options.clearDevice?.();
      await resetLocalData();
      // Also when no engine runs (e.g. it never started): nothing of the cache may remain.
      await cacheStorage.clear();
    },
    storedUser: () => readStoredUser(sessionStorage),
    forgetSession: async () => {
      await sessionStorage?.removeItem(AUTH_STORAGE_KEY);
      await sessionStorage?.removeItem(`${AUTH_STORAGE_KEY}-user`);
    },
    clearMarker: storageMarker(sessionStorage, CLEAR_PENDING_KEY),
    authCodeInUrl,
    cleanUrl: () => {
      const now = currentHref();
      if (!authCodeInUrl || !now) return;
      const next = withoutAuthCallback(now);
      if (next !== now) replaceHref(next);
    },
  });
  const app = controller;
  controller.subscribe(() => {
    for (const listener of appListeners) listener();
  });
  for (const listener of appListeners) listener();
  // Back online: the account may have been deleted while the device was offline.
  browserEnvironment().subscribe({ online: () => void app.checkAccount() });
  void controller.start();
  return controller;
}

function requireController(): AuthController {
  if (!controller) throw new Error('startAuth() has not been called');
  return controller;
}

export const signInWithGoogle = () => requireController().signInWithGoogle();
export const signInWithTestAccount = (key: TestAccountKey) =>
  requireController().signInWithTestAccount(key);
export const signOut = () => requireController().signOut();
/** "Konto löschen" (spec 0222): deletes what `confirmed` named, then signs out on this device. */
export const deleteAccount = (confirmed: AccountDeletionPlan) =>
  requireController().deleteAccount((userId, stillHer) =>
    deleteAccountOnServer(userId, confirmed, stillHer),
  );

/** Sign-in state for the auth gate; "loading" until startAuth has read the session. */
export function useAuth(): AuthState {
  return useSyncExternalStore(
    subscribeApp,
    () => controller?.getState() ?? LOADING,
    () => controller?.getState() ?? LOADING,
  );
}
