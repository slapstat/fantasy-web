import { describe, expect, it } from 'vitest';
import { Route } from '@angular/router';
import { routes } from './app.routes';
import { isServedByReact } from './shared/served-by-react';

describe('routes', () => {
  const routeFor = (path: string): Route => routes.find((route) => route.path === path)!;

  it('keeps the leaderboard behind a sign-in, since its splits are a signed-in endpoint', () => {
    // Unguarded, a signed-out visitor with the URL reached the page and was told the
    // leaderboard "couldn't load — check your connection" over what was really a 401. Who's Hot
    // is React's now, and its loader runs both guards in this order:
    // app/routes/whos-hot/whos-hot-loader.spec.ts holds that.
    expect(isServedByReact(routeFor('whos-hot'))).toBe(true);
  });

  it('lets demo work be saved before home is shown', () => {
    // The projections list is what saves a board carried over from the landing demo; home must
    // hand such a user over to it rather than leave the work waiting in session storage. Home is
    // React's now, and its loader runs both guards: app/session/guards.spec.ts holds that.
    expect(isServedByReact(routeFor('home'))).toBe(true);
    expect(isServedByReact(routeFor('projections'))).toBe(true);
  });

  it('leaves the pages that have to open for a stranger unguarded', () => {
    // A share link is the whole point of sharing, and consent has to be informed before
    // anyone has agreed to anything — neither may bounce a visitor to the login page.
    // All three are React's now, and open to a stranger there: shared-projection.spec.tsx holds it
    // for the share link.
    expect(isServedByReact(routeFor('s/:token'))).toBe(true);
    expect(isServedByReact(routeFor('privacy'))).toBe(true);
    expect(isServedByReact(routeFor('terms'))).toBe(true);
  });

  it('hands the old refund policy address to React, which sends it to that section of the terms', () => {
    // app/routes/refunds/refunds.spec.tsx checks where React sends it.
    expect(isServedByReact(routeFor('refunds'))).toBe(true);
    expect(routeFor('refunds').redirectTo).toBeUndefined();
  });

  /**
   * The plans and the subscription on them are one page now, and a finished checkout returns to
   * whatever URL it was given when it was created, which for anything already in flight is the
   * old one. So /pricing and /account still have to arrive
   * here, and arrive carrying ?checkout=success: without it the page greets a new subscriber
   * as a visitor and offers them a second checkout.
   */
  it('keeps the old payment addresses pointed here, query string and all', () => {
    // Premium and both old addresses are React's now, and a link to one from an Angular page loads
    // it with its query: app/routes/premium/to-premium.spec.tsx checks that React carries the
    // query on to /premium, and nginx's 301 does the same for a page load.
    for (const path of ['premium', 'pricing', 'account']) {
      expect(isServedByReact(routeFor(path))).toBe(true);
      expect(routeFor(path).redirectTo).toBeUndefined();
    }
  });

  it('serves Player Scout signed in and only where the BFF switches it on', () => {
    // Player Scout is React's now, and its loader runs both guards in this order:
    // app/routes/player-scout/player-scout-loader.spec.ts holds that.
    expect(isServedByReact(routeFor('player-scout'))).toBe(true);
  });

  it('sends the page Player Scout replaced to it', () => {
    // A bookmark to FA Scout, or a link in an old thread, still lands somewhere. React's now:
    // app/routes/fa-scout/fa-scout.spec.tsx checks where it sends it, query and all.
    expect(isServedByReact(routeFor('fa-scout'))).toBe(true);
    expect(routeFor('fa-scout').redirectTo).toBeUndefined();
  });

  it('serves Role Changes signed in and only where the BFF switches it on', () => {
    // Role Changes is React's now, and its loader runs both guards in this order:
    // app/routes/role-changes/role-changes-loader.spec.ts holds that.
    expect(isServedByReact(routeFor('role-changes'))).toBe(true);
  });

  it('catches an unknown address instead of letting the router throw', () => {
    // NG04002 reached Sentry as an application error and the visitor saw an empty page.
    // It has to be last: a wildcard earlier in the list would swallow every route after it.
    // The page is React's now (app/routes/not-found): a link to an unknown address loads it, and a
    // document Angular was served there all the same falls through to Angular's own page.
    const catchAlls = routes.filter((route) => route.path === '**');
    expect(routes.slice(-catchAlls.length)).toEqual(catchAlls);
    expect(catchAlls.map(isServedByReact)).toEqual([true, false]);
    expect(catchAlls.at(-1)?.canActivate).toBeUndefined();
  });

  it('hands the landing page to React, whose guard sends a signed-in reader home', () => {
    // app/routes/landing/landing-guard.spec.ts holds the guard, a return from Yahoo included.
    expect(isServedByReact(routeFor(''))).toBe(true);
  });
});
