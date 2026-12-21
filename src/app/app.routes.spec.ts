import { describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, RedirectFunction, Route, UrlTree } from '@angular/router';
import { routes } from './app.routes';
import { authGuard } from './guards/auth.guard';
import { isServedByReact } from './shared/served-by-react';
import { playerScoutEnabledGuard } from './guards/player-scout-enabled.guard';
import { roleChangesEnabledGuard } from './guards/role-changes-enabled.guard';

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
    expect(routeFor('s/:token').canActivate).toBeUndefined();
    // The privacy policy and the terms are React's now, and open to a stranger there: React's
    // routes.spec.ts holds that.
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
    TestBed.configureTestingModule({ providers: [provideRouter([])] });

    for (const path of ['pricing', 'account']) {
      const route = routeFor(path);
      expect(route.pathMatch).toEqual('full');
      const redirect = route.redirectTo as RedirectFunction;
      const target = TestBed.runInInjectionContext(() =>
        redirect({
          queryParams: { checkout: 'success' },
        } as unknown as Parameters<RedirectFunction>[0]),
      );

      expect((target as UrlTree).toString()).toEqual('/premium?checkout=success');
    }
  });

  it('serves Player Scout signed in and only where the BFF switches it on', () => {
    expect(routeFor('player-scout').canActivate).toEqual([authGuard, playerScoutEnabledGuard]);
  });

  it('sends the page Player Scout replaced to it', () => {
    // A bookmark to FA Scout, or a link in an old thread, still lands somewhere.
    expect(routeFor('fa-scout').redirectTo).toEqual('player-scout');
    expect(routeFor('fa-scout').pathMatch).toEqual('full');
  });

  it('serves Role Changes signed in and only where the BFF switches it on', () => {
    expect(routeFor('role-changes').canActivate).toEqual([authGuard, roleChangesEnabledGuard]);
  });

  it('catches an unknown address instead of letting the router throw', () => {
    // NG04002 reached Sentry as an application error and the visitor saw an empty page.
    // It has to be last: a wildcard earlier in the list would swallow every route after it.
    expect(routes.at(-1)?.path).toEqual('**');
    expect(routeFor('**').canActivate).toBeUndefined();
  });
});
