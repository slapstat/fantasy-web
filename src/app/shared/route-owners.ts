import owners from '../../../route-owners.json' with { type: 'json' };

/**
 * Which app serves each page while the web moves from Angular to React one route at a time
 * (docs/REACT-MIGRATION.md). `route-owners.json` names every route of `app.routes.ts` in React
 * Router's spelling (`/drafts/:id`; `*` for the not-found page) with the app that owns it. nginx
 * sends a React route's URL to React's build when the image is built
 * (`scripts/render-nginx-routes.ts`), the dev front door does the same (`scripts/front-door.ts`),
 * and each app hands a link to the other's page to the browser as a full page load. Free of any
 * framework, so both apps and both scripts read the one list.
 */

export type RouteOwner = 'angular' | 'react';

/** The not-found page: every URL no other route matches. */
export const NOT_FOUND_ROUTE = '*';

export const ROUTE_OWNERS: Readonly<Record<string, RouteOwner>> = owners as Record<
  string,
  RouteOwner
>;

/** A route's key in `route-owners.json`, from its `path` in `app.routes.ts`. */
export function routeKey(angularPath: string): string {
  return angularPath === '**' ? NOT_FOUND_ROUTE : `/${angularPath}`;
}

/** The routes React serves, in React Router's syntax; never the not-found page. */
export function reactRoutes(
  routeOwners: Readonly<Record<string, RouteOwner>> = ROUTE_OWNERS,
): string[] {
  return Object.entries(routeOwners)
    .filter(([route, owner]) => owner === 'react' && route !== NOT_FOUND_ROUTE)
    .map(([route]) => route);
}

const STATIC_SEGMENT = /^[a-z0-9-]+$/;
const PARAM_SEGMENT = /^:[a-zA-Z][a-zA-Z0-9]*$/;

/**
 * A route as a regular expression over a URL's path, written so that nginx's PCRE and JavaScript
 * read it the same way: a static segment matches itself, `:name` matches any one segment, and a
 * trailing slash is the same page. Anything else (an optional segment, a splat, a character a URL
 * would encode) is refused, since nginx and the front door could then disagree on a URL's owner.
 */
export function routePattern(route: string): string {
  if (route === '/') {
    return '^/$';
  }
  if (!route.startsWith('/') || route.endsWith('/')) {
    throw new Error(`Route ${route} must start with a slash and not end with one`);
  }
  const segments = route
    .slice(1)
    .split('/')
    .map((segment) => {
      if (PARAM_SEGMENT.test(segment)) {
        return '[^/]+';
      }
      if (STATIC_SEGMENT.test(segment)) {
        return segment;
      }
      throw new Error(
        `Route ${route} has a segment nginx and the front door cannot share: ${segment}`,
      );
    });
  return `^/${segments.join('/')}/?$`;
}

/** Whether this path (no query, no fragment) is a route React owns by name. */
export function isReactRoute(pathname: string, routes: readonly string[] = REACT_ROUTES): boolean {
  return routes.some((route) => new RegExp(routePattern(route)).test(pathname));
}

/**
 * Whether React answers this path: a route it owns, or, once the not-found page is its, any path at
 * all. The not-found page moves last, with every other route React's (render-nginx-routes.ts
 * refuses anything else), so then there is no page left to leave for.
 */
export function isReactPage(
  pathname: string,
  routeOwners: Readonly<Record<string, RouteOwner>> = ROUTE_OWNERS,
): boolean {
  return (
    routeOwners[NOT_FOUND_ROUTE] === 'react' || isReactRoute(pathname, reactRoutes(routeOwners))
  );
}

/** The routes React serves today. */
export const REACT_ROUTES: readonly string[] = reactRoutes();
