import { redirect, replace } from 'react-router';
import { pendingFragment } from '../../coexistence/navigation-under-way';
import { routerUrl } from '../../shared/link/router-href';

/**
 * A draft's summary, which had an address of its own until the power rankings took its place: a
 * link saved to it opens the draft. Angular's `{ path: 'drafts/:id/summary', redirectTo:
 * 'drafts/:id' }` swaps the path alone, so the query and the fragment come along, written as its
 * router writes them; the draft's own guard then runs on the address it arrives at.
 *
 * Opened as a page, the address is replaced, as Angular's first navigation replaces it; followed
 * from another page, the draft takes the entry the link would have (as `fa-scout.tsx` does).
 */
export function clientLoader({ request }: { readonly request: Request }): never {
  const from = new URL(request.url);
  const to = new URL(from);
  to.pathname = from.pathname.replace(/\/summary\/?$/, '');
  const openedHere = from.pathname === window.location.pathname;
  // React Router's way for a loader to send the visitor on.
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  throw (openedHere ? replace : redirect)(routerUrl(to, pendingFragment()));
}

export default function DraftsSummary() {
  return null;
}
