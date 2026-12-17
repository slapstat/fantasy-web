import { describe, it, expect, afterEach, beforeEach, vi, type Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MockBuilder } from 'ng-mocks';
import type { ErrorEvent } from '@sentry/browser';
import {
  beforeSendEvent,
  ErrorReportingService,
  redactEvent,
  SENTRY_SDK,
  SentryClient,
  sentryOptions,
} from './error-reporting.service';
import { RELOADED_KEY } from '../shared/stale-build';

describe('redactEvent', () => {
  it('strips a single-use token out of the request URL', () => {
    const event: ErrorEvent = {
      type: undefined,
      request: { url: 'https://slapstat.com/reset-password?token=live-secret&from=email' },
    };

    expect(redactEvent(event).request?.url).toEqual(
      'https://slapstat.com/reset-password?token=redacted&from=email',
    );
  });

  it('strips tokens out of breadcrumb data, where navigation history lands', () => {
    const event: ErrorEvent = {
      type: undefined,
      breadcrumbs: [
        { data: { from: 'https://slapstat.com/verify-email?token=live-secret', status: '200' } },
      ],
    };

    const [breadcrumb] = redactEvent(event).breadcrumbs ?? [];
    expect(breadcrumb.data?.['from']).toEqual('https://slapstat.com/verify-email?token=redacted');
    expect(breadcrumb.data?.['status']).toEqual('200');
  });

  it('leaves a URL without sensitive params alone', () => {
    const event: ErrorEvent = {
      type: undefined,
      request: { url: 'https://slapstat.com/projections/abc' },
    };

    expect(redactEvent(event).request?.url).toEqual('https://slapstat.com/projections/abc');
  });
});

/**
 * Sentry's own global listeners report past Angular's ErrorHandler, so the filter there is not
 * enough on its own: the router's rethrow arrives as an unhandled rejection and was sent anyway.
 */
describe('beforeSendEvent', () => {
  const chunkEvent = (): ErrorEvent => ({
    type: undefined,
    exception: {
      values: [
        {
          type: 'TypeError',
          value: 'Failed to fetch dynamically imported module: https://slapstat.com/chunk-A.js',
        },
      ],
    },
  });

  afterEach(() => sessionStorage.clear());

  it('drops the stale-build error of a reload the app has already scheduled', () => {
    sessionStorage.setItem(RELOADED_KEY, '1');

    expect(
      beforeSendEvent(chunkEvent(), { originalException: new Error('ChunkLoadError') }),
    ).toBeNull();
  });

  it('drops it on the serialised value alone, for an event that arrives without the throwable', () => {
    sessionStorage.setItem(RELOADED_KEY, '1');

    expect(beforeSendEvent(chunkEvent())).toBeNull();
  });

  /** A chunk error with no reload pending is a broken build, not a stale one. It must report. */
  it('keeps a stale-build error nobody is reloading for', () => {
    expect(beforeSendEvent(chunkEvent())).not.toBeNull();
  });

  it('keeps an unrelated error while a reload is pending', () => {
    sessionStorage.setItem(RELOADED_KEY, '1');
    const event: ErrorEvent = {
      type: undefined,
      exception: { values: [{ type: 'TypeError', value: 'Cannot read properties of undefined' }] },
    };

    expect(
      beforeSendEvent(event, {
        originalException: new Error('Cannot read properties of undefined'),
      }),
    ).not.toBeNull();
  });

  it('still redacts the events it keeps', () => {
    const event: ErrorEvent = {
      type: undefined,
      request: { url: 'https://slapstat.com/reset-password?token=live-secret' },
    };

    expect(beforeSendEvent(event)?.request?.url).toEqual(
      'https://slapstat.com/reset-password?token=redacted',
    );
  });
});

describe('sentryOptions', () => {
  it('keeps the visitor IP address out of every event, which Sentry 11 records unless told not to', () => {
    expect(sentryOptions().dataCollection?.userInfo).toBe(false);
  });

  it('sends a message without a stack trace, so messages from one caller stay separate issues', () => {
    expect(sentryOptions().attachStacktrace).toBe(false);
  });

  it('passes every event through the gate that redacts and drops', () => {
    expect(sentryOptions().beforeSend).toBe(beforeSendEvent);
  });
});

