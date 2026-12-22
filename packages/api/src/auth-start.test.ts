import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthErrorLike, SessionLike } from './auth';
import { createMemoryStorage } from './storage';

// startAuth wires the controller to the real Supabase client, the backend and the browser (spec
// 0031, REQ-011, T-09). The controller itself is tested in auth.test.ts; here only the wiring.

type AuthEvent = (event: string, session: SessionLike | null) => void;

const fake = vi.hoisted(() => ({
  session: null as SessionLike | null,
  getUserError: null as AuthErrorLike | null,
  getUser: vi.fn(),
  signOut: vi.fn(),
  startBackend: vi.fn(),
  resetLocalData: vi.fn(),
  onChange: undefined as AuthEvent | undefined,
  /** The options startAuth gave createClient. */
  clientOptions: undefined as { global?: { fetch?: typeof fetch } } | undefined,
  stopBackend: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url: string, _key: string, options: { global?: { fetch?: typeof fetch } }) => {
    fake.clientOptions = options;
    return {
      auth: {
        getSession: async () => ({ data: { session: fake.session }, error: null }),
        getUser: fake.getUser,
        signOut: fake.signOut,
        onAuthStateChange: (callback: AuthEvent) => {
          fake.onChange = callback;
          return { data: { subscription: { unsubscribe: () => undefined } } };
        },
      },
      rpc: async () => ({ data: null, error: null }),
    };
  },
}));

vi.mock('./backend', async (importActual) => ({
  ...(await importActual<typeof import('./backend')>()),
  startBackend: fake.startBackend,
  stopBackend: fake.stopBackend,
  resetLocalData: fake.resetLocalData,
}));

const CONFIG = {
  supabaseUrl: 'http://127.0.0.1:54321',
  publishableKey: 'sb_publishable_local',
  devLogin: false,
};
const ENRICO: SessionLike = { user: { id: 'u-enrico', email: 'enrico@example.org' } };

/** The browser window's events, for `online`; new per test, so earlier controllers hear nothing. */
let windowEvents = new EventTarget();
const target = globalThis as {
  addEventListener?: EventTarget['addEventListener'];
  removeEventListener?: EventTarget['removeEventListener'];
};

/** A fresh module: startAuth starts once per app. */
async function freshAuth() {
  vi.resetModules();
  return import('./auth');
}

async function settle(until: () => boolean): Promise<void> {
  await vi.waitFor(() => {
    if (!until()) throw new Error('not yet');
  });
}

beforeEach(() => {
  fake.session = ENRICO;
  fake.getUserError = null;
  fake.getUser.mockReset().mockImplementation(async () => ({ error: fake.getUserError }));
  fake.signOut.mockReset().mockResolvedValue({ error: null });
  fake.startBackend.mockReset().mockResolvedValue(undefined);
  fake.resetLocalData.mockReset().mockResolvedValue(undefined);
  fake.stopBackend.mockReset().mockResolvedValue(undefined);
  windowEvents = new EventTarget();
  target.addEventListener = windowEvents.addEventListener.bind(windowEvents);
  target.removeEventListener = windowEvents.removeEventListener.bind(windowEvents);
});

afterEach(() => {
  vi.useRealTimers();
  delete target.addEventListener;
  delete target.removeEventListener;
});

