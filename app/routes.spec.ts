// @vitest-environment node
import type { RouteConfigEntry } from '@react-router/dev/routes';
import { describe, expect, it } from 'vitest';
import { NOT_FOUND_ROUTE, reactRoutes } from '../src/app/shared/route-owners';
import routes from './routes';

/** Every route with a path, those inside a layout too, with the paths of the routes around it. */
function pathsOf(entries: readonly RouteConfigEntry[], parent = ''): string[] {
  return entries.flatMap((entry) => {
    const path = entry.path === undefined ? parent : [parent, entry.path].filter(Boolean).join('/');
    return [
      ...(entry.path === undefined && !entry.index ? [] : [path]),
      ...pathsOf(entry.children ?? [], path),
    ];
  });
}

/** The paths of routes.ts, in route-owners.json's spelling. */
const pages = pathsOf(routes)
  .filter((path) => path !== NOT_FOUND_ROUTE)
  .map((path) => `/${path}`);

describe('routes.ts', () => {
  // A page here that route-owners.json still gives Angular is never reached: nginx and the front
  // door send its URL to Angular, and Angular's stand-in would send it straight back.
  it('has a page only for a route React owns', () => {
    expect(pages.filter((page) => !reactRoutes().includes(page))).toEqual([]);
  });

  // The reverse is caught by React itself: a route it owns with no page shows its not-found page.
  it('has a page for every route React owns', () => {
    expect(reactRoutes().filter((route) => !pages.includes(route))).toEqual([]);
  });

  it('answers `/` with the landing page, and every address left over with the not-found page', () => {
    const shell = routes.find((route) => route.file === 'shell/shell.tsx');

    expect(shell?.children).toContainEqual(
      expect.objectContaining({ index: true, file: 'routes/landing/landing.tsx' }),
    );
    expect(shell?.children?.at(-1)).toMatchObject({
      path: NOT_FOUND_ROUTE,
      file: 'routes/not-found/not-found.tsx',
    });
  });

  // The pages Angular's root component draws its header and footer around get them from React's
  // shell; the old refund, payment, FA Scout and draft summary addresses only redirect, so none of
  // them draws anything.
  it("puts every page inside the shell, Angular's root component", () => {
    const shell = routes.find((route) => route.file === 'shell/shell.tsx');

    const inShell = pathsOf(shell?.children ?? []).map((path) => `/${path}`);

    expect(shell?.path).toBeUndefined();
    expect(inShell).toEqual(expect.arrayContaining(['/privacy', '/terms']));
    expect(pages.filter((page) => !inShell.includes(page))).toEqual([
      '/refunds',
      '/pricing',
      '/account',
      '/fa-scout',
      '/drafts/:id/summary',
      '/projections/:board/draft',
    ]);
  });
});
