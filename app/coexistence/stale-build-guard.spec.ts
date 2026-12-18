import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RELOADED_KEY } from '../../src/app/shared/stale-build';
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
function guard(options: Partial<GuardOptions> = {}) {
  const cache: Record<string, RouteModule> = { root: { default: 'the root' } };
  const storage = tabStorage();
  const reload = vi.fn();
  const guarded = guardRouteModules(cache, {
    modules: { root: { module: '/react-assets/root.js' }, [ROUTE.id]: { module: ROUTE.module } },
    load: () => Promise.resolve(PAGE),
    storage: () => storage,
    reload,
    rethrow: false,
    ...options,
  });
  return { cache, guarded, storage, reload };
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

/** Whether a promise has settled by the time everything already queued has run. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  promise.then(
    () => (done = true),
    () => (done = true),
  );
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
  it('does not reload a second time: the failure goes to the error boundary', async () => {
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

  it('hands a failure that is no stale module to the error boundary', async () => {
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
});