describe('ErrorReportingService', () => {
  /**
   * `environment.sentryDsn` is empty in dev and in tests, which is the switch that keeps the SDK
   * unfetched and every report a no-op. If this ever throws instead of returning quietly, a test
   * run would start talking to Sentry.
   */
  it('is inert without a DSN', () => {
    const service = TestBed.inject(ErrorReportingService);

    expect(() => service.report(new Error('boom'))).not.toThrow();
    expect(() => service.reportMessage('failed to save')).not.toThrow();
    expect(() => service.identify('user-uuid')).not.toThrow();
    expect(() => service.reset()).not.toThrow();
  });

  it('does not load the SDK when there is no DSN', async () => {
    const service = TestBed.inject(ErrorReportingService);

    await service.init();

    // Nothing to assert on the client itself — it is private and never created. What matters is
    // that init resolves rather than importing ~40 kB and opening a transport in every test.
    expect(() => service.report(new Error('still inert'))).not.toThrow();
  });

  it('has no SDK to load without a DSN', () => {
    expect(TestBed.inject(SENTRY_SDK)).toBeNull();
  });

  /** Nothing would ever send it, so holding it would only keep the error and its context alive. */
  it('holds nothing back when there is no DSN', () => {
    const service = TestBed.inject(ErrorReportingService);

    service.report(new Error('boom'));
    service.reportMessage('failed to save');

    expect(service['pending']).toEqual([]);
  });
});

/**
 * The SDK is imported dynamically, so it arrives a moment after the app starts reporting. A
 * message reported in that moment was once dropped: `reportMessage` went straight to the SDK
 * while only `report` waited for it.
 */
describe('ErrorReportingService while the SDK loads', () => {
  let service: ErrorReportingService;
  /** What reached the SDK, in the order it got there. */
  let sent: string[];
  let init: Mock<SentryClient['init']>;
  let captureException: Mock<SentryClient['captureException']>;
  let captureMessage: Mock<SentryClient['captureMessage']>;

  beforeEach(async () => {
    sent = [];
    init = vi.fn<SentryClient['init']>(() => {
      sent.push('init');
      return undefined;
    });
    captureException = vi.fn<SentryClient['captureException']>((error) => {
      sent.push(`exception: ${(error as Error).message}`);
      return 'event-id';
    });
    captureMessage = vi.fn<SentryClient['captureMessage']>((message) => {
      sent.push(`message: ${message}`);
      return 'event-id';
    });
    const sdk: SentryClient = {
      init,
      setUser: vi.fn<SentryClient['setUser']>(),
      captureException,
      captureMessage,
    };
    await MockBuilder(ErrorReportingService).provide({
      provide: SENTRY_SDK,
      useValue: () => Promise.resolve(sdk),
    });
    service = TestBed.inject(ErrorReportingService);
  });

  it('sends a message reported before the SDK loaded once it has, with its context', async () => {
    service.reportMessage('Could not save the projection', { projectionId: 'p1' });

    await service.init();

    expect(captureMessage).toHaveBeenCalledWith('Could not save the projection', {
      level: 'error',
      extra: { projectionId: 'p1' },
    });
  });

  /** Starting the SDK first is what puts every held report through the gate that redacts URLs. */
  it('starts the SDK, then sends what waited in the order it was reported', async () => {
    service.report(new Error('first'));
    service.reportMessage('second');
    service.report(new Error('third'), { step: 3 });

    await service.init();

    expect(sent).toEqual(['init', 'exception: first', 'message: second', 'exception: third']);
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ beforeSend: beforeSendEvent }));
    expect(captureException).toHaveBeenLastCalledWith(new Error('third'), {
      captureContext: { extra: { step: 3 } },
    });
  });

  /** One cap for both kinds: a loop of failures of either sort cannot hold more than 20. */
  it('holds at most 20 reports, exceptions and messages together, keeping the earliest', async () => {
    for (let i = 1; i <= 12; i++) {
      service.reportMessage(`message ${i}`);
    }
    for (let i = 1; i <= 12; i++) {
      service.report(new Error(`exception ${i}`));
    }

    await service.init();

    expect(captureMessage).toHaveBeenCalledTimes(12);
    expect(captureException).toHaveBeenCalledTimes(8);
    expect(sent.at(-1)).toEqual('exception: exception 8');
  });

  it('sends straight away once the SDK has loaded', async () => {
    await service.init();

    service.reportMessage('Could not delete the draft');
    service.report(new Error('boom'));

    expect(sent).toEqual(['init', 'message: Could not delete the draft', 'exception: boom']);
  });

  /** The cap counts what is waiting, not what was ever sent. */
  it('sends a later report after a full queue was flushed', async () => {
    for (let i = 1; i <= 25; i++) {
      service.report(new Error(`exception ${i}`));
    }
    await service.init();

    service.reportMessage('after the flush');

    expect(sent.at(-1)).toEqual('message: after the flush');
  });
});
