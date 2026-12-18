import { Component, InjectionToken, inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Route, Router } from '@angular/router';
import { leaveFor } from './leave-for';

/**
 * Loads a path of this site as a page of its own, for nginx to hand to the app that owns it. The
 * origin in front keeps the address on this site whatever the path looks like. A token so a spec
 * can stand in for the browser.
 */
export const LEAVE_FOR_REACT = new InjectionToken<(path: string, replace: boolean) => void>(
  'LEAVE_FOR_REACT',
  {
    providedIn: 'root',
    // Back to this page restores it as it was: the navigation that left was cancelled before it
    // changed anything, so there is nothing to put right.
    factory: () => (path, replace) =>
      leaveFor(location.origin + path, () => undefined, window, { replace }),
  },
);

/**
 * A document's path as the router's segments spell it: without matrix parameters (`;x=1`), which
 * the router keeps off a segment's path, and without a trailing slash, which its URL drops. Kept,
 * either would make the document at a page's own address look like another one, and the stub
 * would load that same address again, and again.
 */
export function routerPath(pathname: string): string {
  let path = pathname.replace(/;[^/]*/g, '');
  while (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return path;
}

/** Where the browser says this document was loaded, which a first navigation is for. */
export const DOCUMENT_PATH = new InjectionToken<() => string>('DOCUMENT_PATH', {
  providedIn: 'root',
  factory: () => () => routerPath(location.pathname),
});

/**
 * Whether this navigation is one to hand to React. Two are not:
 *
 * - One that keeps the address, which is this app showing a page of its own under another one's
 *   address.
 * - The first navigation of a document loaded at the page's own address. nginx gives React the
 *   pages it owns, so that document is a routing mistake (or a dev server without the front
 *   door), and loading it again would come straight back here; the not-found page answers
 *   instead, as React's catch-all answers a page it was given and has no page for
 *   (`app/routes/other-app.tsx`).
 */
const forReact: CanMatchFn = (_route, segments) => {
  const router = inject(Router);
  if (router.currentNavigation()?.extras.skipLocationChange) {
    return false;
  }
  return (
    router.navigated ||
    `/${segments.map((segment) => segment.path).join('/')}` !== inject(DOCUMENT_PATH)()
  );
};

/**
 * Leaves for React before the router commits the URL, so the history entry belongs to React's
 * document and Back returns to the Angular page the link was on. Returning false cancels the
 * navigation here, leaving this page as it was for the moment the browser takes to load the next.
 * A navigation that was to replace this page's entry replaces it.
 */
const leaveForReact: CanActivateFn = (_route, state) => {
  const replace = inject(Router).currentNavigation()?.extras.replaceUrl === true;
  inject(LEAVE_FOR_REACT)(state.url, replace);
  return false;
};

/** Never shown: the guard leaves before the router activates it. */
@Component({ template: '' })
class ServedByReactComponent {}

/**
 * A page React serves now (`route-owners.json`, docs/REACT-MIGRATION.md), standing in
 * `app.routes.ts` for the route it replaced: a link to it from an Angular page loads it as a page
 * of its own, query and fragment kept. Its `path` is the route's `path` in `app.routes.ts`.
 */
export function servedByReact(path: string): Route {
  return {
    path,
    pathMatch: 'full',
    canMatch: [forReact],
    canActivate: [leaveForReact],
    component: ServedByReactComponent,
  };
}

/** Whether this route is a `servedByReact` stand-in (route-owners.spec.ts checks they match). */
export function isServedByReact(route: Route): boolean {
  return route.component === ServedByReactComponent;
}
