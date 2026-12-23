import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ACCOUNT_DELETED_MESSAGE,
  ACCOUNT_GONE_MESSAGE,
  authErrorMessage,
  createAuthController,
  NOT_INVITED_MESSAGE,
  readAuthConfig,
  readRedirectError,
  SIGN_IN_FAILED_MESSAGE,
  SIGN_OUT_INCOMPLETE_MESSAGE,
  withoutAuthCallback,
  withoutRedirectError,
  type AuthControllerOptions,
  type AuthApi,
  type AuthErrorLike,
  type AuthUser,
  type SessionLike,
} from './auth';
import { SessionChangedError } from './account-deletion';
import {
  resetLocalData,
  startBackend,
  stopBackend,
  unsentStoreChangeCount,
  type Environment,
} from './backend';
import { TEST_ACCOUNTS, TEST_PASSWORD } from './dev-accounts';
import { householdToRows, membersToRows } from './db/mapping';
import { createInitialState, DEMO_HOUSEHOLD_ID, ENRICO } from './seed/demo';
import { createMemoryStorage, type Storage } from './storage';
import { getState, peekState, queueStoreAction } from './store';
import { createFakeServer, type FakeServer } from './transport-fake';

const LOCAL_ENV = {
  EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local',
};

describe('readAuthConfig', () => {
  it('reads the public Supabase values; the developer switch is off unless it is "1"', () => {
    expect(readAuthConfig(LOCAL_ENV)).toEqual({
      supabaseUrl: 'http://127.0.0.1:54321',
      publishableKey: 'sb_publishable_local',
      devLogin: false,
    });
    expect(readAuthConfig({ ...LOCAL_ENV, EXPO_PUBLIC_DEV_LOGIN: 'true' }).devLogin).toBe(false);
  });

  it('fails loudly when a required value is missing', () => {
    expect(() => readAuthConfig({ ...LOCAL_ENV, EXPO_PUBLIC_SUPABASE_URL: '' })).toThrow(
      /EXPO_PUBLIC_SUPABASE_URL/,
    );
    expect(() =>
      readAuthConfig({ EXPO_PUBLIC_SUPABASE_URL: LOCAL_ENV.EXPO_PUBLIC_SUPABASE_URL }),
    ).toThrow(/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
    expect(() => readAuthConfig({ ...LOCAL_ENV, EXPO_PUBLIC_SUPABASE_URL: 'not a url' })).toThrow(
      /EXPO_PUBLIC_SUPABASE_URL/,
    );
  });

  it('AC-007: refuses to start with the developer switch against a non-local Supabase', () => {
    expect(() =>
      readAuthConfig({
        EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefgh.supabase.co',
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_prod',
        EXPO_PUBLIC_DEV_LOGIN: '1',
      }),
    ).toThrow(/EXPO_PUBLIC_DEV_LOGIN/);
    // A host that merely starts with "localhost" is not local.
    expect(() =>
      readAuthConfig({
        ...LOCAL_ENV,
        EXPO_PUBLIC_SUPABASE_URL: 'https://localhost.example.com',
        EXPO_PUBLIC_DEV_LOGIN: '1',
      }),
    ).toThrow(/EXPO_PUBLIC_DEV_LOGIN/);
  });

  it('AC-006: allows the developer switch against localhost and 127.0.0.1', () => {
    expect(readAuthConfig({ ...LOCAL_ENV, EXPO_PUBLIC_DEV_LOGIN: '1' }).devLogin).toBe(true);
    expect(
      readAuthConfig({
        ...LOCAL_ENV,
        EXPO_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
        EXPO_PUBLIC_DEV_LOGIN: '1',
      }).devLogin,
    ).toBe(true);
  });
});

describe('auth error messages', () => {
  it('AC-002: the hook rejection in the redirect query becomes the German hint', () => {
    expect(
      readRedirectError(
        'http://127.0.0.1:8081/?error=server_error&error_code=unexpected_failure&error_description=not_invited',
      ),
    ).toBe(NOT_INVITED_MESSAGE);
  });

  it('AC-002: the hook rejection in the redirect hash becomes the German hint', () => {
    expect(
      readRedirectError('http://127.0.0.1:8081/#error=access_denied&error_description=not_invited'),
    ).toBe(NOT_INVITED_MESSAGE);
  });

  it('AC-002: the hook rejection as API error (msg) becomes the German hint', () => {
    expect(authErrorMessage({ message: 'not_invited', status: 403 })).toBe(NOT_INVITED_MESSAGE);
    expect(authErrorMessage({ message: 'Hook failed', code: 'not_invited' })).toBe(
      NOT_INVITED_MESSAGE,
    );
  });

  it('any other failure becomes the generic German message', () => {
    expect(readRedirectError('http://127.0.0.1:8081/?error=access_denied')).toBe(
      SIGN_IN_FAILED_MESSAGE,
    );
    expect(authErrorMessage({ message: 'Invalid login credentials', status: 400 })).toBe(
      SIGN_IN_FAILED_MESSAGE,
    );
    expect(authErrorMessage(new Error('boom'))).toBe(SIGN_IN_FAILED_MESSAGE);
  });

  it('a normal start URL carries no error', () => {
    expect(readRedirectError('http://127.0.0.1:8081/liste')).toBeUndefined();
    expect(readRedirectError('http://127.0.0.1:8081/?code=abc')).toBeUndefined();
  });

  it('removes only the error parameters from the URL, keeping path, code and other values', () => {
    expect(
      withoutRedirectError(
        'http://127.0.0.1:8081/liste?x=1&error=server_error&error_code=c&error_description=not_invited',
      ),
    ).toBe('http://127.0.0.1:8081/liste?x=1');
    expect(withoutRedirectError('http://127.0.0.1:8081/#error=a&error_description=b')).toBe(
      'http://127.0.0.1:8081/',
    );
    expect(withoutRedirectError('http://127.0.0.1:8081/?code=abc')).toBe(
      'http://127.0.0.1:8081/?code=abc',
    );
  });

  it('after the code exchange removes code, flow id and error parameters, keeping the rest', () => {
    expect(withoutAuthCallback('http://127.0.0.1:8081/?code=abc&sb_flow_id=f1')).toBe(
      'http://127.0.0.1:8081/',
    );
    expect(withoutAuthCallback('http://127.0.0.1:8081/liste?x=1&code=abc#tab=2')).toBe(
      'http://127.0.0.1:8081/liste?x=1#tab=2',
    );
    expect(
      withoutAuthCallback('http://127.0.0.1:8081/?code=abc&error=server_error&error_description=x'),
    ).toBe('http://127.0.0.1:8081/');
    expect(withoutAuthCallback('http://127.0.0.1:8081/#error=a&error_description=b')).toBe(
      'http://127.0.0.1:8081/',
    );
    expect(withoutAuthCallback('http://127.0.0.1:8081/rezepte?q=dal')).toBe(
      'http://127.0.0.1:8081/rezepte?q=dal',
    );
  });
});

// ---------- controller with a fake Supabase Auth ----------

type Listener = (event: string, session: SessionLike | null) => void;

interface FakeAuth extends AuthApi {
  emit(event: string, session: SessionLike | null): void;
  calls: string[];
  session: SessionLike | null;
  sessionError: AuthErrorLike | null;
  passwordError: AuthErrorLike | null;
  /** What GET /auth/v1/user answers; null = the user exists. */
  userError: AuthErrorLike | null;
  oauthOptions?: { provider: string; options: { redirectTo: string } };
}

function session(id: string, email = `${id}@example.com`): SessionLike {
  return { user: { id, email } };
}

function fakeAuth(): FakeAuth {
  const listeners = new Set<Listener>();
  const fake: FakeAuth = {
    calls: [],
    session: null,
    sessionError: null,
    passwordError: null,
    userError: null,
    emit(event, value) {
      fake.session = value;
      for (const listener of listeners) listener(event, value);
    },
    async getSession() {
      fake.calls.push('getSession');
      return {
        data: { session: fake.sessionError ? null : fake.session },
        error: fake.sessionError,
      };
    },
    async getUser() {
      fake.calls.push('getUser');
      if (fake.userError) return { data: { user: null }, error: fake.userError };
      return { data: { user: fake.session ? { id: fake.session.user.id } : null }, error: null };
    },
    onAuthStateChange(callback) {
      listeners.add(callback);
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
    },
    async signInWithOAuth(credentials) {
      fake.calls.push('signInWithOAuth');
      fake.oauthOptions = credentials;
      return { error: null };
    },
    async signInWithPassword(credentials) {
      fake.calls.push(`signInWithPassword:${credentials.email}:${credentials.password}`);
      if (fake.passwordError) return { data: { session: null }, error: fake.passwordError };
      const account = TEST_ACCOUNTS.find((candidate) => candidate.email === credentials.email);
      const value = session(account?.key ?? 'unknown', credentials.email);
      fake.emit('SIGNED_IN', value);
      return { data: { session: value }, error: null };
    },
    async signOut(options) {
      fake.calls.push(`signOut:${options.scope}`);
      fake.emit('SIGNED_OUT', null);
      return { error: null };
    },
  };
  return fake;
}

/** Lets queued promise chains run. */
async function flush(): Promise<void> {
  for (let round = 0; round < 20; round += 1) await Promise.resolve();
}

describe('createAuthController', () => {
  let auth: FakeAuth;
  let started: string[];
  let resets: number;

  function controller(
    options: { devLogin?: boolean; redirectError?: string } & Partial<AuthControllerOptions> = {},
  ) {
    return createAuthController({
      auth,
      devLogin: options.devLogin ?? false,
      redirectUrl: () => 'http://127.0.0.1:8081/',
      startData: async (userId) => {
        started.push(userId);
      },
      resetData: async () => {
        resets += 1;
        auth.calls.push('resetData');
      },
      storedUser: async () => undefined,
      ...options,
    });
  }

  /** A marker in memory, like the one startAuth keeps in localStorage. */
  function memoryMarker() {
    let value = false;
    return {
      isSet: async () => value,
      set: async () => {
        value = true;
      },
      unset: async () => {
        value = false;
      },
    };
  }

  beforeEach(() => {
    auth = fakeAuth();
    started = [];
    resets = 0;
  });

  it('starts in "loading"', () => {
    expect(controller().getState().status).toBe('loading');
  });

  it('signed out: no session → login screen, no data is loaded', async () => {
    const control = controller();
    await control.start();
    expect(control.getState()).toEqual({ status: 'signedOut' });
    expect(started).toEqual([]);
  });

  it('AC-001: a stored session → signed in, the data of this user is loaded once', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    auth.emit('INITIAL_SESSION', session('enrico'));
    auth.emit('TOKEN_REFRESHED', session('enrico'));
    await flush();
    expect(control.getState()).toEqual({
      status: 'signedIn',
      user: { id: 'enrico', email: 'enrico@example.com' },
    });
    expect(started).toEqual(['enrico']);
  });

  it('AC-004: offline with an expired token the stored session still opens the app', async () => {
    auth.sessionError = { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 };
    const control = createAuthController({
      auth,
      devLogin: false,
      redirectUrl: () => 'http://127.0.0.1:8081/',
      startData: async (userId) => {
        started.push(userId);
      },
      resetData: async () => undefined,
      storedUser: async () => ({ id: 'enrico', email: 'enrico@example.com' }),
    });
    await control.start();
    expect(control.getState().status).toBe('signedIn');
    expect(started).toEqual(['enrico']);
  });

  it('a session the server rejected (not a network failure) → signed out, the data cleared', async () => {
    // Spec 0093, decision 4: the stored session opens the cache first; the rejection clears it.
    auth.sessionError = { name: 'AuthApiError', message: 'Invalid Refresh Token', status: 400 };
    const control = controller({
      storedUser: async () => ({ id: 'enrico', email: 'enrico@example.com' }),
    });
    await control.start();
    await vi.waitFor(() => expect(control.getState().status).toBe('signedOut'));
    expect(started).toEqual(['enrico']);
    expect(resets).toBe(1);
  });

  it('AC-002: not invited → login screen with the German hint, no data loaded', async () => {
    const control = controller({ redirectError: NOT_INVITED_MESSAGE });
    await control.start();
    expect(control.getState()).toEqual({ status: 'signedOut', error: NOT_INVITED_MESSAGE });
    expect(started).toEqual([]);
  });

  it('signs in with Google and comes back to this address', async () => {
    const control = controller();
    await control.start();
    await control.signInWithGoogle();
    expect(auth.oauthOptions).toEqual({
      provider: 'google',
      options: { redirectTo: 'http://127.0.0.1:8081/' },
    });
  });

  it('AC-007: without the developer switch a test account cannot sign in', async () => {
    const control = controller({ devLogin: false });
    await control.start();
    await expect(control.signInWithTestAccount('enrico')).rejects.toThrow(/EXPO_PUBLIC_DEV_LOGIN/);
    expect(auth.calls.some((call) => call.startsWith('signInWithPassword'))).toBe(false);
  });

  it('AC-006: with the developer switch the test account signs in with its password', async () => {
    const control = controller({ devLogin: true });
    await control.start();
    await control.signInWithTestAccount('enrico');
    await flush();
    expect(auth.calls).toContain(`signInWithPassword:enrico.test@example.com:${TEST_PASSWORD}`);
    expect(control.getState().status).toBe('signedIn');
    expect(started).toEqual(['enrico']);
  });

  it('a failed sign-in shows the German message and stays on the login screen', async () => {
    auth.passwordError = { name: 'AuthApiError', message: 'not_invited', status: 403 };
    const control = controller({ devLogin: true });
    await control.start();
    await control.signInWithTestAccount('nadja');
    expect(control.getState()).toEqual({ status: 'signedOut', error: NOT_INVITED_MESSAGE });
    expect(started).toEqual([]);
  });

  it('AC-003: sign-out clears the local data first, then the session', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    await control.signOut();
    await flush();
    expect(auth.calls.filter((call) => call !== 'getSession' && call !== 'getUser')).toEqual([
      'resetData',
      'signOut:local',
    ]);
    expect(control.getState()).toEqual({ status: 'signedOut' });
  });

  it('AC-003: the session is removed even when clearing the local data fails, and says so', async () => {
    auth.session = session('enrico');
    const marker = memoryMarker();
    const control = controller({
      clearMarker: marker,
      resetData: async () => {
        auth.calls.push('resetData');
        throw new Error('IndexedDB is broken');
      },
    });
    await control.start();
    await control.signOut();
    await flush();
    expect(auth.calls).toContain('signOut:local');
    expect(control.getState()).toEqual({ status: 'signedOut', error: SIGN_OUT_INCOMPLETE_MESSAGE });
    expect(await marker.isSet()).toBe(true);
  });

  it('AC-003: clearing that failed at sign-out is retried on the next start', async () => {
    const marker = memoryMarker();
    await marker.set();
    const control = controller({ clearMarker: marker });
    await control.start();
    expect(auth.calls.slice(0, 2)).toEqual(['resetData', 'getSession']);
    expect(await marker.isSet()).toBe(false);
    expect(control.getState()).toEqual({ status: 'signedOut' });
  });

  it('spec 0212, AC-009: a retried clearing that never answers holds the start 5 s at most and stays marked', async () => {
    vi.useFakeTimers();
    try {
      const marker = memoryMarker();
      await marker.set();
      const control = controller({
        clearMarker: marker,
        resetData: () => new Promise<void>(() => undefined),
      });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(5_000);
      await starting;
      expect(control.getState()).toEqual({ status: 'signedOut' });
      expect(await marker.isSet()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a deleted account: the stored session is dropped, the data cleared, the login says why', async () => {
    auth.session = session('enrico');
    auth.userError = {
      name: 'AuthApiError',
      message: 'User from sub claim in JWT does not exist',
      code: 'user_not_found',
      status: 403,
    };
    const control = controller();
    await control.start();
    await vi.waitFor(() =>
      expect(control.getState()).toEqual({ status: 'signedOut', error: ACCOUNT_GONE_MESSAGE }),
    );
    expect(started).toEqual(['enrico']);
    expect(resets).toBe(1);
    expect(auth.calls).toContain('signOut:local');
  });

  it('the account check failing for lack of network keeps the user signed in', async () => {
    auth.session = session('enrico');
    auth.userError = { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 };
    const control = controller();
    await control.start();
    await control.checkAccount();
    await flush();
    expect(control.getState().status).toBe('signedIn');
    expect(resets).toBe(0);
  });

  it('the account check runs again on demand (back online) and signs out a deleted account', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    await flush();
    expect(control.getState().status).toBe('signedIn');
    auth.userError = { name: 'AuthApiError', message: 'gone', code: 'user_not_found', status: 403 };
    await control.checkAccount();
    await flush();
    expect(control.getState()).toEqual({ status: 'signedOut', error: ACCOUNT_GONE_MESSAGE });
  });

  it('a pull without the own profile signs out the account that no longer exists', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    await flush();
    control.accountMissing('someone-else');
    await flush();
    expect(control.getState().status).toBe('signedIn');
    control.accountMissing('enrico');
    await vi.waitFor(() =>
      expect(control.getState()).toEqual({ status: 'signedOut', error: ACCOUNT_GONE_MESSAGE }),
    );
    expect(resets).toBe(1);
  });

  it('spec 0222, AC-020: a deleted account clears this device and the login says it is deleted', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    await flush();
    const steps: string[] = [];
    await control.deleteAccount(async (userId) => {
      steps.push(userId);
      expect(resets).toBe(0);
    });
    expect(steps).toEqual(['enrico']);
    expect(control.getState()).toEqual({ status: 'signedOut', notice: ACCOUNT_DELETED_MESSAGE });
    expect(resets).toBe(1);
    expect(auth.calls).toContain('signOut:local');
  });

  it('spec 0222, AC-014: a deletion that fails keeps the session and the data and says why', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    await flush();
    await expect(
      control.deleteAccount(() => Promise.reject(new Error('Dein Konto ist noch da.'))),
    ).rejects.toThrow('Dein Konto ist noch da.');
    expect(control.getState().status).toBe('signedIn');
    expect(resets).toBe(0);
    // Deleted somewhere else later: the usual message, not the one of a deletion from here.
    control.accountMissing('enrico');
    await vi.waitFor(() =>
      expect(control.getState()).toEqual({ status: 'signedOut', error: ACCOUNT_GONE_MESSAGE }),
    );
  });

  it('spec 0222, AC-016: the answer got lost, but the account is gone: the same result', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    await flush();
    await control.deleteAccount(async () => {
      control.accountMissing('enrico'); // the pull after the lost answer finds no profile
      throw new Error('Dein Konto ist noch da.');
    });
    expect(control.getState()).toEqual({ status: 'signedOut', notice: ACCOUNT_DELETED_MESSAGE });
    expect(resets).toBe(1);
  });

  it('spec 0222, AC-023: before each step the stored session decides whether it is still her', async () => {
    auth.session = session('nadja');
    let stored: AuthUser | undefined = { id: 'nadja', email: 'nadja@example.com' };
    const control = controller({ storedUser: async () => stored });
    await control.start();
    await flush();
    const answers: boolean[] = [];
    const done = control.deleteAccount(async (_userId, stillHer) => {
      answers.push(await stillHer());
      // Tab B: signed out, then Enrico signs in; this tab hears of it later.
      stored = undefined;
      answers.push(await stillHer());
      stored = { id: 'enrico', email: 'enrico@example.com' };
      answers.push(await stillHer());
      auth.emit('SIGNED_OUT', null);
      auth.emit('SIGNED_IN', session('enrico'));
      await flush();
      throw new SessionChangedError();
    });
    await expect(done).rejects.toBeInstanceOf(SessionChangedError);
    expect(answers).toEqual([true, false, false]);
    expect(control.getState()).toEqual({
      status: 'signedIn',
      user: { id: 'enrico', email: 'enrico@example.com' },
    });
    // Only the change of user cleared this device, not the deletion.
    expect(resets).toBe(1);
    expect(auth.calls).not.toContain('signOut:local');
  });

  it('spec 0222, AC-023: deleted, but someone else is already signed in in another tab: her session stays', async () => {
    auth.session = session('nadja');
    let stored: AuthUser | undefined = { id: 'nadja', email: 'nadja@example.com' };
    let forgotten = 0;
    const control = controller({
      storedUser: async () => stored,
      forgetSession: async () => {
        forgotten += 1;
      },
    });
    await control.start();
    await flush();
    await control.deleteAccount(async () => {
      stored = { id: 'enrico', email: 'enrico@example.com' };
    });
    expect(forgotten).toBe(0);
    expect(auth.calls).not.toContain('signOut:local');
    auth.emit('SIGNED_IN', session('enrico'));
    await flush();
    expect(control.getState().user?.id).toBe('enrico');
  });

  it('spec 0222, AC-020: when the device cannot be cleared the login says both', async () => {
    auth.session = session('enrico');
    const control = controller({ resetData: () => Promise.reject(new Error('blocked')) });
    await control.start();
    await flush();
    await control.deleteAccount(async () => undefined);
    expect(control.getState()).toEqual({
      status: 'signedOut',
      error:
        'Dein Konto ist gelöscht. Die Daten auf diesem Gerät ließen sich nicht ganz löschen – das passiert beim nächsten Start.',
    });
  });

  it('a "code" in the address that gave no session shows the generic error; the URL is cleaned', async () => {
    const cleaned: string[] = [];
    const control = controller({
      authCodeInUrl: true,
      cleanUrl: () => {
        cleaned.push(auth.calls.join(','));
      },
    });
    await control.start();
    expect(control.getState()).toEqual({ status: 'signedOut', error: SIGN_IN_FAILED_MESSAGE });
    // Only after supabase-js had its chance to exchange the code (getSession waits for it).
    expect(cleaned).toEqual(['getSession']);
  });

  it('a "code" in the address after a successful exchange: signed in, the URL is cleaned', async () => {
    auth.session = session('enrico');
    let cleaned = 0;
    const control = controller({
      authCodeInUrl: true,
      cleanUrl: () => {
        cleaned += 1;
      },
    });
    await control.start();
    expect(control.getState().status).toBe('signedIn');
    expect(cleaned).toBe(1);
  });

  it('another user signing in on this device: the previous data is cleared before loading', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    auth.emit('SIGNED_IN', session('nadja'));
    await flush();
    expect(resets).toBe(1);
    expect(started).toEqual(['enrico', 'nadja']);
    expect(control.getState().user?.id).toBe('nadja');
  });

  it('a session ending elsewhere (signed out in another tab) clears the local data', async () => {
    auth.session = session('enrico');
    const control = controller();
    await control.start();
    auth.emit('SIGNED_OUT', null);
    await flush();
    expect(resets).toBe(1);
    expect(control.getState().status).toBe('signedOut');
  });
});

