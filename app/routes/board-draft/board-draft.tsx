import { redirect, replace } from 'react-router';
import { pendingFragment } from '../../coexistence/navigation-under-way';
import { routerUrl } from '../../shared/link/router-href';

/**
 * Where a board's one draft used to live. A board holds no draft any more, so an old link opens
 * the setup for a new draft against it — which saves nothing until it is confirmed. Angular's
 * `{ path: 'projections/:board/draft', redirectTo: 'draft/new/board/:board', pathMatch: 'full' }`
 * swaps the path alone, so the query and the fragment come along, written as its router writes
 * them; the setup's own guard then runs on the address it arrives at.
 *
 * Opened as a page, the address is replaced, as Angular's first navigation replaces it; followed
 * from another page, the setup takes the entry the link would have (as `drafts-summary.tsx` does).
 */
export function clientLoader({
  request,
  params,
}: {
  readonly request: Request;
  readonly params: { readonly board?: string };
}): never {
  const from = new URL(request.url);
  const to = new URL(from);
  to.pathname = `/draft/new/board/${encodeURIComponent(params.board ?? '')}`;
  const openedHere = from.pathname === window.location.pathname;
  // React Router's way for a loader to send the visitor on.
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  throw (openedHere ? replace : redirect)(routerUrl(to, pendingFragment()));
}

export default function BoardDraft() {
  return null;
}
