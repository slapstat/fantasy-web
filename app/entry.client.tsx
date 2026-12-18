import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';
import { features, session } from './app-services';
import { guardRouteModules, type RouteModule } from './coexistence/stale-build-guard';
import { reportRouteError } from './reporting/route-errors';
import { startReporting } from './reporting/reporting';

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
});

// What Angular's app initializers start, in the same order and as unwaited: the page load's one
// attempt to restore a session from the refresh cookie, then Sentry and PostHog. The runtime
// flags are read once per page load, as Angular's root component asks for them.
void session.restoreSession();
startReporting();
void features.load();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter onError={reportRouteError} />
    </StrictMode>,
  );
});