// ---------- spec 0093: start from the stored session ----------

describe('spec 0093: the stored session opens the cache at once', () => {
  let auth: FakeAuth;
  let started: string[];
  let resets: number;
  /** The answer of getSession, given by the test when it wants. */
  let answer: (result: { session: SessionLike | null; error: AuthErrorLike | null }) => void;
  let fail: (error: unknown) => void;

  const ENRICO_USER = { id: 'enrico', email: 'enrico@example.com' };

  function pendingSession(): void {
    auth.getSession = () => {
      auth.calls.push('getSession');
      return new Promise((resolve, reject) => {
        answer = ({ session: value, error }) => resolve({ data: { session: value }, error });
        fail = reject;
      });
    };
  }

  function controller(options: Partial<AuthControllerOptions> = {}) {
    return createAuthController({
      auth,
      devLogin: false,
      redirectUrl: () => 'http://127.0.0.1:8081/',
      startData: async (userId) => {
        started.push(userId);
      },
      resetData: async () => {
        resets += 1;
        auth.calls.push('resetData');
      },
      storedUser: async () => ENRICO_USER,
      ...options,
    });
  }

  beforeEach(() => {
    auth = fakeAuth();
    started = [];
    resets = 0;
    pendingSession();
  });

  it('AC-002: signed in with the cache loaded before the refresh answers', async () => {
    const control = controller();
    await control.start();
    expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
    expect(started).toEqual(['enrico']);
    expect(auth.calls).toContain('getSession');
    answer({ session: session('enrico'), error: null });
    await flush();
    expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
    expect(started).toEqual(['enrico']);
    expect(resets).toBe(0);
  });

  it('AC-003: a rejected refresh token clears the device and shows the login', async () => {
    const control = controller();
    await control.start();
    answer({
      session: null,
      error: {
        name: 'AuthApiError',
        message: 'Invalid Refresh Token',
        code: 'refresh_token_not_found',
        status: 400,
      },
    });
    await vi.waitFor(() => expect(control.getState()).toEqual({ status: 'signedOut' }));
    expect(resets).toBe(1);
    expect(auth.calls).toContain('signOut:local');
  });

  it('AC-003: no session after the refresh (removed by supabase-js) clears the device', async () => {
    const control = controller();
    await control.start();
    answer({ session: null, error: null });
    await vi.waitFor(() => expect(control.getState()).toEqual({ status: 'signedOut' }));
    expect(resets).toBe(1);
  });

  it('AC-004: a deleted account: the login says so and the cache is cleared', async () => {
    const control = controller();
    await control.start();
    answer({
      session: null,
      error: {
        name: 'AuthApiError',
        message: 'User not found',
        code: 'user_not_found',
        status: 403,
      },
    });
    await vi.waitFor(() =>
      expect(control.getState()).toEqual({ status: 'signedOut', error: ACCOUNT_GONE_MESSAGE }),
    );
    expect(resets).toBe(1);
  });

  it('AC-005: a network failure or timeout keeps the user signed in with the cache', async () => {
    const control = controller();
    await control.start();
    answer({
      session: null,
      error: { name: 'AuthRetryableFetchError', message: 'signal is aborted', status: 0 },
    });
    await flush();
    expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
    expect(resets).toBe(0);
  });

  it('AC-005: getSession throwing keeps the user signed in', async () => {
    const control = controller();
    await control.start();
    fail(new TypeError('Failed to fetch'));
    await flush();
    expect(control.getState().status).toBe('signedIn');
    expect(resets).toBe(0);
  });

  it('AC-007: the refresh brings another user: the previous data goes before the new is loaded', async () => {
    const control = controller();
    await control.start();
    answer({ session: session('nadja'), error: null });
    await vi.waitFor(() => expect(control.getState().user?.id).toBe('nadja'));
    expect(started).toEqual(['enrico', 'nadja']);
    expect(auth.calls.indexOf('resetData')).toBeGreaterThan(-1);
    expect(resets).toBe(1);
  });

  it('AC-008: without a stored session nothing is loaded and the login shows', async () => {
    auth.getSession = async () => ({ data: { session: null }, error: null });
    const control = controller({ storedUser: async () => undefined });
    await control.start();
    expect(control.getState()).toEqual({ status: 'signedOut' });
    expect(started).toEqual([]);
  });

  it('AC-009: signing out while the refresh hangs is immediate; its late answer signs nobody in', async () => {
    const control = controller();
    await control.start();
    await control.signOut();
    expect(control.getState()).toEqual({ status: 'signedOut' });
    expect(resets).toBe(1);
    answer({ session: session('enrico'), error: null });
    await flush();
    expect(control.getState()).toEqual({ status: 'signedOut' });
    expect(started).toEqual(['enrico']);
  });

  it('AC-009: supabase-js signOut waiting for the hanging refresh: the stored session is gone at once, a late refresh signs nobody in', async () => {
    // Like supabase-js: signOut waits for the refresh in flight, which then still reports.
    let endSignOut: () => void = () => undefined;
    auth.signOut = (options) => {
      auth.calls.push(`signOut:${options.scope}`);
      return new Promise((resolve) => {
        endSignOut = () => {
          auth.emit('SIGNED_OUT', null);
          resolve({ error: null });
        };
      });
    };
    const forgotten: string[] = [];
    const control = controller({
      forgetSession: async () => {
        forgotten.push('session');
      },
    });
    await control.start();
    await control.signOut();
    expect(control.getState()).toEqual({ status: 'signedOut' });
    expect(forgotten).toEqual(['session']);
    expect(resets).toBe(1);
    auth.emit('TOKEN_REFRESHED', session('enrico'));
    await flush();
    expect(control.getState()).toEqual({ status: 'signedOut' });
    expect(started).toEqual(['enrico']);
    // A new sign-in waits until the old sign-out has ended (it would remove the new session).
    const signingIn = control.signInWithGoogle();
    await flush();
    expect(auth.calls).not.toContain('signInWithOAuth');
    endSignOut();
    await signingIn;
    expect(auth.calls).toContain('signInWithOAuth');
  });

  // ---------- spec 0203, REQ-003 (L12-04): slow loading never signs out ----------

  /** A load of the cache the test ends when it wants. */
  function slowLoad() {
    const load: { finish: () => void; fail: (error: Error) => void } = {
      finish: () => undefined,
      fail: () => undefined,
    };
    const startData = (userId: string) =>
      new Promise<void>((resolve, reject) => {
        started.push(userId);
        load.finish = resolve;
        load.fail = reject;
      });
    return { load, startData };
  }

  it('spec 0203, AC-004: loading the cache that takes longer than 10 s keeps the session and says so; it opens once done', async () => {
    vi.useFakeTimers();
    try {
      const { load, startData } = slowLoad();
      const forgotten: string[] = [];
      const control = controller({
        startData,
        forgetSession: async () => {
          forgotten.push('session');
        },
      });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(9_000);
      expect(control.getState()).toEqual({ status: 'loading' });
      await vi.advanceTimersByTimeAsync(1_000);
      await starting;
      expect(control.getState()).toEqual({ status: 'loading', stalled: 'slow' });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(control.getState().status).toBe('loading');
      load.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
      expect(forgotten).toEqual([]);
      expect(auth.calls).not.toContain('signOut:local');
      expect(resets).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0203, AC-005: loading the cache that fails keeps the session: no login, no message about signing in', async () => {
    const { load, startData } = slowLoad();
    const control = controller({ startData });
    const starting = control.start();
    await flush();
    load.fail(new Error('IndexedDB is broken'));
    await starting;
    await flush();
    expect(control.getState()).toEqual({ status: 'loading', stalled: 'failed' });
    expect(auth.calls).not.toContain('signOut:local');
    expect(resets).toBe(0);
  });

  it('spec 0209, AC-009 (C13-02): after a failed load the way out signs out and clears this device', async () => {
    const { load, startData } = slowLoad();
    const control = controller({ startData });
    const starting = control.start();
    await flush();
    load.fail(new Error('IndexedDB is broken'));
    await starting;
    await flush();
    expect(control.getState()).toEqual({ status: 'loading', stalled: 'failed' });
    await control.signOut();
    expect(control.getState()).toEqual({ status: 'signedOut' });
    expect(resets).toBe(1);
    expect(auth.calls).toContain('signOut:local');
    // A session event of the old account afterwards opens nothing.
    auth.emit('TOKEN_REFRESHED', session('enrico'));
    await flush();
    expect(control.getState()).toEqual({ status: 'signedOut' });
  });

  it('spec 0209, AC-009 (C13-02): the device that cannot even be cleared still signs out, says so and clears on the next start', async () => {
    const { load, startData } = slowLoad();
    let markerSet = false;
    const marker = {
      isSet: async () => markerSet,
      set: async () => {
        markerSet = true;
      },
      unset: async () => {
        markerSet = false;
      },
    };
    const control = controller({
      startData,
      clearMarker: marker,
      resetData: async () => {
        throw new Error('IndexedDB is broken');
      },
    });
    const starting = control.start();
    await flush();
    load.fail(new Error('IndexedDB is broken'));
    await starting;
    await flush();
    await control.signOut();
    expect(control.getState()).toEqual({ status: 'signedOut', error: SIGN_OUT_INCOMPLETE_MESSAGE });
    expect(auth.calls).toContain('signOut:local');
    expect(await marker.isSet()).toBe(true);
  });

  it('spec 0212, AC-008 (T14-08): a load still hanging after 30 s offers the way out, and still opens the app once it ends', async () => {
    vi.useFakeTimers();
    try {
      const { load, startData } = slowLoad();
      const control = controller({ startData });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(10_000);
      await starting;
      expect(control.getState()).toEqual({ status: 'loading', stalled: 'slow' });
      await vi.advanceTimersByTimeAsync(19_000);
      expect(control.getState()).toEqual({ status: 'loading', stalled: 'slow' });
      // A storage that never answers (WebKit's IndexedDB held by another tab): "Neu laden" meets
      // the same hang, so the way out shows.
      await vi.advanceTimersByTimeAsync(1_000);
      expect(control.getState()).toEqual({ status: 'loading', stalled: 'stuck' });
      expect(auth.calls).not.toContain('signOut:local');
      load.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0212, AC-008: a load that ends before 30 s never shows the way out', async () => {
    vi.useFakeTimers();
    try {
      const { load, startData } = slowLoad();
      const control = controller({ startData });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(12_000);
      await starting;
      load.finish();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0212, AC-009 (T14-08): the way out does not hang on a storage that never answers; it signs out and clears on the next start', async () => {
    vi.useFakeTimers();
    try {
      const { startData } = slowLoad();
      let markerSet = false;
      const marker = {
        isSet: async () => markerSet,
        set: async () => {
          markerSet = true;
        },
        unset: async () => {
          markerSet = false;
        },
      };
      const control = controller({
        startData,
        clearMarker: marker,
        resetData: () => new Promise<void>(() => undefined),
      });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(30_000);
      await starting;
      expect(control.getState()).toEqual({ status: 'loading', stalled: 'stuck' });
      const out = control.signOut();
      await vi.advanceTimersByTimeAsync(5_000);
      await out;
      expect(control.getState()).toEqual({
        status: 'signedOut',
        error: SIGN_OUT_INCOMPLETE_MESSAGE,
      });
      expect(auth.calls).toContain('signOut:local');
      expect(markerSet).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  /** The clear-pending marker as a flag, like the one startAuth keeps in localStorage. */
  function flagMarker(initially = false) {
    const flag = { set: initially };
    return {
      flag,
      marker: {
        isSet: async () => flag.set,
        set: async () => {
          flag.set = true;
        },
        unset: async () => {
          flag.set = false;
        },
      },
    };
  }

  it('spec 0219, AC-007 (C15-03): a retried clearing that answers after the 5 s goes on and then removes the marker, so the next start keeps what this one wrote', async () => {
    vi.useFakeTimers();
    try {
      const { flag, marker } = flagMarker(true);
      const control = controller({
        clearMarker: marker,
        resetData: () => new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
      });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(5_000);
      await starting;
      expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
      // Not answered yet: the next start would have to clear again.
      expect(flag.set).toBe(true);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(flag.set).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0219, AC-007: the way out whose clearing answers late removes the marker once it did', async () => {
    vi.useFakeTimers();
    try {
      const { startData } = slowLoad();
      const { flag, marker } = flagMarker();
      const control = controller({
        startData,
        clearMarker: marker,
        resetData: () => new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
      });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(30_000);
      await starting;
      const out = control.signOut();
      await vi.advanceTimersByTimeAsync(5_000);
      await out;
      expect(control.getState()).toEqual({
        status: 'signedOut',
        error: SIGN_OUT_INCOMPLETE_MESSAGE,
      });
      expect(flag.set).toBe(true);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(flag.set).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0219, AC-007: a late clearing keeps the marker of a newer clearing that has not answered', async () => {
    vi.useFakeTimers();
    try {
      const { startData } = slowLoad();
      const { flag, marker } = flagMarker(true);
      const clearings = [
        // The retry at start answers only after the sign-out below started its own clearing.
        () => new Promise<void>((resolve) => setTimeout(resolve, 40_000)),
        () => new Promise<void>(() => undefined),
      ];
      const control = controller({
        startData,
        clearMarker: marker,
        resetData: () => (clearings.shift() ?? (() => Promise.resolve()))(),
      });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(35_000);
      await starting;
      expect(control.getState()).toEqual({ status: 'loading', stalled: 'stuck' });
      const out = control.signOut();
      await vi.advanceTimersByTimeAsync(5_000);
      await out;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(flag.set).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0219, AC-007: a clearing that fails late leaves the marker', async () => {
    vi.useFakeTimers();
    try {
      const { flag, marker } = flagMarker(true);
      const control = controller({
        clearMarker: marker,
        resetData: () =>
          new Promise<void>((_resolve, reject) =>
            setTimeout(() => reject(new Error('IndexedDB is broken')), 8_000),
          ),
      });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(10_000);
      await starting;
      expect(flag.set).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0212, AC-009: an ordinary sign-out still waits for a slow clearing and clears fully', async () => {
    vi.useFakeTimers();
    try {
      let markerSet = false;
      const control = controller({
        clearMarker: {
          isSet: async () => markerSet,
          set: async () => {
            markerSet = true;
          },
          unset: async () => {
            markerSet = false;
          },
        },
        resetData: () => new Promise<void>((resolve) => setTimeout(resolve, 8_000)),
      });
      await control.start();
      expect(control.getState().status).toBe('signedIn');
      const out = control.signOut();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(control.getState()).toEqual({ status: 'loading' });
      await vi.advanceTimersByTimeAsync(3_000);
      await out;
      expect(control.getState()).toEqual({ status: 'signedOut' });
      expect(markerSet).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0203, AC-006: a session event of the same user while the cache still loads does not open the app early', async () => {
    const { load, startData } = slowLoad();
    const control = controller({ startData });
    void control.start();
    await flush();
    auth.emit('TOKEN_REFRESHED', session('enrico'));
    await flush();
    expect(control.getState().status).toBe('loading');
    expect(started).toEqual(['enrico']);
    load.finish();
    await flush();
    expect(control.getState()).toEqual({ status: 'signedIn', user: ENRICO_USER });
  });

  it('spec 0203, AC-007: signing out while the cache loads slowly: the late load opens nothing', async () => {
    vi.useFakeTimers();
    try {
      const { load, startData } = slowLoad();
      const control = controller({ startData });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(10_000);
      await starting;
      expect(control.getState()).toEqual({ status: 'loading', stalled: 'slow' });
      await control.signOut();
      expect(control.getState()).toEqual({ status: 'signedOut' });
      load.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(control.getState()).toEqual({ status: 'signedOut' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('spec 0203, AC-007: a rejected session while the cache loads slowly still signs out', async () => {
    vi.useFakeTimers();
    try {
      const { load, startData } = slowLoad();
      const control = controller({ startData });
      const starting = control.start();
      await vi.advanceTimersByTimeAsync(10_000);
      await starting;
      answer({ session: null, error: { name: 'AuthApiError', message: 'invalid', status: 400 } });
      await vi.advanceTimersByTimeAsync(0);
      expect(control.getState()).toEqual({ status: 'signedOut' });
      load.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(control.getState()).toEqual({ status: 'signedOut' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('with a sign-in code in the address the exchange comes first, not the stored session', async () => {
    const control = controller({ authCodeInUrl: true });
    const starting = control.start();
    await flush();
    expect(started).toEqual([]);
    expect(control.getState().status).toBe('loading');
    answer({ session: session('nadja'), error: null });
    await starting;
    expect(started).toEqual(['nadja']);
  });
});

// ---------- sign-out against the real engine (AC-003) ----------

const H = DEMO_HOUSEHOLD_ID;

function seededServer(): FakeServer {
  const server = createFakeServer();
  const state = createInitialState('2026-11-20');
  const seeded = state.households[H];
  if (!seeded) throw new Error('demo household missing');
  const articles = seeded.articles.filter(
    (article, index) => seeded.articles.findIndex((other) => other.id === article.id) === index,
  );
  for (const profile of membersToRows(state.members).profiles ?? []) {
    server.addProfile({
      id: profile.id,
      name: String(profile.name),
      email: `${String(profile.name).toLowerCase()}@example.com`,
    });
  }
  const {
    households,
    household_members: members,
    ...tables
  } = householdToRows({
    ...seeded,
    articles,
  });
  const household = households?.[0];
  if (!household || !members) throw new Error('fixture');
  server.addHousehold(
    household,
    members.map((member) => String(member.profile_id)),
  );
  server.insertRows(H, tables);
  return server;
}

function offlineEnvironment(): Environment & { setOnline(value: boolean): void } {
  let online = true;
  return {
    isOnline: () => online,
    isVisible: () => true,
    subscribe: () => () => undefined,
    setOnline(value) {
      online = value;
    },
  };
}

describe('AC-003: sign-out with the real engine', () => {
  let server: FakeServer;
  let storage: Storage;

  beforeEach(() => {
    server = seededServer();
    storage = createMemoryStorage();
  });
  afterEach(async () => {
    await stopBackend();
  });

  function realController(auth: FakeAuth, environment: Environment) {
    return createAuthController({
      auth,
      devLogin: false,
      redirectUrl: () => 'http://127.0.0.1:8081/',
      startData: async (userId) => {
        await startBackend({ transport: server.transport(userId), storage, userId, environment });
      },
      resetData: async () => {
        await resetLocalData();
        await storage.clear();
      },
      storedUser: async () => undefined,
    });
  }

  it('AC-003: cache and offline queue are empty after sign-out, even with a check waiting offline', async () => {
    const auth = fakeAuth();
    auth.session = session(ENRICO);
    const environment = offlineEnvironment();
    const control = realController(auth, environment);
    await control.start();
    await vi.waitFor(async () => expect(await storage.get(`household:${H}`)).toBeDefined());

    environment.setOnline(false);
    const item = getState().households[H]?.items.find((candidate) => !candidate.checked);
    if (!item) throw new Error('fixture: no open item');
    queueStoreAction({ kind: 'check', itemId: item.id, checked: true });
    await vi.waitFor(async () => expect(await storage.get('queue')).toHaveLength(1));

    await control.signOut();
    expect(await storage.get('meta')).toBeUndefined();
    expect(await storage.get('queue')).toBeUndefined();
    expect(await storage.get(`household:${H}`)).toBeUndefined();
    expect(peekState()).toBeUndefined();
    expect(control.getState().status).toBe('signedOut');
  });

  /** Signed in, then offline with `count` checks waiting in the offline queue. */
  async function signedInWithWaitingChecks(count: number) {
    const auth = fakeAuth();
    auth.session = session(ENRICO);
    const environment = offlineEnvironment();
    const control = realController(auth, environment);
    await control.start();
    await vi.waitFor(async () => expect(await storage.get(`household:${H}`)).toBeDefined());
    environment.setOnline(false);
    const open = getState().households[H]?.items.filter((item) => !item.checked) ?? [];
    if (open.length < count) throw new Error('fixture: not enough open items');
    for (const item of open.slice(0, count)) {
      queueStoreAction({ kind: 'check', itemId: item.id, checked: true });
    }
    if (count > 0) {
      await vi.waitFor(async () => expect(await storage.get('queue')).toHaveLength(count));
    }
    return control;
  }

  it('spec 0018, AC-013: three checks waiting offline count as 3 unsent changes', async () => {
    await signedInWithWaitingChecks(3);
    expect(unsentStoreChangeCount()).toBe(3);
  });

  it('spec 0018, AC-013: asking ("Abbrechen") changes nothing: signed in, the 3 still queued', async () => {
    const control = await signedInWithWaitingChecks(3);
    // The app only reads the count before asking; nothing is cleared until the confirmation.
    unsentStoreChangeCount();
    expect(control.getState().status).toBe('signedIn');
    expect(await storage.get('queue')).toHaveLength(3);
    expect(unsentStoreChangeCount()).toBe(3);
  });

  it('spec 0018, AC-014: with an empty queue nothing is unsent', async () => {
    await signedInWithWaitingChecks(0);
    expect(unsentStoreChangeCount()).toBe(0);
  });

  it('spec 0018, AC-015: "Trotzdem abmelden" is the old sign-out: queue and cache gone', async () => {
    const control = await signedInWithWaitingChecks(3);
    await control.signOut();
    expect(unsentStoreChangeCount()).toBe(0);
    expect(await storage.get('queue')).toBeUndefined();
    expect(await storage.get(`household:${H}`)).toBeUndefined();
    expect(control.getState().status).toBe('signedOut');
  });

  it('spec 0018, AC-014: signed out there is nothing to count', () => {
    expect(unsentStoreChangeCount()).toBe(0);
  });

  it('another user on the same device never sees the previous cache', async () => {
    const auth = fakeAuth();
    auth.session = session(ENRICO);
    const control = realController(auth, offlineEnvironment());
    await control.start();
    await vi.waitFor(async () => expect(await storage.get(`household:${H}`)).toBeDefined());

    // A stranger (no household) signs in on the same device.
    server.addProfile({ id: 'stranger', name: 'Fremd', email: 'fremd@example.com' });
    auth.emit('SIGNED_IN', session('stranger'));
    await vi.waitFor(() => expect(control.getState().user?.id).toBe('stranger'));
    await vi.waitFor(async () => expect((await storage.get('meta')) as unknown).toBeDefined());
    expect(await storage.get(`household:${H}`)).toBeUndefined();
    expect(Object.keys(getState().households)).toEqual([]);
  });

  it('spec 0093, AC-006: a stored session of another user never shows the cache on this device', async () => {
    const auth = fakeAuth();
    auth.session = session(ENRICO);
    const first = realController(auth, offlineEnvironment());
    await first.start();
    await vi.waitFor(async () => expect(await storage.get(`household:${H}`)).toBeDefined());
    first.stop();
    await stopBackend();

    // Next start: the session in storage is a stranger's, its refresh does not answer.
    server.addProfile({ id: 'stranger', name: 'Fremd', email: 'fremd@example.com' });
    const next = fakeAuth();
    next.getSession = () => new Promise(() => undefined);
    const control = createAuthController({
      auth: next,
      devLogin: false,
      redirectUrl: () => 'http://127.0.0.1:8081/',
      startData: async (userId) => {
        await startBackend({
          transport: server.transport(userId),
          storage,
          userId,
          environment: offlineEnvironment(),
        });
      },
      resetData: async () => {
        await resetLocalData();
        await storage.clear();
      },
      storedUser: async () => ({ id: 'stranger', email: 'fremd@example.com' }),
    });
    await control.start();
    expect(control.getState().user?.id).toBe('stranger');
    expect(Object.keys(getState().households)).toEqual([]);
    await vi.waitFor(async () => expect(await storage.get(`household:${H}`)).toBeUndefined());
  });
});

describe('AC-001/AC-006: the household shown after sign-in', () => {
  afterEach(async () => {
    await stopBackend();
  });

  it('is the one joined first, whatever order the server lists them in', async () => {
    const server = seededServer();
    // Joined later, sorts first by name and is listed first by the server.
    const later = await server.transport(ENRICO).createHousehold('Aaa', {});
    const transport = server.transport(ENRICO);
    await startBackend({
      transport: {
        ...transport,
        syncPull: async (request) => {
          const result = await transport.syncPull(request);
          const members = [...(result.small.household_members ?? [])].reverse();
          return { ...result, small: { ...result.small, household_members: members } };
        },
      },
      storage: createMemoryStorage(),
      userId: ENRICO,
      environment: offlineEnvironment(),
    });
    await vi.waitFor(() => expect(Object.keys(getState().households)).toHaveLength(2));
    expect(getState().households[later]).toBeDefined();
    expect(getState().activeHouseholdId).toBe(H);
  });
});
