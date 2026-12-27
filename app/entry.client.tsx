import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';
import { features, session } from './app-services';
import { claimHandBack } from './leagues/connect-return';
import { dataRouter } from './coexistence/navigation-under-way';
import { guardRouteModules, type RouteModule } from './coexistence/stale-build-guard';
import { reportRouteError } from './reporting/route-errors';
import { startReporting } from './reporting/reporting';
import { notifications } from './shared/toast/notifications';

/** What React Router's build leaves on `window` for its own client, as far as this file reads it. */
interface RouterGlobals {
  __reactRouterManifest: { routes: Record<string, { module: string } | undefined> };
  __reactRouterRouteModules: Record<string, RouteModule>;
}

const globals = window as unknown as RouterGlobals;

globals.__reactRouterRouteModules = guardRouteModules(globals.__reactRouterRouteModules, {
  modules: globals.__reactRouterManifest.routes,
  load: (url) => import(/* @vite-ignore */ url) as Promise<RouteModule>,
  storage: () => {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  },
  reload: () => window.location.reload(),
  rethrow: import.meta.hot !== undefined,
  router: dataRouter,
  // The toast's sentence is all a report would otherwise carry, so the cause goes with it, as
  // Angular's handler sends it.
  tell: (message, error) =>
    notifications.error(message, { cause: error instanceof Error ? error.message : String(error) }),
});

// What Angular's app initializers start, in the same order and as unwaited: the page load's one
// attempt to restore a session from the refresh cookie, then Sentry and PostHog. The runtime
// flags are read once per page load, as Angular's root component asks for them.
void session.restoreSession();
startReporting();
void features.load();
// A page Angular's landing page handed back on a return from Yahoo, should `/` be given back to
// Angular, carried over this page load for a few seconds: held from here on, as the carried toasts are (`notifications.ts`).
claimHandBack();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter onError={reportRouteError} />
    </StrictMode>,
  );
});
