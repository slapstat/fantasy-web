import { redirect, replace } from 'react-router';

/**
 * The refund policy was a page of its own and is now a section of the terms. The address stays,
 * for links already out there; nginx answers it with a 301 too, for readers that run no scripts.
 * As Angular's `toRefundTerms` does, the query is dropped and the section is the fragment.
 *
 * Opened as a page (`/refunds/`, which the 301 does not match, comes to React's SPA page), the
 * address is replaced, as Angular's redirect replaces it: pushing the terms after it would leave
 * an entry that Back returns to and that sends the reader forward again. Followed from another
 * page, the terms take the entry the link would have.
 */
export function clientLoader({ request }: { readonly request: Request }) {
  const openedHere = new URL(request.url).pathname === window.location.pathname;
  // React Router's way for a loader to send the visitor on.
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  throw (openedHere ? replace : redirect)('/terms#refunds');
}

export default function Refunds() {
  return null;
}
