import { isRouteErrorResponse } from 'react-router';
import { isStaleBuildError, STALE_BUILD_FAILED_MESSAGE } from '../../src/app/shared/stale-build';
import { reporter } from './reporting';

/**
 * Reports what React Router hands its `onError` (entry.client.tsx): a page that failed to load,
 * render or answer. React Router calls it once per error, where an error boundary may render
 * several times.
 *
 * As in Angular: a module the build no longer has, after the one reload for it
 * (`stale-build-guard.ts`), is reported as the sentence the page shows, with the module's error as
 * its cause, since Sentry drops the error itself while that reload is marked
 * (`beforeSendEvent`). A page React has no route for (a 404 response) is the link's fault, not
 * the app's, and is not reported.
 */
export function reportRouteError(error: unknown): void {
  if (isRouteErrorResponse(error) && error.status === 404) {
    return;
  }
  // A failed report must never break the page that is showing the error.
  try {
    if (isStaleBuildError(error)) {
      reporter.reportMessage(STALE_BUILD_FAILED_MESSAGE, {
        cause: error instanceof Error ? error.message : String(error),
      });
    } else {
      reporter.report(error);
    }
  } catch {
    // Deliberately empty: if Sentry itself throws there is nowhere left to report it.
  }
}
