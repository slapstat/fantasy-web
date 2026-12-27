import { session } from '../../app-services';
import { HttpError } from '../../http/http-error';
import { pendingFragment } from '../../coexistence/navigation-under-way';
import { takeReturn } from '../../leagues/connect-return';
import { completeServiceYahooConnect, completeYahooConnect } from '../../leagues/league-api';
import { turnAway } from '../../session/guards';
import { routerHref, routerQuery, routerUrl } from '../../shared/link/router-href';

const MAX_LINK_CODE_LENGTH = 128;

/** What a claim came to, as the query the page it ends on is given. */
interface Outcome {
  readonly yahoo: 'connected' | 'error';
  readonly reason?: string;
}

/**
 * Angular's `landingRedirectGuard`: a signed-in visitor never sees the landing page. One who looks
 * signed out may only have lost their stored token (Safari wipes localStorage, not the BFF's
 * refresh cookie), so the answer waits for the page load's one attempt to restore the session; for
 * a visitor who really is signed out that attempt is refused and the landing page shows as before.
 *
 * Yahoo's callback comes back here too, and this is where it is claimed: see `claim` below.
 */
export async function landingRedirectGuard(request: Request): Promise<null> {
  const url = new URL(request.url);
  // Read before anything is waited for: the fragment is the navigation's, not the request's.
  const fragment = pendingFragment();
  if (!session.snapshot.get().loggedIn) {
    await session.restoreSession();
  }
  const { loggedIn, admin } = session.snapshot.get();
  const outcome = url.searchParams.get('yahoo');

  // The Yahoo callback parks the tokens and sends the browser here, with a one-time code in the
  // fragment, to claim them. Only a signed-in claim attaches them, and the BFF attaches them only
  // to the account that started the connect: a consent link sent to someone else must not connect
  // their Yahoo account to the sender's. Either way the code leaves the address bar.
  if (outcome === 'confirm') {
    if (!loggedIn) {
      return turnAway('/');
    }
    const serviceAccount = url.searchParams.get('account') === 'service';
    const startedFrom = takeReturn();
    const query = await claim(
      fragment,
      serviceAccount ? completeServiceYahooConnect : completeYahooConnect,
    );
    // A service-account connect goes back to the admin panel, which explains the outcome; a user's
    // own goes back to the page it started from. A non-admin cannot claim a service-account code:
    // the BFF answers 403, which lands as a failed claim.
    return turnAway(
      serviceAccount && admin
        ? routerHref('/admin', { query: { ...query } })
        : userDestination(startedFrom, query),
    );
  }

  if (!loggedIn) {
    return null;
  }
  // A user's own connect that Yahoo did not complete (consent declined, a slow round trip) goes
  // back to the page it started from, where the connect button is waiting, as a completed one
  // does. The admin panel never remembers a page, so its failures still fall through to below.
  const startedFrom = outcome === 'error' ? takeReturn() : null;
  const query = routerQuery(url.search).query;
  if (startedFrom) {
    return turnAway(routerPathOf(startedFrom) ?? `/home?${query}`);
  }
  // After a failed Yahoo callback the browser lands back here with ?yahoo=error&reason=…; send
  // admins back to the admin panel (where they started the connect) instead of home. Everything
  // the callback sent goes along, not a hand-picked subset: listing the params once cost us
  // Yahoo's own error code, which was the one thing worth carrying.
  if ((outcome === 'connected' || outcome === 'error') && admin) {
    return turnAway(`/admin?${query}`);
  }
  return turnAway('/home');
}

/**
 * Where a user's own connect ends: the page it started from, exactly as it was (path and query,
 * none of the callback's params added, since no page but admin reads them), or home when no page
 * was remembered (another tab, storage blocked, a connect started before this existed) or the
 * router cannot read the one that was.
 */
function userDestination(startedFrom: string | null, query: Outcome): string {
  return (startedFrom && routerPathOf(startedFrom)) || routerHref('/home', { query: { ...query } });
}

/** The path as the router writes it, or null for one Angular's `parseUrl` throws on. */
function routerPathOf(path: string): string | null {
  try {
    decodeURIComponent(path);
    const url = new URL(path, 'http://router.url');
    return routerUrl(url, url.hash);
  } catch {
    return null;
  }
}

/** The Yahoo callback's one-time link code, carried in the fragment as `link=<code>`. */
function linkCode(fragment: string): string | null {
  const code = new URLSearchParams(fragment.replace(/^#/, '')).get('link');
  return code && code.length <= MAX_LINK_CODE_LENGTH ? code : null;
}

/** Why a claim failed, as the slug the admin page explains. */
function claimFailure(error: unknown): string {
  const status = error instanceof HttpError ? error.status : 0;
  if (status === 404) {
    return 'link_expired';
  }
  if (status === 409) {
    return 'wrong_account';
  }
  return 'claim_failed';
}

async function claim(
  fragment: string,
  complete: (code: string) => Promise<unknown>,
): Promise<Outcome> {
  const code = linkCode(fragment);
  if (!code) {
    return { yahoo: 'error', reason: 'claim_failed' };
  }
  try {
    await complete(code);
    return { yahoo: 'connected' };
  } catch (error) {
    return { yahoo: 'error', reason: claimFailure(error) };
  }
}
