import { redirect, replace } from 'react-router';
import { buildFlags } from '../features/build-flags';
import { peekPendingProjection } from '../../src/app/services/pending-projection';
import { api, session } from '../app-services';
import type { Features } from '../features/features';
import { unwrap } from '../http/http-error';
import { pendingFragment, replacesEntry } from '../coexistence/navigation-under-way';
import { routerHref, routerUrl } from '../shared/link/router-href';

/**
 * Angular's route guards as client loaders: each lets the navigation through by returning, and
 * turns it away by throwing a redirect, before the page is drawn. Unlike Angular's guard, which
 * runs before the route's component is fetched, it runs once the page's chunk has loaded, the
 * loader being in it (`splitRouteModules: false`, react-router.config.ts). A redirect replaces the
 * history entry exactly where Angular's router
 * replaces it (the document's first navigation, Back and Forward, a replacing navigation), and
 * adds one after a link, as its does (`e2e/characterization/session.e2e.ts` pins both).
 */
export function turnAway(to: string): never {
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  throw replacesEntry() ? replace(to) : redirect(to);
}

/**
 * Angular's `adminGuard`: an admin goes through, anyone else to `/projections`. It reads the
 * session's admin flag as stored, without waiting for a session to be restored from the refresh
 * cookie, as Angular's does (docs/REACT-MIGRATION.md, "Quirks kept for parity"): a signed-out
 * visitor goes to `/projections`, whose own guard then sends them on to sign in.
 */
export function adminGuard(): null {
  if (!session.snapshot.get().admin) {
    turnAway('/projections');
  }
  return null;
}

/**
 * Angular's `authGuard`: a signed-in reader goes through; anyone else, once the page load's one
 * attempt to restore a session from the refresh cookie has answered, to `/login` with the page
 * they were after as `returnUrl`, written as Angular's router writes it. The comment on Angular's
 * says why the whole address rides along, and why it waits.
 */
export async function authGuard(request: Request): Promise<null> {
  if (session.snapshot.get().loggedIn) {
    return null;
  }
  await session.restoreSession();
  if (session.snapshot.get().loggedIn) {
    return null;
  }
  const returnUrl = routerUrl(new URL(request.url), pendingFragment());
  return turnAway(routerHref('/login', { query: { returnUrl } }));
}

/**
 * Angular's `demoRedemptionGuard`: a reader with landing-demo work waiting goes to the
 * projections list, which saves it and opens it; everyone else goes through. Its comment says why.
 */
export function demoRedemptionGuard(peek = peekPendingProjection): null {
  if (peek()) {
    turnAway('/projections');
  }
  return null;
}

/**
 * Angular's `whosHotEnabledGuard`: while the build leaves Who's Hot off, its address leads home
 * rather than to a page the menu does not offer.
 */
export function whosHotEnabledGuard(enabled: boolean = buildFlags.whosHotEnabled): null {
  if (!enabled) {
    turnAway('/');
  }
  return null;
}

/** What GET /api/v1/features answers, asked afresh. */
function readFeatures(): Promise<Features> {
  return unwrap(api.GET('/api/v1/features'));
}

/**
 * Angular's guards for the pages the BFF switches on and off (`roleChangesEnabledGuard`,
 * `startBenchEnabledGuard`, `draftAnalysisEnabledGuard`, `playerScoutEnabledGuard`): the page opens where the BFF says it
 * serves it, and its address leads home where it does not, or where the answer cannot be read.
 * Asked of the BFF on each navigation, as Angular's are, rather than read off the `features`
 * store, whose answer may not have landed yet on a first navigation and is read once per page
 * load: a failed read there would turn the page away until the next load.
 */
async function servedByTheBff(
  flag: 'roleChanges' | 'startBench' | 'draftAnalysis' | 'playerScout',
  read: () => Promise<Features>,
): Promise<null> {
  let served = false;
  try {
    served = (await read())[flag];
  } catch {
    // A failed read sends home too, as Angular's `catchError` does.
  }
  if (!served) {
    turnAway('/');
  }
  return null;
}

/** Angular's `roleChangesEnabledGuard`: Role Changes, where the BFF's ROLE_CHANGES_ENABLED says. */
export function roleChangesEnabledGuard(read = readFeatures): Promise<null> {
  return servedByTheBff('roleChanges', read);
}

/** Angular's `startBenchEnabledGuard`: Start/Bench, where the BFF's START_BENCH_ENABLED says. */
export function startBenchEnabledGuard(read = readFeatures): Promise<null> {
  return servedByTheBff('startBench', read);
}

/** Angular's `draftAnalysisEnabledGuard`: Draft Analysis, where DRAFT_ANALYSIS_ENABLED says. */
export function draftAnalysisEnabledGuard(read = readFeatures): Promise<null> {
  return servedByTheBff('draftAnalysis', read);
}

/**
 * Angular's `playerScoutEnabledGuard`: Player Scout, where the BFF says it serves it
 * (PLAYER_SCOUT_ENABLED and the AI projection).
 */
export function playerScoutEnabledGuard(read = readFeatures): Promise<null> {
  return servedByTheBff('playerScout', read);
}
