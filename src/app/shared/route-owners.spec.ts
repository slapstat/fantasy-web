import { describe, expect, it } from 'vitest';
import { routes } from '../app.routes';
import {
  isReactRoute,
  NOT_FOUND_ROUTE,
  reactRoutes,
  ROUTE_OWNERS,
  routeKey,
  routePattern,
} from './route-owners';
import { isServedByReact } from './served-by-react';

/**
 * route-owners.json is the one list nginx, the dev front door and both apps route by. A route
 * missing from it would be served by Angular whatever the move had got to, and an owner naming a
 * route that is gone would send its URL to an app with no page for it.
 */
describe('route owners', () => {
  const keys = routes.map((route) => routeKey(route.path ?? ''));

  it('names every route of app.routes.ts', () => {
    expect(keys.filter((key) => !(key in ROUTE_OWNERS))).toEqual([]);
  });

  it('names no route app.routes.ts does not have', () => {
    expect(Object.keys(ROUTE_OWNERS).filter((key) => !keys.includes(key))).toEqual([]);
  });

  it('gives every route to Angular or to React, and nothing else', () => {
    expect(
      Object.entries(ROUTE_OWNERS).filter(([, owner]) => owner !== 'angular' && owner !== 'react'),
    ).toEqual([]);
  });

  // React takes the not-found page with the last route it takes; until then nginx's own fallback
  // is Angular's shell, and a React not-found page would never be reached.
  it("keeps the not-found page Angular's", () => {
    expect(ROUTE_OWNERS[NOT_FOUND_ROUTE]).toEqual('angular');
  });

  it("stands a servedByReact route in for each of React's routes, and for nothing else", () => {
    const standIns = routes.filter(isServedByReact).map((route) => routeKey(route.path ?? ''));

    const byText = (a: string, b: string) => a.localeCompare(b);
    expect([...standIns].sort(byText)).toEqual([...reactRoutes()].sort(byText));
  });

  it('can spell every route as a pattern nginx and the front door read alike', () => {
    for (const key of keys.filter((key) => key !== NOT_FOUND_ROUTE)) {
      expect(() => routePattern(key), key).not.toThrow();
    }
  });
});

describe('reactRoutes', () => {
  it("lists React's routes, never the not-found page", () => {
    expect(reactRoutes({ '/premium': 'react', '/home': 'angular', '*': 'react' })).toEqual([
      '/premium',
    ]);
  });
});

describe('routePattern', () => {
  it('matches a static path, with or without a trailing slash, and nothing longer', () => {
    const pattern = new RegExp(routePattern('/premium'));

    expect(pattern.test('/premium')).toBe(true);
    expect(pattern.test('/premium/')).toBe(true);
    expect(pattern.test('/premium/plans')).toBe(false);
    expect(pattern.test('/premiums')).toBe(false);
  });

  it('matches one segment for a parameter', () => {
    const pattern = new RegExp(routePattern('/projections/:board/draft'));

    expect(pattern.test('/projections/abc/draft')).toBe(true);
    expect(pattern.test('/projections//draft')).toBe(false);
    expect(pattern.test('/projections/a/b/draft')).toBe(false);
  });

  it('matches the home page alone for "/"', () => {
    const pattern = new RegExp(routePattern('/'));

    expect(pattern.test('/')).toBe(true);
    expect(pattern.test('/home')).toBe(false);
  });

  it.each(['premium', '/premium/', '/drafts/:id?', '/files/*', '/Premium', '/whos hot'])(
    'refuses %s, which nginx and the front door could read differently',
    (route) => {
      expect(() => routePattern(route)).toThrow();
    },
  );
});

describe('isReactRoute', () => {
  it('answers for a path by the routes it is given', () => {
    expect(isReactRoute('/drafts/abc', ['/drafts/:id'])).toBe(true);
    expect(isReactRoute('/drafts/abc/summary', ['/drafts/:id'])).toBe(false);
    expect(isReactRoute('/drafts/abc', [])).toBe(false);
  });
});
