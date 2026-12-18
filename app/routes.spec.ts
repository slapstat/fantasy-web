// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NOT_FOUND_ROUTE, reactRoutes } from '../src/app/shared/route-owners';
import routes from './routes';

/** The paths of routes.ts, in route-owners.json's spelling. */
const pages = routes
  .map((route) => route.path)
  .filter((path) => path !== undefined && path !== NOT_FOUND_ROUTE)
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

  it('ends with the catch-all that sends every other URL to Angular', () => {
    expect(routes.at(-1)).toMatchObject({ path: NOT_FOUND_ROUTE, file: 'routes/other-app.tsx' });
  });
});
