// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjectionData } from '../../src/app/api/models/projection-data';
import { session } from '../app-services';
import { authGuard, demoRedemptionGuard } from './guards';
import { SIGNED_OUT } from './session-store';

// Angular's auth.guard.spec.ts and demo-redemption.guard.spec.ts, case for case. A guard that
// lets the navigation through returns; one that turns it away throws the redirect, a Response
// whose Location is where it sends the reader.

/** Where a thrown redirect sends the reader; null when the guard let the navigation through. */
async function outcome(run: () => unknown): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (thrown) {
    if (thrown instanceof Response) {
      return thrown.headers.get('Location');
    }
    throw thrown;
  }
}

/** A browser whose router has drawn its first page and is following a link (`PUSH`). */
function browserFollowingALink() {
  vi.stubGlobal('window', {
    location: { hash: '' },
    __reactRouterDataRouter: {
      state: { initialized: true, navigation: { historyAction: 'PUSH' } },
    },
  });
}

describe('authGuard', () => {
  afterEach(() => {
    session.snapshot.set(SIGNED_OUT);
    vi.unstubAllGlobals();
  });

  /**
   * `restored` is whether the page load's attempt to restore the session from the refresh cookie
   * finds one; it only matters to a visitor who starts out signed out.
   */
  function runGuard(isLoggedIn: boolean, url = '/projections/abc123/draft', restored = false) {
    browserFollowingALink();
    session.snapshot.set({ ...SIGNED_OUT, loggedIn: isLoggedIn });
    let finishRestore!: () => void;
    const restoreSession = vi.spyOn(session, 'restoreSession').mockReturnValue(
      new Promise<void>((resolve) => {
        finishRestore = () => {
          if (restored) {
            session.snapshot.set({ ...SIGNED_OUT, loggedIn: true });
          }
          resolve();
        };
      }),
    );
    const result = outcome(() => authGuard(new Request('http://localhost' + url)));
    return { result, restoreSession, finish: () => (finishRestore(), result) };
  }

  it('lets a signed-in visitor through without waiting on anything', async () => {
    const run = runGuard(true);

    expect(await run.result).toBeNull();
    expect(run.restoreSession).not.toHaveBeenCalled();
  });

  /**
   * A guarded URL is one they typed, bookmarked or followed a link to. Sending them to the form
   * without it used to land everyone on their projections list, whatever they had asked for.
   */
  it('sends a signed-out visitor to sign in, with the page they wanted', async () => {
    const run = runGuard(false);

    expect(await run.finish()).toEqual('/login?returnUrl=%2Fprojections%2Fabc123%2Fdraft');
  });

  it('keeps the query string on the page they wanted', async () => {
    const run = runGuard(false, '/whos-hot?range=10');

    expect(await run.finish()).toEqual('/login?returnUrl=%2Fwhos-hot%3Frange%3D10');
  });

  /**
   * Safari wipes localStorage after seven days without a visit, but not the BFF's refresh cookie.
   * Deciding before the restore had answered sent every weekly visitor to the form.
   */
  it('waits for the session to be restored before deciding', async () => {
    const run = runGuard(false, '/draft', true);

    expect(await run.finish()).toBeNull();
  });
});

describe('demoRedemptionGuard', () => {
  afterEach(() => vi.unstubAllGlobals());

  const runGuard = (pending: ProjectionData | null) => {
    browserFollowingALink();
    return outcome(() => demoRedemptionGuard(() => pending));
  };

  it('lets a user with nothing waiting reach home', async () => {
    expect(await runGuard(null)).toBeNull();
  });

  it('sends a user with demo work waiting to the list that saves it', async () => {
    const pending = { settings: {} } as unknown as ProjectionData;
    expect(await runGuard(pending)).toEqual('/projections');
  });
});
