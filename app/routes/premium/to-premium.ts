import { redirect, replace } from 'react-router';
import { routerUrl } from '../../shared/link/router-href';

/**
 * The old payment addresses, /pricing and /account, both land on /premium with whatever they were
 * carrying: Angular's `toPremium` (`app.routes.ts`). The query string has to come with them:
 * `?checkout=success` is what tells the page it is the welcome after a payment, and a redirect
 * that dropped it would greet a new subscriber as a visitor. It comes written as Angular's router
 * writes it, and the fragment does not come, as Angular's redirect leaves it behind. nginx answers
 * both addresses with a 301 too, for readers that run no scripts.
 *
 * Opened as a page (`/pricing/`, which the 301 does not match, comes to React's SPA page), the
 * address is replaced, as Angular's redirect replaces it: pushing /premium after it would leave an
 * entry that Back returns to and that sends the reader forward again. Followed from another page,
 * /premium takes the entry the link would have.
 */
export function toPremium({ request }: { readonly request: Request }): never {
  const from = new URL(request.url);
  const to = new URL(from);
  to.pathname = '/premium';
  const openedHere = from.pathname === window.location.pathname;
  // React Router's way for a loader to send the visitor on.
  // eslint-disable-next-line @typescript-eslint/only-throw-error
  throw (openedHere ? replace : redirect)(routerUrl(to, ''));
}
