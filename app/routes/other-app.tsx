import { data } from 'react-router';
import { leaveFor } from '../../src/app/shared/leave-for';
import { isReactRoute } from '../../src/app/shared/route-owners';
import { tabStorage } from '../../src/app/services/notifications';
import { pendingFragment, replacesEntry } from '../coexistence/navigation-under-way';
import { notifications } from '../shared/toast/notifications';
import type { Route } from './+types/other-app';

/**
 * A URL React has no page for. While Angular still serves pages, a link or a redirect from a React
 * page to one of them lands here, and the browser loads it as a page of its own for nginx to hand
 * to Angular. That happens in the loader, before the router puts the URL in the history: a load
 * after it would leave that entry with React's document, and Back would hand React's URL to
 * Angular's router.
 */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  const url = new URL(request.url);
  // A URL nginx gave React, or the one this document was loaded for, cannot be loaded again
  // without coming straight back here.
  if (isReactRoute(url.pathname) || url.pathname === window.location.pathname) {
    // React Router's own way for a loader to answer with a status, which its boundary reads.
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw data(null, { status: 404 });
  }
  // The origin in front keeps the address on this site whatever the path looks like: React Router
  // makes `/.//host/x` the path `//host/x`, which on its own the browser reads as another host.
  // The navigation that brought the router here never ends, so a document the browser restores
  // from its back/forward cache would still be waiting on it: that one starts afresh instead.
  // A navigation that was to take the current entry's place (a guard turning the document's first
  // page away, as Angular's do) takes it with the page load too, so Back skips the page left.
  // The toasts on screen go along, as a navigation within one app keeps them.
  notifications.carryOver(tabStorage());
  leaveFor(
    window.location.origin + url.pathname + url.search + pendingFragment(),
    () => window.location.reload(),
    window,
    { replace: replacesEntry() },
  );
  return new Promise<never>(() => undefined);
}

export default function OtherApp() {
  return null;
}
