// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type RequestSession, type Send, withAuth } from './api-fetch';
import { HttpError } from './http-error';

/**
 * Angular's auth.interceptor.spec.ts, scenario for scenario, against React's auth layer alone,
 * as Angular's spec runs the interceptor alone.
 */
describe('the auth layer', () => {
  let session: {
    token: ReturnType<typeof vi.fn<RequestSession['token']>>;
    refresh: ReturnType<typeof vi.fn<RequestSession['refresh']>>;
    endExpiredSession: ReturnType<typeof vi.fn<RequestSession['endExpiredSession']>>;
  };

  beforeEach(() => {
    session = {
      token: vi.fn<RequestSession['token']>(() => null),
      refresh: vi.fn<RequestSession['refresh']>(),
      endExpiredSession: vi.fn<RequestSession['endExpiredSession']>(),
    };
  });

  const run = (request: Request, next: Send) => withAuth(next, session)(request);
  const answer = (status: number) => new Response(null, { status });
  const ok = () => vi.fn<Send>(async () => answer(200));
  const get = (url: string) => new Request(`http://localhost:8080${url}`);
  const post = (url: string) =>
    new Request(`http://localhost:8080${url}`, { method: 'POST', body: '{}' });

  it('attaches the bearer token to non-auth requests', async () => {
    session.token.mockReturnValue('access');
    const next = ok();

    await run(get('/api/v1/players/skaters'), next);

    expect(next.mock.calls[0][0].headers.get('Authorization')).toEqual('Bearer access');
  });

  it('does not attach the token to auth requests', async () => {
    session.token.mockReturnValue('access');
    const next = ok();

    await run(post('/api/v1/auth/refresh'), next);

    expect(next.mock.calls[0][0].headers.get('Authorization')).toBeNull();
  });

  /**
   * The refresh token is an HttpOnly cookie on the API's origin. Without credentials a
   * cross-origin response's Set-Cookie is dropped and the cookie is never sent back.
   */
  it.each(['/api/v1/auth/login', '/api/v1/auth/refresh', '/api/v1/auth/logout'])(
    'sends %s with credentials',
    async (url) => {
      const next = ok();

      await run(post(url), next);

      expect(next.mock.calls[0][0].credentials).toEqual('include');
    },
  );

  it('sends every other request without credentials', async () => {
    session.token.mockReturnValue('access');
    const next = ok();

    await run(get('/api/v1/players/skaters'), next);

    // Fetch's default, which sends cookies to this origin only: Angular's withCredentials false.
    expect(next.mock.calls[0][0].credentials).toEqual('same-origin');
  });

  it('refreshes once and retries the original request on 401', async () => {
    session.token.mockReturnValue('stale');
    session.refresh.mockResolvedValue({ token: 'new-access' });
    const next = vi
      .fn<Send>()
      .mockResolvedValueOnce(answer(401))
      .mockResolvedValueOnce(answer(200));

    const response = await run(post('/api/v1/projections'), next);

    expect(response.status).toEqual(200);
    expect(session.refresh).toHaveBeenCalledTimes(1);
    const retried = next.mock.calls[1][0];
    expect(retried.headers.get('Authorization')).toEqual('Bearer new-access');
    // A replayed write carries its body again.
    expect(await retried.text()).toEqual('{}');
  });

  it('does not attempt a refresh when the refresh endpoint itself returns 401', async () => {
    const next = vi.fn<Send>(async () => answer(401));

    const response = await run(post('/api/v1/auth/refresh'), next);

    expect(response.status).toEqual(401);
    expect(session.refresh).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403])('ends the session when the refresh itself answers %i', async (status) => {
    session.token.mockReturnValue('stale');
    session.refresh.mockRejectedValue(new HttpError(status, '/api/v1/auth/refresh'));
    const next = vi.fn<Send>(async () => answer(401));

    await expect(run(get('/api/v1/players/skaters'), next)).rejects.toBeTruthy();

    expect(session.refresh).toHaveBeenCalledTimes(1);
    expect(session.endExpiredSession).toHaveBeenCalledTimes(1);
  });

  /**
   * A blip on the refresh says nothing about the refresh token. Ending the session for one
   * deleted a token good for weeks: a Wi-Fi handover, a BFF container swap or an edge 429 (which
   * the browser sees as status 0) signed the user out with nothing to recover from.
   */
  it.each([0, 500, 502, 503, 504])(
    'keeps the session when the refresh fails with status %i, and reports that failure',
    async (status) => {
      session.token.mockReturnValue('stale');
      session.refresh.mockRejectedValue(new HttpError(status, '/api/v1/auth/refresh'));
      const next = vi.fn<Send>(async () => answer(401));

      const failure = await run(get('/api/v1/players/skaters'), next).catch(
        (error: unknown) => error,
      );

      expect(failure).toBeInstanceOf(HttpError);
      expect((failure as HttpError).status).toEqual(status);
      expect(session.endExpiredSession).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(1);
    },
  );

  // The retried call's own answer (a Premium 403, a 500) belongs to that call, not to the session.
  it.each([403, 500])(
    'keeps the session when the retried request fails with %i after a good refresh',
    async (status) => {
      session.token.mockReturnValue('stale');
      session.refresh.mockResolvedValue({ token: 'new-access' });
      const next = vi
        .fn<Send>()
        .mockResolvedValueOnce(answer(401))
        .mockResolvedValueOnce(answer(status));

      const response = await run(get('/api/v1/players/skaters'), next);

      expect(response.status).toEqual(status);
      expect(session.endExpiredSession).not.toHaveBeenCalled();
    },
  );

  /**
   * A public page whose data turns out to need auth must be allowed to say so itself.
   * Ending a session navigates to /login, so doing it for a visitor who never signed in threw
   * them off the page they were reading — the landing demo's own error state never showed.
   * Nor does it refresh: whether a refresh cookie could sign this browser in was asked once as
   * the page loaded (the session store's restore), not again on every 401 from a public page.
   */
  it('does not end a session for a visitor who was never signed in', async () => {
    session.token.mockReturnValue(null);
    const next = vi.fn<Send>(async () => answer(401));

    const response = await run(get('/api/v1/players/skaters'), next);

    expect(response.status).toEqual(401);
    expect(session.endExpiredSession).not.toHaveBeenCalled();
    expect(session.refresh).not.toHaveBeenCalled();
  });
});