describe('startAuth', () => {
  it('loads the cache of the signed-in user into the given storage', async () => {
    const auth = await freshAuth();
    const cacheStorage = createMemoryStorage();
    const controller = auth.startAuth(CONFIG, { cacheStorage });
    await settle(() => controller.getState().status === 'signedIn');
    expect(fake.startBackend).toHaveBeenCalledWith(
      expect.objectContaining({ storage: cacheStorage, userId: 'u-enrico' }),
    );
    expect(auth.startAuth(CONFIG)).toBe(controller);
  });

  it('AC-030: signing out clears the local data and the cache storage', async () => {
    const auth = await freshAuth();
    const cacheStorage = createMemoryStorage();
    const clear = vi.spyOn(cacheStorage, 'clear');
    const controller = auth.startAuth(CONFIG, { cacheStorage });
    await settle(() => controller.getState().status === 'signedIn');
    await auth.signOut();
    expect(fake.resetLocalData).toHaveBeenCalled();
    expect(clear).toHaveBeenCalled();
    expect(fake.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(controller.getState()).toEqual({ status: 'signedOut' });
  });

  it('AC-030: an "online" event checks whether the account still exists', async () => {
    const auth = await freshAuth();
    const controller = auth.startAuth(CONFIG, { cacheStorage: createMemoryStorage() });
    await settle(() => controller.getState().status === 'signedIn');
    await settle(() => fake.getUser.mock.calls.length === 1);
    fake.getUserError = {
      code: 'user_not_found',
      message: 'User from sub claim in JWT does not exist',
    };
    windowEvents.dispatchEvent(new Event('online'));
    await settle(() => controller.getState().status === 'signedOut');
    expect(fake.getUser).toHaveBeenCalledTimes(2);
    expect(controller.getState()).toEqual({
      status: 'signedOut',
      error: auth.ACCOUNT_GONE_MESSAGE,
    });
  });

  it('spec 0066, AC-013: the device stores of the app go with every sign-out, also a forced one', async () => {
    const auth = await freshAuth();
    const clearDevice = vi.fn();
    const controller = auth.startAuth(CONFIG, { cacheStorage: createMemoryStorage(), clearDevice });
    await settle(() => controller.getState().status === 'signedIn');
    await settle(() => fake.getUser.mock.calls.length === 1);
    fake.getUserError = { code: 'user_not_found', message: 'gone' };
    windowEvents.dispatchEvent(new Event('online'));
    await settle(() => controller.getState().status === 'signedOut');
    expect(clearDevice).toHaveBeenCalledTimes(1);
  });

  it('signed out at start: no backend, the login shows', async () => {
    fake.session = null;
    const auth = await freshAuth();
    const controller = auth.startAuth(CONFIG, { cacheStorage: createMemoryStorage() });
    await settle(() => controller.getState().status === 'signedOut');
    expect(fake.startBackend).not.toHaveBeenCalled();
  });

  it('the sign-in calls fail before startAuth', async () => {
    const auth = await freshAuth();
    expect(() => auth.signOut()).toThrow('startAuth() has not been called');
  });
});

// ---------- spec 0093: time limits ----------

/** A session as supabase-js stores it (only what readStoredUser and the fast start read). */
function storedSession(id: string): string {
  return JSON.stringify({
    access_token: 'a',
    refresh_token: 'r',
    expires_at: 1,
    user: { id, email: `${id}@example.org` },
  });
}

function memorySessionStorage(entries: Record<string, string> = {}) {
  const values = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe('spec 0093: startAuth limits', () => {
  it('AC-010: a request to Supabase Auth is aborted after 10 s, other paths keep no limit', async () => {
    vi.useFakeTimers();
    const auth = await freshAuth();
    const signals: (AbortSignal | undefined)[] = [];
    const hanging = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal ?? undefined);
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    });
    vi.stubGlobal('fetch', hanging);
    try {
      auth.startAuth(CONFIG, { cacheStorage: createMemoryStorage() });
      const clientFetch = fake.clientOptions?.global?.fetch;
      expect(clientFetch).toBeTypeOf('function');
      if (!clientFetch) return;
      const token = clientFetch(`${CONFIG.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
      });
      const tokenResult = token.then(
        () => 'answered',
        (error: unknown) => (error instanceof Error ? error.name : 'failed'),
      );
      void clientFetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/sync_pull`, { method: 'POST' });
      await vi.advanceTimersByTimeAsync(9_999);
      expect(signals[0]?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await tokenResult).toBe('AbortError');
      // The REST call keeps the caller's signal only (the transport sets its own limit).
      expect(signals[1]).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("AC-010: a caller's own signal still aborts an auth request", async () => {
    const auth = await freshAuth();
    const seen: (AbortSignal | undefined)[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(init?.signal ?? undefined);
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        });
      }),
    );
    try {
      auth.startAuth(CONFIG, { cacheStorage: createMemoryStorage() });
      const own = new AbortController();
      const request = fake.clientOptions?.global?.fetch?.(`${CONFIG.supabaseUrl}/auth/v1/user`, {
        signal: own.signal,
      });
      own.abort();
      await expect(request).rejects.toThrow('aborted');
      expect(seen[0]?.aborted).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('spec 0203, AC-004 (replaces spec 0093, AC-011): loading the cache that hangs says so after 10 s, keeps loading and the session; it opens once done', async () => {
    vi.useFakeTimers();
    let finish: () => void = () => undefined;
    fake.startBackend.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const sessionStorage = memorySessionStorage({ 'housekeeping.auth': storedSession('u-enrico') });
    const auth = await freshAuth();
    const controller = auth.startAuth(CONFIG, {
      cacheStorage: createMemoryStorage(),
      sessionStorage,
    });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(controller.getState()).toEqual({ status: 'loading' });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(controller.getState()).toEqual({ status: 'loading', stalled: 'slow' });
    expect(fake.stopBackend).not.toHaveBeenCalled();
    expect(await sessionStorage.getItem('housekeeping.auth')).not.toBeNull();
    finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(controller.getState().status).toBe('signedIn');
  });

  it('AC-002: the stored session is read from the session storage without waiting for getSession', async () => {
    const auth = await freshAuth();
    const controller = auth.startAuth(CONFIG, {
      cacheStorage: createMemoryStorage(),
      sessionStorage: memorySessionStorage({ 'housekeeping.auth': storedSession('u-nadja') }),
    });
    await settle(() => controller.getState().status === 'signedIn');
    expect(fake.startBackend).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-nadja' }));
  });

  it('AC-009: signing out removes the stored session at once, before supabase-js has finished', async () => {
    fake.signOut.mockReset().mockImplementation(() => new Promise(() => undefined));
    const sessionStorage = memorySessionStorage({ 'housekeeping.auth': storedSession('u-enrico') });
    const auth = await freshAuth();
    const controller = auth.startAuth(CONFIG, {
      cacheStorage: createMemoryStorage(),
      sessionStorage,
    });
    await settle(() => controller.getState().status === 'signedIn');
    await auth.signOut();
    expect(controller.getState()).toEqual({ status: 'signedOut' });
    expect(sessionStorage.getItem('housekeeping.auth')).toBeNull();
  });

  it('a stored session without tokens does not open the cache by itself', async () => {
    fake.session = null;
    const auth = await freshAuth();
    const controller = auth.startAuth(CONFIG, {
      cacheStorage: createMemoryStorage(),
      sessionStorage: memorySessionStorage({
        'housekeeping.auth': JSON.stringify({ user: { id: 'u-enrico' } }),
      }),
    });
    await settle(() => controller.getState().status === 'signedOut');
    expect(fake.startBackend).not.toHaveBeenCalled();
  });
});
