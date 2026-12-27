import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '../../app-services';
import { HttpError } from '../../http/http-error';
import {
  forgetReturn,
  rememberReturn,
  resetReturnForTests,
  returnedTo,
} from '../../leagues/connect-return';
import { SIGNED_OUT } from '../../session/session-store';
import { signIn } from '../../testing/session';
import { landingRedirectGuard } from './landing-guard';

// Angular's landing-redirect.guard.spec.ts, case for case. Angular's spec reads the UrlTree its
// guard returns; React's guard throws a redirect, and each case reads the address it carries.

const mocks = vi.hoisted(() => ({
  completeYahooConnect: vi.fn<(code: string) => Promise<unknown>>(),
  completeServiceYahooConnect: vi.fn<(code: string) => Promise<unknown>>(),
}));

vi.mock('../../leagues/league-api', () => mocks);

interface Run {
  readonly loggedIn?: boolean;
  readonly admin?: boolean;
  readonly fragment?: string;
  readonly claimFails?: number;
  readonly startedFrom?: string;
  /** Whether the refresh cookie brings the session back. */
  readonly restored?: boolean;
}

let restoreSession: ReturnType<typeof vi.spyOn>;

/** Where the guard sends a navigation to `/` with this query, or null where it lets it through. */
async function landing(
  query: string,
  { loggedIn = true, admin = true, fragment, claimFails, startedFrom, restored = false }: Run = {},
): Promise<string | null> {
  session.snapshot.set(SIGNED_OUT);
  if (loggedIn) {
    signIn({ admin });
  }
  restoreSession = vi.spyOn(session, 'restoreSession').mockImplementation(() => {
    if (restored) {
      signIn({ admin });
    }
    return Promise.resolve();
  });
  if (startedFrom) {
    rememberReturn(startedFrom);
  }
  for (const complete of [mocks.completeYahooConnect, mocks.completeServiceYahooConnect]) {
    complete.mockImplementation(() =>
      claimFails === undefined
        ? Promise.resolve({ connected: true })
        : Promise.reject(new HttpError(claimFails, '/api/v1/yahoo/connect')),
    );
  }
  const hash = fragment ? `#${fragment}` : '';
  window.history.replaceState(null, '', `/${query}${hash}`);
  try {
    expect(await landingRedirectGuard(new Request(`http://localhost/${query}`))).toBeNull();
    return null;
  } catch (turnedAway) {
    if (!(turnedAway instanceof Response)) {
      throw turnedAway;
    }
    return turnedAway.headers.get('Location');
  }
}

