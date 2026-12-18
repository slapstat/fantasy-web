import { isStaleBuildError, RELOADED_KEY } from '../../src/app/shared/stale-build';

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
}

/**
 * Angular's stale-build recovery (`shared/navigation-error.ts`) for React Router. Every route is
 * loaded on demand, so a tab open across a deploy asks for route modules that no longer exist.
 * React Router reloads by itself when one fails to load, but on every failure, with nothing to
 * stop a broken build or a deploy still under way from reloading forever. The rule here is
 * Angular's: a stale module reloads the tab once, marked by `RELOADED_KEY` (which the next
 * navigation that works clears, and Sentry's `beforeSend` reads to drop the error); a second one,
 * or a failure that is no stale module, goes to the root's error boundary.
 *
 * React Router has no hook for this, so the guard sits in the one place every route module passes:
 * the cache of loaded modules `HydratedRouter` takes from `window.__reactRouterRouteModules`. Its
 * loader asks whether a route is in the cache (`route.id in cache`) and, if so, awaits the cache's
 * entry (`loadRouteModule` in react-router 8.5). So the guard answers yes for a module that is not
 * loaded yet and hands back its own load of it. Every other read of the cache sees only the
 * modules that have loaded, as it would without the guard: a yes that no read follows lapses at
 * the end of the task that asked. The spec pins the loader's shape, so an upgrade that changes it
 * fails there before it ships.
 */
export function guardRouteModules(
  cache: Record<string, RouteModule>,
  options: GuardOptions,
): Record<string, RouteModule> {
  /** Routes whose `in` has just been answered yes, for the read that follows it. */
  const asked = new Set<string>();

  async function guardedLoad(id: string, url: string): Promise<RouteModule> {
    try {
      const module = await options.load(url);
      cache[id] = module;
      return module;
    } catch (error) {
      if (!options.rethrow && isStaleBuildError(error)) {
        const storage = options.storage();
        if (storage && !storage.getItem(RELOADED_KEY)) {
          storage.setItem(RELOADED_KEY, '1');
          options.reload();
          // The navigation never ends here: the tab is loading the build that replaced this one.
          return new Promise<never>(() => undefined);
        }
      }
      throw error;
    }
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
