import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  PLATFORM_ID,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationEnd, provideRouter, Router, withNavigationErrorHandler } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { routes } from './app.routes';
import { retryInterceptor } from './interceptors/retry.interceptor';
import { timeoutInterceptor } from './interceptors/timeout.interceptor';
import { authInterceptor } from './interceptors/auth.interceptor';
import { provideApiConfiguration } from './api/api-configuration';
import { environment } from '../environments/environment';
import { AnalyticsService } from './services/analytics.service';
import { AuthService } from './services/auth.service';
import { ErrorReportingService } from './services/error-reporting.service';
import { ReportingErrorHandler } from './services/reporting-error-handler';
import { clearStaleBuildReload, handleNavigationError } from './shared/navigation-error';
import { initCrawlTags } from './shared/crawl-tags';

// Only loads posthog. Who the visitor is reaches it from AuthService.followIdentity, which
// follows the session from the page load through every sign-in, refresh and sign-out; an id
// given before init() is stashed and replayed once posthog has loaded.
function initAnalytics() {
  // A page prerendered at build time has no visitor to count.
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return;
  }

  // Deliberately not returned: bootstrap must not wait on analytics. The empty catch is
  // intentional — a blocked or failed posthog fetch is not something to surface to a user,
  // and must not take the app down with it.
  void inject(AnalyticsService)
    .init()
    .catch(() => undefined);
}

// Mirrors initAnalytics: only the SDK is loaded here, the user id comes from
// AuthService.followIdentity, and bootstrap does not wait on it.
function initErrorReporting() {
  // Nor, at build time, anyone to report an error for.
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return;
  }

  void inject(ErrorReportingService)
    .init()
    .catch(() => undefined);
}

// The page load's one attempt to pick a session back up from the refresh cookie starts here, so a
// page no guard waits on (a share link, /premium) gets the session back too. Not returned:
// bootstrap does not wait for it, only the guards that need the answer do.
function initSessionRestore() {
  void inject(AuthService).restoreSession();
}

// A navigation that completes means the tab is running against a build that still exists, so
// the one-shot reload guard is spent and a later deploy may use it again.
function initNavigationRecovery() {
  // The reload guard lives in the tab's sessionStorage, which a build-time render does not have.
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return;
  }
  const router = inject(Router);
  router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
    if (event instanceof NavigationEnd) {
      clearStaleBuildReload();
    }
  });
}

// retryInterceptor is outermost so it wraps authInterceptor (a retried request still
// gets a fresh Authorization header). It is a small always-on safety net for transient
// gateway/connection blips — see retry.interceptor.ts. timeoutInterceptor sits inside it, so
// each attempt gets its own bound and a timeout is not retried.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    provideRouter(routes, withNavigationErrorHandler(handleNavigationError)),
    provideHttpClient(withInterceptors([retryInterceptor, timeoutInterceptor, authInterceptor])),
    provideApiConfiguration(environment.rootUrl),
    provideAppInitializer(initSessionRestore),
    provideAppInitializer(initNavigationRecovery),
    provideAppInitializer(initCrawlTags),
    provideAppInitializer(initErrorReporting),
    provideAppInitializer(initAnalytics),
  ],
};
