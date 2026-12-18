import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  NAVIGATION_FAILED_MESSAGE,
  RELOADED_KEY,
  STALE_BUILD_FAILED_MESSAGE,
} from '../../src/app/shared/stale-build';
import type { NavigatingRouter, NavigatingRouterState } from './navigation-under-way';
import { type GuardOptions, guardRouteModules, type RouteModule } from './stale-build-guard';

/** What Chromium says when a module file a deploy removed is asked for. */
const STALE = new TypeError(
  'Failed to fetch dynamically imported module: /react-assets/other-app-x1.js',
);

const PAGE: RouteModule = { default: 'the page' };
const ROUTE = { id: 'routes/other-app', module: '/react-assets/other-app-x1.js' };

/**
 * React Router's own `loadRouteModule` (react-router 8.5, `lib/dom/ssr/routeModules.js`), the one
 * reader the guard answers: asked whether a route is in the cache, it returns the cache's entry,
 * which an async function awaits. The first spec pins the installed source to this shape.
 */
async function loadRouteModule(
  route: { id: string; module: string },
  cache: Record<string, RouteModule>,
): Promise<RouteModule> {
  if (route.id in cache) return cache[route.id];
  return Promise.reject(new Error('React Router would import the module itself here'));
}

/** The guard over a cache holding only the root, as a document finds it. */
function guard(options: Partial<GuardOptions> = {}, cache: Record<string, RouteModule> = {}) {
  cache['root'] ??= { default: 'the root' };
  const storage = tabStorage();
  const reload = vi.fn();
  const tell = vi.fn<GuardOptions['tell']>();
  const guarded = guardRouteModules(cache, {
    modules: { root: { module: '/react-assets/root.js' }, [ROUTE.id]: { module: ROUTE.module } },
    load: () => Promise.resolve(PAGE),
    storage: () => storage,
    reload,
    rethrow: false,
    router: () => undefined,
    tell,
    ...options,
  });
  return { cache, guarded, storage, reload, tell };
}

/**
 * React Router's router showing `/privacy?a=1#x`, as far as the guard reads it; `initialized` is
 * false while the document's first navigation is under way.
 */
function routerOnAPage(initialized = true) {
  const listeners = new Set<(state: NavigatingRouterState) => void>();
  const router = {
    state: {
      initialized,
      location: { pathname: '/privacy', search: '?a=1', hash: '#x', state: { kept: true } },
      navigation: {},
    } as NavigatingRouterState,
    subscribe(listener: (state: NavigatingRouterState) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    navigate: vi.fn<NavigatingRouter['navigate']>(() => Promise.resolve()),
    /** A navigation to the route `id` starts, as React Router's state shows one. */
    navigateTo(id: string) {
      router.state = {
        ...router.state,
        navigation: { historyAction: 'PUSH', location: { hash: '' }, matches: [{ route: { id } }] },
      };
      listeners.forEach((listener) => listener(router.state));
    },
  };
  return router;
}

/** A tab's sessionStorage, as far as the guard uses it. */
function tabStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  } as Storage;
}

/**
 * Whether a promise has settled by the time everything already queued has run, the task a
 * turned-back navigation is queued in included.
 */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  promise.then(
    () => (done = true),
    () => (done = true),
  );
  await new Promise((resolve) => setTimeout(resolve));
  await new Promise((resolve) => setTimeout(resolve));
  return done;
}

const reactRouterBuild = (...path: string[]) => {
  const require = createRequire(import.meta.url);
  return join(dirname(require.resolve('react-router/package.json')), 'dist', ...path);
};

