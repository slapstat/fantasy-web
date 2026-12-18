import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RESTORE_WAIT_MS } from '../../src/app/services/session-rules';
import { HttpError } from '../http/http-error';
import {
  type AuthResponse,
  createSessionStore,
  LOGOUT_WAIT_MS,
  type SessionDeps,
} from './session-store';

/** A JWT whose payload names `sub` and `email`; the signature is never checked in the browser. */
function jwt(claims: Record<string, string>): string {
  const payload = btoa(JSON.stringify(claims))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
  return `header.${payload}.signature`;
}

const tokens = (overrides: Partial<AuthResponse> = {}): AuthResponse => ({
  token: jwt({ sub: 'account-uuid', email: 'someone@example.test' }),
  expiresInSeconds: 900,
  refreshExpiresInSeconds: 2592000,
  admin: false,
  emailVerified: true,
  ...overrides,
});

describe('the session store', () => {
  let deps: SessionDeps & {
    requestRefresh: ReturnType<typeof vi.fn<SessionDeps['requestRefresh']>>;
    navigate: ReturnType<typeof vi.fn<SessionDeps['navigate']>>;
  };
  let followers: {
    identify: ReturnType<typeof vi.fn<(userId: string) => void>>;
    reset: ReturnType<typeof vi.fn<() => void>>;
  }[];
  let currentUrl: string;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    currentUrl = '/projections/abc?tab=skaters';
    const follower = () => ({
      identify: vi.fn<(userId: string) => void>(),
      reset: vi.fn<() => void>(),
    });
    followers = [follower(), follower()];
    deps = {
      local: localStorage,
      tab: sessionStorage,
      requestRefresh: vi.fn<SessionDeps['requestRefresh']>(),
      requestLogout: vi.fn(async () => undefined),
      followers,
      navigate: vi.fn<SessionDeps['navigate']>(),
      loadsPage: vi.fn<SessionDeps['loadsPage']>(() => false),
      currentUrl: () => currentUrl,
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("reads Angular's storage", () => {
    it('as signed in, admin and unverified, from the keys AuthService writes', () => {
      localStorage.setItem('auth_token', jwt({ sub: 'account-uuid' }));
      localStorage.setItem('is_admin', 'true');
      localStorage.setItem('email_verified', 'false');

      const session = createSessionStore(deps);

      expect(session.snapshot.get()).toEqual({ loggedIn: true, admin: true, emailVerified: false });
      expect(session.userId()).toEqual('account-uuid');
    });

    // A session from before the flag must not be nagged to verify.
    it('as verified when the flag is absent', () => {
      localStorage.setItem('auth_token', jwt({ sub: 'account-uuid' }));

      expect(createSessionStore(deps).snapshot.get().emailVerified).toBe(true);
    });

    it('as signed out without a token', () => {
      expect(createSessionStore(deps).snapshot.get()).toEqual({
        loggedIn: false,
        admin: false,
        emailVerified: true,
      });
    });

    it('hands React the same snapshot until the session changes', () => {
      const session = createSessionStore(deps);

      expect(session.snapshot.get()).toBe(session.snapshot.get());
    });
  });

  describe('identity', () => {
    it('tells analytics and error reporting whose session it is as the page loads', () => {
      localStorage.setItem('auth_token', jwt({ sub: 'account-uuid', email: 'x@example.test' }));

      createSessionStore(deps);

      for (const follower of followers) {
        expect(follower.identify).toHaveBeenCalledWith('account-uuid');
      }
    });

    it('moves them to the account a refresh brings back, and to nobody when it ends', async () => {
      const session = createSessionStore(deps);
      deps.requestRefresh.mockResolvedValue(tokens({ token: jwt({ sub: 'other-uuid' }) }));

      await session.refresh();
      for (const follower of followers) {
        expect(follower.identify).toHaveBeenLastCalledWith('other-uuid');
      }

      session.logout();
      for (const follower of followers) {
        expect(follower.reset).toHaveBeenCalledTimes(1);
      }
    });
  });

  describe('refresh', () => {
    it('sends one refresh for every caller that asks while one is in flight', async () => {
      let answer!: (response: AuthResponse) => void;
      deps.requestRefresh.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const session = createSessionStore(deps);

      const first = session.refresh();
      const second = session.refresh();
      answer(tokens());

      expect(await first).toEqual(await second);
      expect(deps.requestRefresh).toHaveBeenCalledTimes(1);
    });

    it('stores what comes back, drops the legacy refresh token, and stays on the page', async () => {
      localStorage.setItem('refresh_token', 'legacy');
      deps.requestRefresh.mockResolvedValue(tokens({ admin: true }));
      const session = createSessionStore(deps);

      await session.refresh();

      expect(deps.requestRefresh).toHaveBeenCalledWith('legacy');
      expect(localStorage.getItem('auth_token')).toEqual(tokens().token);
      expect(localStorage.getItem('refresh_token')).toBeNull();
      expect(localStorage.getItem('is_admin')).toEqual('true');
      expect(session.snapshot.get()).toEqual({ loggedIn: true, admin: true, emailVerified: true });
      expect(deps.navigate).not.toHaveBeenCalled();
    });

    it('sends another once the last one has settled', async () => {
      deps.requestRefresh.mockRejectedValueOnce(new HttpError(503, '/api/v1/auth/refresh'));
      deps.requestRefresh.mockResolvedValueOnce(tokens());
      const session = createSessionStore(deps);

      await expect(session.refresh()).rejects.toBeInstanceOf(HttpError);
      await session.refresh();

      expect(deps.requestRefresh).toHaveBeenCalledTimes(2);
    });
  });

  describe('restoreSession', () => {
    it('picks a session back up from the refresh cookie for a browser with no token', async () => {
      deps.requestRefresh.mockResolvedValue(tokens());
      const session = createSessionStore(deps);

      await session.restoreSession();

      expect(deps.requestRefresh).toHaveBeenCalledWith(null);
      expect(session.snapshot.get().loggedIn).toBe(true);
    });

    it('asks nothing of a browser that still holds its token', async () => {
      localStorage.setItem('auth_token', jwt({ sub: 'account-uuid' }));

      await createSessionStore(deps).restoreSession();

      expect(deps.requestRefresh).not.toHaveBeenCalled();
    });

    it('asks once per page load', async () => {
      deps.requestRefresh.mockRejectedValue(new HttpError(401, '/api/v1/auth/refresh'));
      const session = createSessionStore(deps);

      await session.restoreSession();
      await session.restoreSession();

      expect(deps.requestRefresh).toHaveBeenCalledTimes(1);
    });

    it.each([401, 403])(
      'forgets a legacy refresh token the server refused with %i',
      async (status) => {
        localStorage.setItem('refresh_token', 'legacy');
        deps.requestRefresh.mockRejectedValue(new HttpError(status, '/api/v1/auth/refresh'));

        await createSessionStore(deps).restoreSession();

        expect(localStorage.getItem('refresh_token')).toBeNull();
      },
    );

    it('keeps a legacy refresh token through a failure that says nothing about it', async () => {
      localStorage.setItem('refresh_token', 'legacy');
      deps.requestRefresh.mockRejectedValue(new HttpError(0, '/api/v1/auth/refresh'));

      await createSessionStore(deps).restoreSession();

      expect(localStorage.getItem('refresh_token')).toEqual('legacy');
    });

    it(`waits ${RESTORE_WAIT_MS} ms at most, and still signs in if the answer lands later`, async () => {
      vi.useFakeTimers();
      let answer!: (response: AuthResponse) => void;
      deps.requestRefresh.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const session = createSessionStore(deps);
      let restored = false;
      void session.restoreSession().then(() => (restored = true));

      await vi.advanceTimersByTimeAsync(RESTORE_WAIT_MS - 1);
      expect(restored).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(restored).toBe(true);
      expect(session.snapshot.get().loggedIn).toBe(false);

      answer(tokens());
      await vi.advanceTimersByTimeAsync(0);
      expect(session.snapshot.get().loggedIn).toBe(true);
    });

    it('reads as signed out where the browser refuses storage', async () => {
      const session = createSessionStore({ ...deps, local: null, tab: null });

      await session.restoreSession();

      expect(deps.requestRefresh).not.toHaveBeenCalled();
      expect(session.snapshot.get().loggedIn).toBe(false);
    });
  });

  describe('ending a session', () => {
    beforeEach(() => {
      localStorage.setItem('auth_token', jwt({ sub: 'account-uuid' }));
      localStorage.setItem('refresh_token', 'legacy');
      localStorage.setItem('is_admin', 'true');
      localStorage.setItem('email_verified', 'false');
    });

    it('that ran out sends the visitor to the form with the page they lost', () => {
      const session = createSessionStore(deps);

      session.endExpiredSession();

      expect(deps.navigate).toHaveBeenCalledWith(
        `/login?returnUrl=${encodeURIComponent('/projections/abc?tab=skaters')}`,
      );
      for (const key of ['auth_token', 'refresh_token', 'is_admin', 'email_verified']) {
        expect(localStorage.getItem(key), key).toBeNull();
      }
      expect(session.snapshot.get()).toEqual({
        loggedIn: false,
        admin: false,
        emailVerified: true,
      });
    });

    it('that ran out on a form sends the visitor to the form alone, never back to it', () => {
      currentUrl = '/reset-password?token=abc';

      createSessionStore(deps).endExpiredSession();

      expect(deps.navigate).toHaveBeenCalledWith('/login');
    });

    it('that ran out writes the page they lost as Angular writes a query', () => {
      currentUrl = '/s/a b@c';

      createSessionStore(deps).endExpiredSession();

      expect(deps.navigate).toHaveBeenCalledWith('/login?returnUrl=%2Fs%2Fa%20b@c');
    });

    it('on purpose asks the BFF to clear the cookie and goes to the form', () => {
      createSessionStore(deps).logout();

      expect(deps.requestLogout).toHaveBeenCalledTimes(1);
      expect(deps.navigate).toHaveBeenCalledWith('/login');
      expect(localStorage.getItem('auth_token')).toBeNull();
    });

    // A page load would cancel the request, and the next page would sign back in from the cookie.
    it('on purpose waits for the cookie to be cleared when the form is a page load away', async () => {
      const answer = Promise.withResolvers<undefined>();

      createSessionStore({
        ...deps,
        requestLogout: () => answer.promise,
        loadsPage: () => true,
      }).logout();

      expect(localStorage.getItem('auth_token')).toBeNull();
      await Promise.resolve();
      expect(deps.navigate).not.toHaveBeenCalled();
      answer.resolve(undefined);
      await vi.waitFor(() => expect(deps.navigate).toHaveBeenCalledWith('/login'));
    });

    it('on purpose leaves for the form after LOGOUT_WAIT_MS when the BFF does not answer', async () => {
      vi.useFakeTimers();

      createSessionStore({
        ...deps,
        requestLogout: () => new Promise<never>(() => undefined),
        loadsPage: () => true,
      }).logout();
      await vi.advanceTimersByTimeAsync(LOGOUT_WAIT_MS - 1);
      expect(deps.navigate).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);

      expect(deps.navigate).toHaveBeenCalledWith('/login');
    });
  });

  describe('the page to land on once signed in', () => {
    it('is taken once, after the sign-in it was kept for', () => {
      const session = createSessionStore(deps);
      session.rememberReturnUrl('/s/share-token?action=copy');

      session.storeTokens(tokens());

      expect(deps.navigate).toHaveBeenCalledWith('/s/share-token?action=copy');
      expect(sessionStorage.getItem('auth_return_url')).toBeNull();
    });

    // As AuthService's "where signing up lands": the nudge to verify waits on the page itself.
    it('does not hold an unverified account back from it', () => {
      const session = createSessionStore(deps);
      session.rememberReturnUrl('/s/abc123?action=projection');

      session.storeTokens(tokens({ emailVerified: false }));

      expect(deps.navigate).toHaveBeenCalledExactlyOnceWith('/s/abc123?action=projection');
      expect(session.snapshot.get()).toEqual({
        loggedIn: true,
        admin: false,
        emailVerified: false,
      });
    });

    it('is home without one', () => {
      createSessionStore(deps).storeTokens(tokens());

      expect(deps.navigate).toHaveBeenCalledWith('/home');
    });

    it.each(['https://evil.example/x', '//evil.example/x', '/\\evil.example/x', 'projections'])(
      'is never %s, which is not a path on this site',
      (url) => {
        const session = createSessionStore(deps);
        sessionStorage.setItem('auth_return_url', '/projections');

        session.rememberReturnUrl(url);
        session.storeTokens(tokens());

        expect(deps.navigate).toHaveBeenCalledWith('/home');
      },
    );
  });

  describe('a confirmed address', () => {
    it('takes the nudge away now and on the next page load, as AuthService.verifyEmail does', () => {
      localStorage.setItem('auth_token', jwt({ sub: 'account-uuid' }));
      localStorage.setItem('email_verified', 'false');
      const session = createSessionStore(deps);

      session.markEmailVerified();

      expect(session.snapshot.get()).toEqual({ loggedIn: true, admin: false, emailVerified: true });
      expect(localStorage.getItem('email_verified')).toBe('true');
    });

    it('is written for a visitor who is not signed in too', () => {
      const session = createSessionStore(deps);

      session.markEmailVerified();

      expect(session.snapshot.get().loggedIn).toBe(false);
      expect(localStorage.getItem('email_verified')).toBe('true');
    });
  });
});
