// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** PostHog as the analytics client uses it, answering consent as a visitor decides. */
const posthog = vi.hoisted(() => {
  let status: 'pending' | 'granted' | 'denied' = 'pending';
  return {
    init: () => undefined,
    identify: () => undefined,
    reset: () => undefined,
    capture: () => undefined,
    opt_in_capturing: () => {
      status = 'granted';
    },
    opt_out_capturing: () => {
      status = 'denied';
    },
    get_explicit_consent_status: () => status,
  };
});

vi.mock('posthog-js', () => ({ default: posthog }));
vi.mock('../../src/environments/environment', async (original) => ({
  environment: {
    ...(await original<typeof import('../../src/environments/environment')>()).environment,
    posthogKey: 'phc_test',
    sentryDsn: '',
  },
}));

const { analytics, consent, reporter, startReporting } = await import('./reporting');

describe('reporting', () => {
  it('gives the consent banner the decision PostHog holds, and every change of it', async () => {
    const seen: unknown[] = [];
    consent.subscribe(() => seen.push(consent.get()));
    expect(consent.get()).toBeNull();

    startReporting();
    await vi.waitFor(() => expect(consent.get()).toBe('pending'));
    analytics.optIn();

    expect(consent.get()).toBe('granted');
    expect(seen).toEqual(['pending', 'granted']);
  });

  it('never fails the page for an SDK that will not load', async () => {
    const blocked = new Error('Failed to fetch dynamically imported module');
    vi.spyOn(reporter, 'init').mockRejectedValue(blocked);
    vi.spyOn(analytics, 'init').mockRejectedValue(blocked);

    expect(() => startReporting()).not.toThrow();
    // An unhandled rejection would fail this run.
    await new Promise((resolve) => setTimeout(resolve));
  });
});

describe('consent with PostHog loaded', () => {
  beforeEach(async () => {
    await analytics.init();
    analytics.optIn();
  });

  it('gives the banner an opt-out and an opt-in, and nothing for a decision that did not change', () => {
    const seen: unknown[] = [];
    const stop = consent.subscribe(() => seen.push(consent.get()));

    analytics.optOut();
    analytics.optOut();
    analytics.optIn();
    analytics.optIn();
    stop();

    expect(seen).toEqual(['denied', 'granted']);
  });

  it('identifies the account again once the visitor opts in', () => {
    analytics.optOut();
    const identify = vi.spyOn(posthog, 'identify');
    const optIn = vi.spyOn(posthog, 'opt_in_capturing');
    // PostHog drops an identify while consent is not given, as cookieless mode must.
    analytics.identify('account-1');
    identify.mockClear();

    analytics.optIn();
    analytics.reset();

    expect(identify).toHaveBeenCalledExactlyOnceWith('account-1');
    expect(optIn.mock.invocationCallOrder[0]).toBeLessThan(identify.mock.invocationCallOrder[0]);
  });
});
