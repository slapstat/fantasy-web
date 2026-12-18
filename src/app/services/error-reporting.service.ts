import { Injectable, InjectionToken, inject } from '@angular/core';
import { ErrorReporter, sentryLoader, type SentryLoader } from './error-reporter';

// The reporter and its rules live in error-reporter.ts, which React's reporting shares;
// re-exported so this file stays the import site Angular's callers and specs reach for.
export { beforeSendEvent, redactEvent, type SentryClient, sentryOptions } from './error-reporter';

/**
 * Loads the SDK, or is null in a build that reports nowhere (no `environment.sentryDsn`). A token
 * so a spec can hand the service a fake SDK: the real one would open a transport in the test run.
 */
export const SENTRY_SDK = new InjectionToken<SentryLoader>('SENTRY_SDK', {
  providedIn: 'root',
  factory: sentryLoader,
});

/**
 * Angular's handle on the app's one Sentry reporter (error-reporter.ts says what it holds back
 * and why). Off unless `environment.sentryDsn` is set: local dev, tests and any build without the
 * DSN never fetch the SDK and send nothing.
 */
@Injectable({
  providedIn: 'root',
})
export class ErrorReportingService extends ErrorReporter {
  constructor() {
    super(inject(SENTRY_SDK));
  }
}
