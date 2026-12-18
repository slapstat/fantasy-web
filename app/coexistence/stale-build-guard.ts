import {
  isStaleBuildError,
  NAVIGATION_FAILED_MESSAGE,
  RELOADED_KEY,
  STALE_BUILD_FAILED_MESSAGE,
} from '../../src/app/shared/stale-build';
import type { NavigatingRouter } from './navigation-under-way';

/** A route module as React Router keeps it: whatever the module exports. */
export type RouteModule = Record<string, unknown>;

export interface GuardOptions {
  /** The route modules' addresses, from React Router's manifest. */
  readonly modules: Readonly<Record<string, { module: string } | undefined>>;
  /** Loads a module, which in the browser is a native dynamic import. */
  load(url: string): Promise<RouteModule>;
  /** The tab's sessionStorage, where the one reload is recorded, or null where it is refused. */
  storage(): Storage | null;
  reload(): void;
  /** In development a failure is a compile error, which Vite's overlay should show as it is. */
  readonly rethrow: boolean;
  /** React Router's router, once `HydratedRouter` has made it. */
  router(): NavigatingRouter | undefined;
  /** Tells the reader a navigation failed, as a toast, and reports the error with it. */
  tell(message: string, error: unknown): void;
}

/**
 * Angular's navigation error handler (`shared/navigation-error.ts`) for React Router.
 *
 * **A stale build.** Every route is loaded on demand, so a tab open across a deploy asks for route
 * modules that no longer exist. React Router reloads by itself when one fails to load, but on every
 * failure, with nothing to stop a broken build or a deploy still under way from reloading forever.
 * The rule here is Angular's: a stale module reloads the tab once, marked by `RELOADED_KEY` (which
 * the next navigation that works clears, and Sentry's `beforeSend` reads to drop the error).
 *
 * **Any other failure**, or a stale module after the reload, is told and turned back, as Angular's
 * router does with a navigation that fails: a toast says the page could not be opened (or loaded,
 * for a stale module), and the address and the page stay where they were. The next navigation to
 * the route tries its module again. A route's loader that throws (anything but the redirect or the
 * 404 React Router reads from it) is turned back the same way. Only the document's first page has
 * nowhere to stay: that failure goes to the root's error boundary, as Angular too can only show
 * its message over an empty page.
 *
 * React Router has no hook for either, so the guard sits in the one place every route module
 * passes: the cache of loaded modules `HydratedRouter` takes from `window.__reactRouterRouteModules`.
 * Its loader asks whether a route is in the cache (`route.id in cache`) and, if so, awaits the
 * cache's entry (`loadRouteModule` in react-router 8.5). So the guard answers yes for a module that
 * is not loaded yet and hands back its own load of it. Every other read of the cache sees only the
 * modules that have loaded, as it would without the guard: a yes that no read follows lapses at the
 * end of the task that asked. React Router keeps the promise of a route's module for good, so a
 * failed load is never handed back: the promise waits, and the guard settles it with the module
 * once a later navigation's try loads it. Each module's `clientLoader` is wrapped as it enters the
 * cache, the modules of the first page included. The spec pins the loader's shape, so an upgrade
 * that changes it fails there before it ships.
 */