describe('landingRedirectGuard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    forgetReturn();
    resetReturnForTests();
    window.history.replaceState(null, '', '/');
  });

  /** The restore is refused for them, and the page they see is the one they always saw. */
  it('shows the landing page to a visitor who is not signed in', async () => {
    expect(await landing('', { loggedIn: false })).toBeNull();
    expect(restoreSession).toHaveBeenCalledTimes(1);
  });

  it('sends a signed-in user home', async () => {
    expect(await landing('')).toBe('/home');
    expect(restoreSession).not.toHaveBeenCalled();
  });

  /** Safari wiped their stored token, not the refresh cookie the BFF set. */
  it('sends a user whose session was restored from the cookie home', async () => {
    expect(await landing('', { loggedIn: false, admin: false, restored: true })).toBe('/home');
  });

  it('sends an admin back to admin after a successful connect', async () => {
    expect(await landing('?yahoo=connected')).toBe('/admin?yahoo=connected');
  });

  /**
   * The case this guard was missing: a failed connect fell through to projections and said
   * nothing, so a reconnect that silently did not happen looked exactly like one that did.
   */
  it('sends an admin back to admin after a failed connect, with the reason', async () => {
    expect(await landing('?yahoo=error&reason=exchange_failed')).toBe(
      '/admin?yahoo=error&reason=exchange_failed',
    );
  });

  it('leaves the reason out when the callback did not give one', async () => {
    expect(await landing('?yahoo=error')).toBe('/admin?yahoo=error');
  });

  /**
   * Yahoo's own error code rides along in `detail`, and naming params one by one dropped it on
   * the floor -- the card could never show the one thing we built it to show.
   */
  it("carries Yahoo's own error code through as well", async () => {
    expect(await landing('?yahoo=error&reason=declined&detail=invalid_scope')).toBe(
      '/admin?yahoo=error&reason=declined&detail=invalid_scope',
    );
  });

  /**
   * The callback no longer connects anything: it parks the tokens and hands this page a one-time
   * code, and only a signed-in claim attaches them, to the account that started the connect.
   */
  describe('claiming a Yahoo connection', () => {
    const USER = '?yahoo=confirm&account=user';
    const SERVICE = '?yahoo=confirm&account=service';
    const fragment = 'link=the-code';

    it("claims the user's own connect and goes to home", async () => {
      expect(await landing(USER, { admin: false, fragment })).toBe('/home?yahoo=connected');
      expect(mocks.completeYahooConnect).toHaveBeenCalledWith('the-code');
      expect(mocks.completeServiceYahooConnect).not.toHaveBeenCalled();
    });

    it('claims a service-account connect as an admin and goes back to admin', async () => {
      expect(await landing(SERVICE, { fragment })).toBe('/admin?yahoo=connected');
      expect(mocks.completeServiceYahooConnect).toHaveBeenCalledWith('the-code');
      expect(mocks.completeYahooConnect).not.toHaveBeenCalled();
    });

    // Angular's guard has the case, its spec did not: the BFF refuses the claim with a 403.
    it('sends anyone else home from a service-account connect the BFF refuses them', async () => {
      expect(await landing(SERVICE, { admin: false, fragment, claimFails: 403 })).toBe(
        '/home?yahoo=error&reason=claim_failed',
      );
      expect(mocks.completeServiceYahooConnect).toHaveBeenCalledWith('the-code');
    });

    /** Someone else's consent link, finished in this browser: said plainly, never connected. */
    it('reports a connect another account started', async () => {
      expect(await landing(SERVICE, { fragment, claimFails: 409 })).toBe(
        '/admin?yahoo=error&reason=wrong_account',
      );
    });

    it.each([
      { status: 404, reason: 'link_expired' },
      { status: 502, reason: 'claim_failed' },
    ])('reports a $status as $reason', async ({ status, reason }) => {
      expect(await landing(SERVICE, { fragment, claimFails: status })).toBe(
        `/admin?yahoo=error&reason=${reason}`,
      );
    });

    it.each([
      ['no code', undefined],
      ['a code no link of ours could carry', `link=${'x'.repeat(129)}`],
    ])('claims nothing with %s', async (_label, given) => {
      expect(await landing(USER, { admin: false, fragment: given })).toBe(
        '/home?yahoo=error&reason=claim_failed',
      );
      expect(mocks.completeYahooConnect).not.toHaveBeenCalled();
    });

    it('claims nothing for a visitor who is not signed in, and drops the code from the URL', async () => {
      expect(await landing(USER, { loggedIn: false, fragment })).toBe('/');
      expect(mocks.completeYahooConnect).not.toHaveBeenCalled();
    });

    it('claims for a user whose session was restored as the page loaded', async () => {
      expect(await landing(USER, { loggedIn: false, admin: false, fragment, restored: true })).toBe(
        '/home?yahoo=connected',
      );
      expect(mocks.completeYahooConnect).toHaveBeenCalledWith('the-code');
    });
  });

  /**
   * The connect button sits on the draft, editor and Who's hot pages; ending every connect on
   * projections dropped the user off the page they were working on.
   */
  describe('returning to the page a connect started from', () => {
    const USER = '?yahoo=confirm&account=user';
    const fragment = 'link=the-code';

    it("brings a user's claimed connect back to that page, path and query as they were", async () => {
      const startedFrom = '/draft/new/standard?source=model';

      expect(await landing(USER, { admin: false, fragment, startedFrom })).toBe(startedFrom);
      expect(mocks.completeYahooConnect).toHaveBeenCalledWith('the-code');
      // The page asks once whether it is the one returned to, and opens its import again.
      expect(returnedTo(startedFrom)).toBe(true);
    });

    it('brings a failed claim back to that page too, where the connect button waits', async () => {
      expect(
        await landing(USER, { admin: false, fragment, startedFrom: '/whos-hot', claimFails: 404 }),
      ).toBe('/whos-hot');
    });

    it('does so for an admin connecting their own account', async () => {
      expect(await landing(USER, { fragment, startedFrom: '/projections/42' })).toBe(
        '/projections/42',
      );
    });

    it('keeps a service-account connect on the admin panel, and spends the remembered page', async () => {
      const service = '?yahoo=confirm&account=service';

      expect(await landing(service, { fragment, startedFrom: '/whos-hot' })).toBe(
        '/admin?yahoo=connected',
      );
      expect(await landing('?yahoo=error', { admin: false })).toBe('/home');
    });

    it('brings a consent Yahoo did not complete back to that page', async () => {
      expect(await landing('?yahoo=error&reason=declined', { startedFrom: '/draft' })).toBe(
        '/draft',
      );
    });

    it('falls back to home when the router cannot read the page', async () => {
      expect(await landing(USER, { admin: false, fragment, startedFrom: '/draft/%E0%A4' })).toBe(
        '/home?yahoo=connected',
      );
    });
  });

  it('sends a non-admin home even after a connect', async () => {
    expect(await landing('?yahoo=connected', { admin: false })).toBe('/home');
  });
});
