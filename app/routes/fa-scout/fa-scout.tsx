import { redirect, replace } from 'react-router';
import { pendingFragment } from '../../coexistence/navigation-under-way';
import { routerUrl } from '../../shared/link/router-href';

/**
 * The page Player Scout replaced: a bookmark to FA Scout, or a link in an old thread, still lands
 * on it. Angular's `{ path: 'fa-scout', redirectTo: 'player-scout', pathMatch: 'full' }`, a
 * relative redirect, swaps the path alone, so the query and the fragment come along, written as
 * its router writes them; /player-scout's own guards then run on the address it arrives at.
 *
 * Opened as a page, the address is replaced, as Angular's first navigation replaces it, so Back
 * from Player Scout does not come here to be sent on again; followed from another page, Player
 * Scout takes the entry the link would have (as `to-premium.ts` does for the old payment pages).
 */
export function clientLoader({ request }: { readonly request: Request }): never {
  const from = new URL(request.url);
  const to = new URL(from);
  to.pathname = '/player-scout';
  const openedHere = from.pathname === window.location.pathname;
  // React Router's way for a loader to send the visitor on.
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  throw (openedHere ? replace : redirect)(routerUrl(to, pendingFragment()));
}

export default function FaScout() {
  return null;
}
