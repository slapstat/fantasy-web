// @vitest-environment node
import { UNSAFE_ErrorResponseImpl as ErrorResponseImpl } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STALE_BUILD_FAILED_MESSAGE } from '../../src/app/shared/stale-build';

const reporter = vi.hoisted(() => ({ report: vi.fn(), reportMessage: vi.fn() }));
vi.mock('./reporting', () => ({ reporter }));

const { reportRouteError } = await import('./route-errors');

/** What React Router hands `onError` for a loader's `throw data(null, { status })`. */
const routeError = (status: number) => new ErrorResponseImpl(status, '', null);

describe('reportRouteError', () => {
  beforeEach(() => {
    reporter.report.mockReset();
    reporter.reportMessage.mockReset();
  });

  it('reports a page that failed, with its stack', () => {
    const broken = new TypeError("Cannot read properties of undefined (reading 'name')");

    reportRouteError(broken);

    expect(reporter.report).toHaveBeenCalledWith(broken);
  });

  it('does not report a page React has no route for: the link was wrong, not the app', () => {
    reportRouteError(routeError(404));

    expect(reporter.report).not.toHaveBeenCalled();
    expect(reporter.reportMessage).not.toHaveBeenCalled();
  });

  it('reports any other response a loader refused with', () => {
    const refused = routeError(500);

    reportRouteError(refused);

    expect(reporter.report).toHaveBeenCalledWith(refused);
  });

  // Sentry drops the error itself while the one reload for it is marked (beforeSendEvent), so the
  // report that reaches it is the sentence the visitor saw, as Angular's toast reports it.
  it('reports a build that is still missing after its reload as the sentence the page shows', () => {
    reportRouteError(
      new TypeError('Failed to fetch dynamically imported module: /react-assets/x.js'),
    );

    expect(reporter.reportMessage).toHaveBeenCalledWith(STALE_BUILD_FAILED_MESSAGE, {
      cause: 'Failed to fetch dynamically imported module: /react-assets/x.js',
    });
  });

  it('never throws from a report that failed, over the page that shows the error', () => {
    reporter.report.mockImplementation(() => {
      throw new Error('sentry broke');
    });

    expect(() => reportRouteError(new Error('page broke'))).not.toThrow();
  });
});