export function guardRouteModules(
  cache: Record<string, RouteModule>,
  options: GuardOptions,
): Record<string, RouteModule> {
  /** Routes whose `in` has just been answered yes, for the read that follows it. */
  const asked = new Set<string>();
  /** The navigation last turned back. */
  let turnedBack: object | undefined;

  /** Whether a failure reloads the tab, Angular's one reload for a stale build. */
  function reloads(error: unknown): boolean {
    if (options.rethrow || !isStaleBuildError(error)) {
      return false;
    }
    const storage = options.storage();
    if (!storage || storage.getItem(RELOADED_KEY)) {
      return false;
    }
    storage.setItem(RELOADED_KEY, '1');
    options.reload();
    return true;
  }

  /** The router while a page is up, which a failed navigation can be turned back on. */
  function pageUp(): NavigatingRouter | undefined {
    if (options.rethrow) {
      return undefined;
    }
    const router = options.router();
    return router?.state.initialized ? router : undefined;
  }

  /**
   * Says the navigation failed and takes its place with one to the page still shown: Angular's
   * `canceledNavigationResolution: 'replace'` puts the shown page's address back in the current
   * history entry, which also undoes a Back or Forward the browser has already moved.
   */
  function turnBack(router: NavigatingRouter, error: unknown): void {
    // A navigation whose page and layout both fail is one failure, as it is to Angular.
    const failed = router.state.navigation.location;
    if (failed && failed === turnedBack) {
      return;
    }
    turnedBack = failed;
    options.tell(
      isStaleBuildError(error) ? STALE_BUILD_FAILED_MESSAGE : NAVIGATION_FAILED_MESSAGE,
      error,
    );
    const { pathname, search, hash, state } = router.state.location;
    // After the failed navigation's own step, which this one interrupts.
    setTimeout(() => void router.navigate({ pathname, search, hash }, { replace: true, state }));
  }

  function keep(id: string, module: RouteModule): RouteModule {
    const kept = withGuardedLoader(module);
    cache[id] = kept;
    return kept;
  }

  /** The module with its `clientLoader` turning a failure back rather than failing the page. */
  function withGuardedLoader(module: RouteModule): RouteModule {
    const loader = module['clientLoader'];
    if (typeof loader !== 'function') {
      return module;
    }
    const guarded = async (...args: unknown[]): Promise<unknown> => {
      try {
        return await (loader as (...args: unknown[]) => unknown)(...args);
      } catch (error) {
        const router = pageUp();
        if (!router || isRouterAnswer(error)) {
          throw error;
        }
        turnBack(router, error);
        return new Promise<never>(() => undefined);
      }
    };
    // React Router reads whether the loader runs on the first page from the function itself.
    Object.assign(guarded, loader);
    return { ...module, clientLoader: guarded };
  }

  /** Waits for a later navigation to the route whose module failed, and tries it again then. */
  function loadOnReturn(id: string, url: string, router: NavigatingRouter): Promise<RouteModule> {
    return new Promise((resolve) => {
      let tried = router.state.navigation.location;
      let trying = false;
      const stop = router.subscribe(({ navigation }) => {
        if (
          trying ||
          !navigation.location ||
          navigation.location === tried ||
          !navigation.matches?.some((match) => match.route.id === id)
        ) {
          return;
        }
        tried = navigation.location;
        trying = true;
        options.load(url).then(
          (module) => {
            stop();
            resolve(keep(id, module));
          },
          (error: unknown) => {
            trying = false;
            if (!reloads(error)) {
              turnBack(router, error);
            }
          },
        );
      });
    });
  }

  async function guardedLoad(id: string, url: string): Promise<RouteModule> {
    try {
      return keep(id, await options.load(url));
    } catch (error) {
      if (reloads(error)) {
        // The navigation never ends here: the tab is loading the build that replaced this one.
        return new Promise<never>(() => undefined);
      }
      const router = pageUp();
      if (!router) {
        throw error;
      }
      turnBack(router, error);
      return loadOnReturn(id, url, router);
    }
  }

  for (const [id, module] of Object.entries(cache)) {
    cache[id] = withGuardedLoader(module);
  }

  return new Proxy(cache, {
    has(target, key) {
      if (Reflect.has(target, key)) {
        return true;
      }
      if (typeof key === 'string' && options.modules[key]) {
        asked.add(key);
        // The loader reads at once; any later plain read must see the cache as it is.
        queueMicrotask(() => asked.delete(key));
        return true;
      }
      return false;
    },
    get(target, key, receiver) {
      if (typeof key === 'string' && asked.delete(key)) {
        const url = options.modules[key]?.module;
        if (url) {
          return guardedLoad(key, url);
        }
      }
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
}

/**
 * What a loader throws for React Router to act on rather than as a failure: a redirect or another
 * `Response`, or `data(…, { status })` (the catch-all's 404). React Router's own tests, in kind.
 */
function isRouterAnswer(error: unknown): boolean {
  if (error instanceof Response) {
    return true;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { type?: unknown }).type === 'DataWithResponseInit'
  );
}