describe('the stale-build guard', () => {
  it('sits where the installed React Router still loads every route module', () => {
    for (const build of ['production', 'development']) {
      const source = readFileSync(
        reactRouterBuild(build, 'lib', 'dom', 'ssr', 'routeModules.js'),
        'utf8',
      );
      // An upgrade that changes this line changes what the guard relies on: read the guard's
      // comment, and the loader, before taking it.
      expect(source).toContain(
        'if (route.id in routeModulesCache) return routeModulesCache[route.id];',
      );
    }
  });

  // A yes answered to any other `in` would hand that reader a load instead of the cache's entry.
  it('is asked `in` by that loader alone', () => {
    const lib = reactRouterBuild('production');
    const askers = readdirSync(lib, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.js'))
      .filter((file) => /\bin routeModules/.test(readFileSync(join(lib, file), 'utf8')));

    expect(askers.map((file) => file.replaceAll('\\', '/'))).toEqual([
      'lib/dom/ssr/routeModules.js',
    ]);
  });

  // entry.client.tsx replaces the cache on `window` before the router is created from it.
  it('is in the cache the router is created from', () => {
    for (const build of ['production', 'development']) {
      const source = readFileSync(
        reactRouterBuild(build, 'lib', 'dom-export', 'hydrated-router.js'),
        'utf8',
      );
      expect(source).toContain('routeModules: window.__reactRouterRouteModules,');
    }
  });

  it('hands the loader a module it has not loaded yet, and keeps it', async () => {
    const { cache, guarded } = guard();

    expect(await loadRouteModule(ROUTE, guarded)).toBe(PAGE);
    expect(cache[ROUTE.id]).toBe(PAGE);
  });

  it('lets a yes that no read followed lapse, so a later read sees the cache as it is', async () => {
    const { guarded } = guard();

    expect(ROUTE.id in guarded).toBe(true);
    await Promise.resolve();

    expect(guarded[ROUTE.id]).toBeUndefined();
  });

  it('answers no for a route the manifest does not have', () => {
    const { guarded } = guard();

    expect('routes/unknown' in guarded).toBe(false);
  });

  it('reloads the tab once for a module a deploy removed, and never ends the navigation', async () => {
    const { guarded, storage, reload } = guard({ load: () => Promise.reject(STALE) });

    const loading = loadRouteModule(ROUTE, guarded);

    expect(await settled(loading)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(RELOADED_KEY)).not.toBeNull();
  });

  // A build that is broken, or a reload that landed mid-deploy, must not reload forever.
  it("does not reload a second time: the first page's failure goes to the error boundary", async () => {
    const { guarded, storage, reload } = guard({ load: () => Promise.reject(STALE) });
    storage.setItem(RELOADED_KEY, '1');

    await expect(loadRouteModule(ROUTE, guarded)).rejects.toBe(STALE);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload where the tab refuses sessionStorage, which could not stop a loop', async () => {
    const { guarded, reload } = guard({ load: () => Promise.reject(STALE), storage: () => null });

    await expect(loadRouteModule(ROUTE, guarded)).rejects.toBe(STALE);
    expect(reload).not.toHaveBeenCalled();
  });

  it("hands the first page's failure that is no stale module to the error boundary", async () => {
    const broken = new SyntaxError('Unexpected token');
    const { guarded, reload } = guard({ load: () => Promise.reject(broken) });

    await expect(loadRouteModule(ROUTE, guarded)).rejects.toBe(broken);
    expect(reload).not.toHaveBeenCalled();
  });

  // In development the failure is a compile error, which Vite's overlay shows.
  it('leaves a failure in development to Vite', async () => {
    const { guarded, reload } = guard({ load: () => Promise.reject(STALE), rethrow: true });

    await expect(loadRouteModule(ROUTE, guarded)).rejects.toBe(STALE);
    expect(reload).not.toHaveBeenCalled();
  });

  it('hands a failure to the error boundary while the first page is still on its way', async () => {
    const broken = new SyntaxError('Unexpected token');
    const router = routerOnAPage(false);
    const { guarded, tell } = guard({ load: () => Promise.reject(broken), router: () => router });

    await expect(loadRouteModule(ROUTE, guarded)).rejects.toBe(broken);
    expect(tell).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});

/**
 * Angular's router, when a navigation fails, says so in a toast and stays on the page it was on
 * (`shared/navigation-error.ts`); the guard does the same for React's once a page is up.
 */
describe('a navigation that fails once a page is up', () => {
  const BROKEN = new SyntaxError('Unexpected token');

  it('says the page could not be opened, stays where it was, and waits', async () => {
    const router = routerOnAPage();
    const { guarded, tell, reload } = guard({
      load: () => Promise.reject(BROKEN),
      router: () => router,
    });

    const loading = loadRouteModule(ROUTE, guarded);

    expect(await settled(loading)).toBe(false);
    expect(tell).toHaveBeenCalledExactlyOnceWith(NAVIGATION_FAILED_MESSAGE, BROKEN);
    // The shown page's address takes the navigation's place, as Angular puts it back.
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(
      { pathname: '/privacy', search: '?a=1', hash: '#x' },
      { replace: true, state: { kept: true } },
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it('says a stale module could not be loaded once the one reload is spent', async () => {
    const router = routerOnAPage();
    const { guarded, tell, storage, reload } = guard({
      load: () => Promise.reject(STALE),
      router: () => router,
    });
    storage.setItem(RELOADED_KEY, '1');

    void loadRouteModule(ROUTE, guarded);
    await settled(Promise.resolve());

    expect(tell).toHaveBeenCalledExactlyOnceWith(STALE_BUILD_FAILED_MESSAGE, STALE);
    expect(reload).not.toHaveBeenCalled();
  });

  it('still reloads once for a stale module, before saying anything', async () => {
    const router = routerOnAPage();
    const { guarded, tell, reload } = guard({
      load: () => Promise.reject(STALE),
      router: () => router,
    });

    void loadRouteModule(ROUTE, guarded);
    await settled(Promise.resolve());

    expect(reload).toHaveBeenCalledTimes(1);
    expect(tell).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('tries the module again on the next navigation to it, and lets that one through', async () => {
    const router = routerOnAPage();
    const load = vi
      .fn<GuardOptions['load']>()
      .mockRejectedValueOnce(BROKEN)
      .mockRejectedValueOnce(BROKEN)
      .mockResolvedValue(PAGE);
    const { cache, guarded, tell } = guard({ load, router: () => router });
    const loading = loadRouteModule(ROUTE, guarded);
    await settled(loading);

    // Another page's navigation does not try it.
    router.navigateTo('routes/terms');
    expect(load).toHaveBeenCalledTimes(1);

    router.navigateTo(ROUTE.id);
    await settled(loading);
    expect(load).toHaveBeenCalledTimes(2);
    expect(tell).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledTimes(2);

    router.navigateTo(ROUTE.id);

    expect(await loading).toBe(PAGE);
    expect(cache[ROUTE.id]).toBe(PAGE);
    expect(load).toHaveBeenCalledTimes(3);
    expect(tell).toHaveBeenCalledTimes(2);
  });

  it('says it once when a page and its layout fail together', async () => {
    const router = routerOnAPage();
    router.navigateTo(ROUTE.id);
    const { guarded, tell } = guard({ load: () => Promise.reject(BROKEN), router: () => router });

    void loadRouteModule(ROUTE, guarded);
    void loadRouteModule({ id: 'root', module: '/react-assets/root.js' }, guarded);
    void loadRouteModule(ROUTE, guarded);
    await settled(Promise.resolve());

    expect(tell).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  describe("a route's loader", () => {
    const loaderModule = (clientLoader: (...args: unknown[]) => unknown): RouteModule => ({
      default: 'the page',
      clientLoader,
    });

    it('that throws is turned back the same way', async () => {
      const router = routerOnAPage();
      const { guarded, tell } = guard({
        load: () => Promise.resolve(loaderModule(() => Promise.reject(BROKEN))),
        router: () => router,
      });
      const module = await loadRouteModule(ROUTE, guarded);

      const loaded = (module['clientLoader'] as () => Promise<unknown>)();

      expect(await settled(loaded)).toBe(false);
      expect(tell).toHaveBeenCalledExactlyOnceWith(NAVIGATION_FAILED_MESSAGE, BROKEN);
      expect(router.navigate).toHaveBeenCalledTimes(1);
    });

    it("hands React Router a redirect or a 404 to act on, and the first page's failure", async () => {
      const redirect = new Response(null, { status: 302, headers: { Location: '/login' } });
      const notFound = { type: 'DataWithResponseInit', data: null, init: { status: 404 } };
      /** A loader that throws `thrown`, which for React Router's own answers is no Error. */
      const throwing = (thrown: unknown) =>
        loaderModule(() => {
          throw thrown;
        });
      const router = routerOnAPage();
      const { guarded, tell } = guard(
        { router: () => router },
        {
          [ROUTE.id]: throwing(redirect),
          'routes/missing': throwing(notFound),
          'routes/first': throwing(BROKEN),
        },
      );
      const loaderOf = (id: string) => guarded[id]['clientLoader'] as () => Promise<unknown>;

      await expect(loaderOf(ROUTE.id)()).rejects.toBe(redirect);
      await expect(loaderOf('routes/missing')()).rejects.toBe(notFound);
      router.state = { ...router.state, initialized: false };
      await expect(loaderOf('routes/first')()).rejects.toBe(BROKEN);
      expect(tell).not.toHaveBeenCalled();
    });

    it('keeps what it answers, and what React Router reads off the function', async () => {
      const clientLoader = Object.assign(() => Promise.resolve('data'), { hydrate: true as const });
      const { guarded } = guard({}, { [ROUTE.id]: loaderModule(clientLoader) });
      const guardedLoader = guarded[ROUTE.id]['clientLoader'] as typeof clientLoader;

      expect(await guardedLoader()).toBe('data');
      expect(guardedLoader.hydrate).toBe(true);
    });
  });
});
