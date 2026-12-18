import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { environment } from '../../src/environments/environment';
import { GOOGLE_STATE_KEY } from '../../src/app/services/google-oauth';
import { session } from '../app-services';
import { HttpError } from '../http/http-error';
import { analytics } from '../reporting/reporting';
import { SIGNED_OUT, type AuthResponse } from '../session/session-store';
import { auth } from './auth';

/**
 * The sign-in pages' calls, against a stand-in for the network: what goes to the BFF, and what
 * comes of its answer. Angular's AuthService spec pins the same calls (src/app/services/).
 */

const signedIn: AuthResponse = {
  token: 'header.payload.signature',
  expiresInSeconds: 900,
  refreshExpiresInSeconds: 2592000,
  admin: false,
  emailVerified: false,
};

/** The requests sent, and an answer for each: 200 with `body`, or the status given. */
function stubBff(answer: { status?: number; body?: unknown } = {}) {
  const sent: Request[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      sent.push(request);
      const status = answer.status ?? 200;
      return Promise.resolve(
        answer.body === undefined
          ? new Response(null, { status })
          : Response.json(answer.body, { status }),
      );
    }),
  );
  return sent;
}

const bodyOf = async (request: Request) => (await request.clone().json()) as unknown;

describe('auth', () => {
  let storeTokens: MockInstance<typeof session.storeTokens>;

  beforeEach(() => {
    // The session store's own spec covers what storing does; here it is only seen to happen.
    storeTokens = vi.spyOn(session, 'storeTokens').mockImplementation(() => {});
  });

  afterEach(() => {
    session.snapshot.set(SIGNED_OUT);
    sessionStorage.clear();
    localStorage.clear();
  });

  it('signs in, and hands the answer to the session', async () => {
    const sent = stubBff({ body: signedIn });

    await expect(
      auth.login({ email: 'manager@example.com', password: 'Password1' }),
    ).resolves.toEqual(signedIn);

    expect(sent[0].method).toBe('POST');
    expect(sent[0].url).toBe(`${environment.rootUrl}/api/v1/auth/login`);
    expect(await bodyOf(sent[0])).toEqual({ email: 'manager@example.com', password: 'Password1' });
    expect(storeTokens).toHaveBeenCalledExactlyOnceWith(signedIn);
  });

  it('rejects with the status of a refused sign-in, storing nothing', async () => {
    stubBff({ status: 401, body: { message: 'Bad credentials' } });

    const refused = auth.login({ email: 'manager@example.com', password: 'wrong' });

    await expect(refused).rejects.toBeInstanceOf(HttpError);
    await expect(refused).rejects.toMatchObject({ status: 401 });
    expect(storeTokens).not.toHaveBeenCalled();
  });

  it('creates an account, then counts the sign-up', async () => {
    const sent = stubBff({ body: signedIn });
    const capture = vi.spyOn(analytics, 'capture').mockImplementation(() => {});

    await auth.register({ email: 'manager@example.com', password: 'Password1' });

    expect(sent[0].url).toBe(`${environment.rootUrl}/api/v1/auth/register`);
    expect(storeTokens).toHaveBeenCalledExactlyOnceWith(signedIn);
    expect(capture).toHaveBeenCalledExactlyOnceWith('user_registered');
    expect(storeTokens.mock.invocationCallOrder[0]).toBeLessThan(
      capture.mock.invocationCallOrder[0],
    );
  });

  it('counts no sign-up the BFF refused', async () => {
    stubBff({ status: 409 });
    const capture = vi.spyOn(analytics, 'capture').mockImplementation(() => {});

    await expect(
      auth.register({ email: 'manager@example.com', password: 'Password1' }),
    ).rejects.toBeInstanceOf(HttpError);

    expect(capture).not.toHaveBeenCalled();
  });

  it('signs in with the token Facebook handed back', async () => {
    const sent = stubBff({ body: signedIn });

    await auth.facebookLogin('fb-token');

    expect(sent[0].url).toBe(`${environment.rootUrl}/api/v1/auth/facebook`);
    expect(await bodyOf(sent[0])).toEqual({ accessToken: 'fb-token' });
    expect(storeTokens).toHaveBeenCalledExactlyOnceWith(signedIn);
  });

  it('asks for a reset link', async () => {
    const sent = stubBff();

    await auth.forgotPassword('manager@example.com');

    expect(sent[0].url).toBe(`${environment.rootUrl}/api/v1/auth/password/forgot`);
    expect(await bodyOf(sent[0])).toEqual({ email: 'manager@example.com' });
  });

  it('sets a new password with the token from the link', async () => {
    const sent = stubBff();

    await auth.resetPassword('reset-token', 'Newsecret1');

    expect(sent[0].url).toBe(`${environment.rootUrl}/api/v1/auth/password/reset`);
    expect(await bodyOf(sent[0])).toEqual({ token: 'reset-token', newPassword: 'Newsecret1' });
  });

  it('confirms the address, and the session hears of it', async () => {
    const sent = stubBff();
    const markEmailVerified = vi.spyOn(session, 'markEmailVerified');

    await auth.verifyEmail('verify-token');

    expect(sent[0].url).toBe(`${environment.rootUrl}/api/v1/auth/verify`);
    expect(await bodyOf(sent[0])).toEqual({ token: 'verify-token' });
    expect(markEmailVerified).toHaveBeenCalledOnce();
  });

  it('leaves the address unconfirmed when the token is refused', async () => {
    stubBff({ status: 400 });
    const markEmailVerified = vi.spyOn(session, 'markEmailVerified');

    await expect(auth.verifyEmail('bad-token')).rejects.toBeInstanceOf(HttpError);

    expect(markEmailVerified).not.toHaveBeenCalled();
  });

  it('remembers the return URL in the session', () => {
    const remember = vi.spyOn(session, 'rememberReturnUrl');

    auth.rememberReturnUrl('/projections');
    auth.rememberReturnUrl(null);

    expect(remember.mock.calls).toEqual([['/projections'], [null]]);
  });

  describe('Google', () => {
    it("leaves for Google's consent page with a state of this tab's own", () => {
      const assign = vi.fn();
      vi.spyOn(window, 'location', 'get').mockReturnValue({
        ...window.location,
        origin: 'https://slapstat.example',
        assign,
      });
      vi.spyOn(crypto, 'randomUUID').mockReturnValue('1-2-3-4-5');

      auth.startGoogleRedirect();

      expect(sessionStorage.getItem(GOOGLE_STATE_KEY)).toBe('1-2-3-4-5');
      const url = new URL(assign.mock.calls[0][0] as string);
      expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        client_id: environment.googleClientId,
        redirect_uri: 'https://slapstat.example/auth/google/callback',
        response_type: 'code',
        scope: 'openid email profile',
        state: '1-2-3-4-5',
        prompt: 'select_account',
      });
    });

    it('exchanges the code once the state Google brought back is the one sent', async () => {
      const sent = stubBff({ body: signedIn });
      sessionStorage.setItem(GOOGLE_STATE_KEY, 'st-1');

      await auth.completeGoogleLogin('auth-code', 'st-1');

      expect(sent[0].url).toBe(`${environment.rootUrl}/api/v1/auth/google/code`);
      expect(await bodyOf(sent[0])).toEqual({
        code: 'auth-code',
        redirectUri: `${window.location.origin}/auth/google/callback`,
      });
      expect(storeTokens).toHaveBeenCalledExactlyOnceWith(signedIn);
      // Spent: a second use of the same redirect fails closed.
      expect(sessionStorage.getItem(GOOGLE_STATE_KEY)).toBeNull();
    });

    it.each([
      ['another state', 'st-2'],
      ['no state of its own', null],
    ])('fails closed, asking the BFF nothing, when the tab holds %s', async (_, held) => {
      const sent = stubBff({ body: signedIn });
      if (held) {
        sessionStorage.setItem(GOOGLE_STATE_KEY, held);
      }

      await expect(auth.completeGoogleLogin('auth-code', 'st-1')).rejects.toThrow(
        'Google sign-in could not be verified.',
      );

      expect(sent).toHaveLength(0);
      expect(storeTokens).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(GOOGLE_STATE_KEY)).toBeNull();
    });
  });
});
