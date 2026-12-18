import { AnalyticsClient, type ConsentDecision } from '../../src/app/services/analytics-client';
import { ErrorReporter, sentryLoader } from '../../src/app/services/error-reporter';
import { createStore, type Store } from '../store';

/**
 * React's Sentry reporter and PostHog client: the same framework-free classes Angular's
 * `ErrorReportingService` and `AnalyticsService` extend, so the two apps report and count by one
 * set of rules. Nothing else in `app/` may import `@sentry/browser` or `posthog-js`.
 *
 * Who the visitor is reaches both from the session store alone (`followIdentity` in
 * session-rules.ts), as in Angular; a report or an identify made before an SDK has loaded is held
 * and sent once it has.
 */
export const reporter = new ErrorReporter(sentryLoader());

export const analytics = new AnalyticsClient();

/**
 * The consent decision the banner reads; null while analytics is off or still loading, and in a
 * page rendered at build time, which asks nobody.
 */
export const consent: Store<ConsentDecision | null> = createStore(analytics.consent(), null);
analytics.onConsentChange(() => consent.set(analytics.consent()));

/**
 * Loads both SDKs. Not awaited: the app must never wait on, or fail for, reporting or analytics;
 * a blocked or failed fetch of either is nothing to show a visitor.
 */
export function startReporting(): void {
  void reporter.init().catch(() => undefined);
  void analytics.init().catch(() => undefined);
}
