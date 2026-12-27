import { Component, DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Route, Router } from '@angular/router';
import { NotificationService } from '../services/notification.service';
import { YahooConnectReturnService } from '../services/yahoo-connect-return.service';
import { FINISH_BEFORE_LEAVING_MS, leaveFor } from './leave-for';

export { FINISH_BEFORE_LEAVING_MS };

/**
 * Loads a path of this site as a page of its own, for nginx to hand to the app that owns it. The
 * origin in front keeps the address on this site whatever the path looks like. A token so a spec
 * can stand in for the browser.
 *
 * A navigation that carries a state for the page it opens (`router.navigate(…, { state })`, the
 * editor's rename after a copy) has the entry added with that state on it, where React Router reads
 * a location's state (`history.state.usr`), and the document reloaded there: a page load starts
 * the entry afresh, with none.
 */
export const LEAVE_FOR_REACT = new InjectionToken<
  (path: string, replace: boolean, state?: Record<string, unknown>) => void
>('LEAVE_FOR_REACT', {
  providedIn: 'root',
  factory: () => (path, replace, state) => {
    if (state) {
      const entry = { usr: state };
      if (replace) {
        history.replaceState(entry, '', location.origin + path);
      } else {
        history.pushState(entry, '', location.origin + path);
      }
      location.reload();
      return;
    }
    // Back to this page restores it as it was: the navigation that left was cancelled before it
    // changed anything, so there is nothing to put right.
    leaveFor(location.origin + path, () => undefined, window, { replace });
  },
});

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
 *   (`app/coexistence/leave-for-angular.ts`).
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
 * What the page on screen must finish before the tab loads a page React serves. That is a page
 * load, which ends this app without destroying a component: a destroy hook that sends what is
 * still unsaved (the editor's) never runs, and a request still on its way is cut off with the
 * page.
 */
@Injectable({ providedIn: 'root' })
export class BeforeLeavingForReact {
  private readonly finishers = new Set<() => Promise<unknown>>();

  /** Has `finish` run, and waited for, before every move to React until `destroyRef` ends it. */
  add(finish: () => Promise<unknown>, destroyRef: DestroyRef): void {
    this.finishers.add(finish);
    destroyRef.onDestroy(() => this.finishers.delete(finish));
  }

  /**
   * Settles once every page has finished, failed included, or after
   * {@link FINISH_BEFORE_LEAVING_MS}; null when no page has anything to finish, so the move
   * leaves at once.
   */
  finish(): Promise<void> | null {
    if (this.finishers.size === 0) {
      return null;
    }
    const finished = Promise.allSettled([...this.finishers].map(async (finish) => finish()));
    return Promise.race([
      finished,
      new Promise((givenUp) => setTimeout(givenUp, FINISH_BEFORE_LEAVING_MS)),
    ]).then(() => undefined);
  }
}

/**
 * Leaves for React before the router commits the URL, so the history entry belongs to React's
 * document and Back returns to the Angular page the link was on. Returning false cancels the
 * navigation here, leaving this page as it was for the moment the browser takes to load the next.
 * A navigation that was to replace this page's entry replaces it.
 *
 * The page on screen finishes first (`BeforeLeavingForReact`), and a navigation the user has
 * taken elsewhere in the meantime leaves nothing behind. The toasts on screen go along, as a
 * navigation within the app keeps them: the editor that cannot find a board says so on its way
 * to the list. So does the page a Yahoo connect came back to, which opens its import dialog
 * again (Who's Hot), and the state the navigation hands the page it opens.
 */
const leaveForReact: CanActivateFn = (_route, state) => {
  const router = inject(Router);
  const navigation = router.currentNavigation();
  const replace = navigation?.extras.replaceUrl === true;
  const leave = inject(LEAVE_FOR_REACT);
  const notifications = inject(NotificationService);
  const connectReturn = inject(YahooConnectReturnService);
  const go = (): false => {
    if (router.currentNavigation() === navigation) {
      notifications.carryOver();
      connectReturn.carryOver();
      const carried = navigation?.extras.state;
      if (carried && Object.keys(carried).length) {
        leave(state.url, replace, carried);
      } else {
        leave(state.url, replace);
      }
    }
    return false;
  };
  const finishing = inject(BeforeLeavingForReact).finish();
  return finishing ? finishing.then(go) : go();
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
