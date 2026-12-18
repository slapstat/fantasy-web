import { TestBed } from '@angular/core/testing';
import type { Mock } from 'vitest';
import type { CaptureResult } from 'posthog-js';
import { AnalyticsService, redactEvent } from './analytics.service';

function captureResult(properties: CaptureResult['properties']): CaptureResult {
  return { uuid: 'test-uuid', event: '$pageview', properties };
}

describe('redactEvent', () => {
  it('strips a password-reset token out of $current_url', () => {
    const event = redactEvent(
      captureResult({ $current_url: 'https://slapstat.com/reset-password?token=secret-value' }),
    );

    expect(event?.properties['$current_url']).toEqual(
      'https://slapstat.com/reset-password?token=redacted',
    );
  });

  it('strips an email-verification token out of $referrer', () => {
    const event = redactEvent(
      captureResult({ $referrer: 'https://slapstat.com/verify-email?token=secret-value' }),
    );

    expect(event?.properties['$referrer']).toEqual(
      'https://slapstat.com/verify-email?token=redacted',
    );
  });

  it('redacts any URL-bearing property, not just a known allowlist', () => {
    const event = redactEvent(
      captureResult({
        $some_future_posthog_property: 'https://slapstat.com/verify-email?token=secret-value',
      }),
    );

    expect(event?.properties['$some_future_posthog_property']).toEqual(
      'https://slapstat.com/verify-email?token=redacted',
    );
  });

  it('redacts tokens nested in $set_once, where initial URLs live', () => {
    const event = redactEvent({
      uuid: 'test-uuid',
      event: '$pageview',
      properties: {},
      $set_once: { $initial_current_url: 'https://slapstat.com/reset-password?token=secret-value' },
    });

    expect(event?.$set_once?.['$initial_current_url']).toEqual(
      'https://slapstat.com/reset-password?token=redacted',
    );
  });

  it('keeps other query parameters intact', () => {
    const event = redactEvent(
      captureResult({ $current_url: 'https://slapstat.com/?yahoo=connected&token=secret-value' }),
    );

    expect(event?.properties['$current_url']).toEqual(
      'https://slapstat.com/?yahoo=connected&token=redacted',
    );
  });

  it('leaves URLs without a token untouched', () => {
    const url = 'https://slapstat.com/projections';
    const event = redactEvent(captureResult({ $current_url: url }));

    expect(event?.properties['$current_url']).toEqual(url);
  });

  it('leaves non-URL strings untouched', () => {
    const event = redactEvent(captureResult({ $browser: 'Chrome' }));

    expect(event?.properties['$browser']).toEqual('Chrome');
  });

  it('passes a null event through, as posthog may drop it upstream', () => {
    expect(redactEvent(null)).toEqual(null);
  });
});

describe('AnalyticsService', () => {
  let service: AnalyticsService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AnalyticsService);
  });

  // environment.posthogKey is '' in tests, so posthog is never even imported.
  it('reports no consent decision while disabled, so the banner stays hidden', () => {
    expect(service.consentDecision()).toEqual(null);
  });

  it('does nothing when disabled', async () => {
    await service.init();

    expect(() => {
      service.identify('a-user-id');
      service.capture('projection_created');
      service.optIn();
      service.optOut();
      service.reset();
    }).not.toThrow();
    expect(service.consentDecision()).toEqual(null);
  });
});

/**
 * PostHog switched on. Tests run with an empty `posthogKey`, so `init()` never loads the SDK: the
 * client a loaded SDK becomes is handed in instead, a fake answering consent as a visitor decides.
 */
describe('AnalyticsService with PostHog loaded', () => {
  let service: AnalyticsService;
  let status: 'pending' | 'granted' | 'denied';
  let posthog: {
    opt_in_capturing: Mock<() => void>;
    opt_out_capturing: Mock<() => void>;
    get_explicit_consent_status: () => 'pending' | 'granted' | 'denied';
    identify: Mock<(id: string) => void>;
    reset: Mock<() => void>;
    capture: Mock<() => void>;
  };

  beforeEach(() => {
    status = 'pending';
    posthog = {
      opt_in_capturing: vi.fn(() => {
        status = 'granted';
      }),
      opt_out_capturing: vi.fn(() => {
        status = 'denied';
      }),
      get_explicit_consent_status: () => status,
      identify: vi.fn<(id: string) => void>(),
      reset: vi.fn(),
      capture: vi.fn(),
    };
    TestBed.configureTestingModule({});
    service = TestBed.inject(AnalyticsService);
    Object.assign(service, { client: posthog });
  });

  it('puts an opt-in and an opt-out on the banner signal', () => {
    service.optIn();
    expect(service.consentDecision()).toBe('granted');

    service.optOut();
    expect(service.consentDecision()).toBe('denied');
  });

  it('tells nobody of a decision that did not change', () => {
    service.optIn();
    const heard = vi.fn();
    service.onConsentChange(heard);
    const set = vi.spyOn(service.consentDecision, 'set');

    service.optIn();

    expect(heard).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(service.consentDecision()).toBe('granted');
  });

  it('identifies the account again once the visitor opts in', () => {
    // PostHog drops an identify while consent is pending, as cookieless mode must.
    service.identify('account-1');
    posthog.identify.mockClear();

    service.optIn();

    expect(posthog.identify).toHaveBeenCalledExactlyOnceWith('account-1');
    expect(posthog.opt_in_capturing.mock.invocationCallOrder[0]).toBeLessThan(
      posthog.identify.mock.invocationCallOrder[0],
    );
  });

  it('identifies nobody on an opt-in after the session ended', () => {
    service.identify('account-1');
    service.reset();
    posthog.identify.mockClear();

    service.optIn();

    expect(posthog.identify).not.toHaveBeenCalled();
  });
});
