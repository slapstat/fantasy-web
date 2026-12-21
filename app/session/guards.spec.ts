import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjectionData } from '../../src/app/api/models/projection-data';
import { session } from '../app-services';
import { signIn } from '../testing/session';
import { NO_FEATURES } from '../features/features';
import { HttpError } from '../http/http-error';
import {
  adminGuard,
  authGuard,
  demoRedemptionGuard,
  draftAnalysisEnabledGuard,
  playerScoutEnabledGuard,
  roleChangesEnabledGuard,
  startBenchEnabledGuard,
  whosHotEnabledGuard,
} from './guards';

/** The router on `window`, part way through a navigation `historyAction`, or still starting. */
function navigating(historyAction: 'PUSH' | 'POP' | 'REPLACE' | null, hash = '') {
  vi.stubGlobal('__reactRouterDataRouter', {
    state: {
      initialized: historyAction !== null,
      navigation: historyAction ? { historyAction, location: { hash } } : {},
    },
  });
}

/** What a guard threw: the address it sends the reader to, and whether that takes their entry. */
function turnedTo(thrown: unknown): { to: string | null; replaces: boolean } {
  const response = thrown as Response;
  return {
    to: response.headers.get('Location'),
    replaces: response.headers.has('X-Remix-Replace'),
  };
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (thrown) {
    return thrown;
  }
  throw new Error('nothing was thrown');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.location.hash = '';
});

// Angular's guards' redirects, replacing the history entry where Angular's router replaces it
// (e2e/characterization/session.e2e.ts pins both in the browser).
describe('adminGuard', () => {
  it('lets an admin through', () => {
    signIn({ admin: true });

    expect(adminGuard()).toBeNull();
  });

  it("sends anyone else to /projections, in the first page's place", () => {
    signIn({ admin: false });
    navigating(null);

    expect(turnedTo(thrownBy(adminGuard))).toEqual({ to: '/projections', replaces: true });
  });

  it('adds an entry for /projections after a link, as Angular does', () => {
    navigating('PUSH');

    expect(turnedTo(thrownBy(adminGuard))).toEqual({ to: '/projections', replaces: false });
  });

  // A quirk kept: Angular's guard reads the stored flag and does not wait for a restore.
  it('does not wait for a session to be restored', () => {
    const restore = vi.spyOn(session, 'restoreSession');
    navigating('POP');

    expect(turnedTo(thrownBy(adminGuard))).toEqual({ to: '/projections', replaces: true });
    expect(restore).not.toHaveBeenCalled();
  });
});

describe('authGuard', () => {
  const request = (url: string) => new Request(new URL(url, 'http://localhost'));

  it('lets a signed-in reader through without asking for a session', async () => {
    signIn();
    const restore = vi.spyOn(session, 'restoreSession');

    expect(await authGuard(request('/feedback'))).toBeNull();
    expect(restore).not.toHaveBeenCalled();
  });

  it('waits for the session the refresh cookie restores, and lets that reader through', async () => {
    vi.spyOn(session, 'restoreSession').mockImplementation(() => {
      signIn();
      return Promise.resolve();
    });

    expect(await authGuard(request('/feedback'))).toBeNull();
  });

  it('sends a visitor to sign in with the whole address as returnUrl, as Angular writes it', async () => {
    vi.spyOn(session, 'restoreSession').mockResolvedValue();
    navigating(null);
    window.location.hash = '#frag';

    const thrown = await authGuard(request('/feedback?from=%2Fdraft&y=a+b')).catch(
      (error: unknown) => error,
    );

    expect(turnedTo(thrown)).toEqual({
      to: '/login?returnUrl=%2Ffeedback%3Ffrom%3D%252Fdraft%26y%3Da%2520b%23frag',
      replaces: true,
    });
  });

  it("takes the fragment of a link's navigation, and adds an entry for /login", async () => {
    vi.spyOn(session, 'restoreSession').mockResolvedValue();
    navigating('PUSH', '#top');

    const thrown = await authGuard(request('/feedback')).catch((error: unknown) => error);

    expect(turnedTo(thrown)).toEqual({
      to: '/login?returnUrl=%2Ffeedback%23top',
      replaces: false,
    });
  });
});

// Angular's demo-redemption.guard.spec.ts, case for case.
describe('demoRedemptionGuard', () => {
  it('lets a user with nothing waiting reach home', () => {
    expect(demoRedemptionGuard(() => null)).toBeNull();
  });

  it('sends a user with demo work waiting to the list that saves it', () => {
    const pending = { settings: {} } as unknown as ProjectionData;
    navigating('PUSH');

    expect(turnedTo(thrownBy(() => demoRedemptionGuard(() => pending)))).toEqual({
      to: '/projections',
      replaces: false,
    });
  });
});

// Angular's whos-hot-enabled.guard.spec.ts, case for case.
describe('whosHotEnabledGuard', () => {
  it('allows navigation when the page is enabled', () => {
    expect(whosHotEnabledGuard(true)).toBeNull();
  });

  it('redirects home when the page is disabled', () => {
    navigating(null);

    expect(turnedTo(thrownBy(() => whosHotEnabledGuard(false)))).toEqual({
      to: '/',
      replaces: true,
    });
  });
});

// Angular's start-bench-enabled.guard.spec.ts, draft-analysis-enabled.guard.spec.ts and
// player-scout-enabled.guard.spec.ts, case for case, and the same three for Role Changes' guard,
// which has no spec of its own in Angular.
describe.each([
  { name: 'roleChangesEnabledGuard', guard: roleChangesEnabledGuard, flag: 'roleChanges' },
  { name: 'startBenchEnabledGuard', guard: startBenchEnabledGuard, flag: 'startBench' },
  { name: 'draftAnalysisEnabledGuard', guard: draftAnalysisEnabledGuard, flag: 'draftAnalysis' },
  { name: 'playerScoutEnabledGuard', guard: playerScoutEnabledGuard, flag: 'playerScout' },
] as const)('$name', ({ guard, flag }) => {
  it('lets the page open where the BFF serves it', async () => {
    expect(await guard(() => Promise.resolve({ ...NO_FEATURES, [flag]: true }))).toBeNull();
  });

  it('sends a direct hit home where it is off', async () => {
    navigating(null);

    const thrown = await guard(() => Promise.resolve({ ...NO_FEATURES, [flag]: false })).catch(
      (error: unknown) => error,
    );

    expect(turnedTo(thrown)).toEqual({ to: '/', replaces: true });
  });

  it('sends home when the features cannot be read', async () => {
    navigating('PUSH');

    const thrown = await guard(() => Promise.reject(new HttpError(0, '/api/v1/features'))).catch(
      (error: unknown) => error,
    );

    expect(turnedTo(thrown)).toEqual({ to: '/', replaces: false });
  });
});
