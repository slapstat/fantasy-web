import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../src/environments/environment';
import type { EntitlementSnapshot } from '../../account/entitlement-store';
import { billing } from '../../account/billing';
import { api, entitlements, features } from '../../app-services';
import { NO_FEATURES } from '../../features/features';
import { HttpError } from '../../http/http-error';
import { notifications } from '../../shared/toast/notifications';
import { renderAt } from '../../testing/render-at';
import { signIn } from '../../testing/session';
import { loader, PremiumPage } from './premium';

// Angular's premium.spec.ts, case for case. Where Angular's spec calls the component's
// `subscribe` or `manageBilling`, this one clicks the button that calls it.

/** What the browser fires when Back brings a page back out of its back/forward cache. */
function restoreFromBackForwardCache(): void {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: true });
  act(() => {
    window.dispatchEvent(event);
  });
}

/** The free plan, read. */
const FREE: EntitlementSnapshot = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
  loadState: 'loaded',
};

/** A plan as the page reads it, `FREE` with whatever the case changes. */
const setPlan = (plan: Partial<EntitlementSnapshot> = {}) =>
  act(() => entitlements.snapshot.set({ ...FREE, ...plan }));

describe('PremiumPage', () => {
  const realLocation = window.location;
  let startCheckout: MockInstance<typeof billing.startCheckout>;
  let openPortal: MockInstance<typeof billing.openPortal>;
  let refresh: MockInstance<typeof entitlements.refresh>;
  let error: MockInstance<typeof notifications.error>;

  beforeEach(() => {
    startCheckout = vi.spyOn(billing, 'startCheckout');
    openPortal = vi.spyOn(billing, 'openPortal');
    refresh = vi.spyOn(entitlements, 'refresh').mockImplementation(() => {});
    error = vi.spyOn(notifications, 'error').mockImplementation(() => {});
    signIn();
    entitlements.snapshot.set(FREE);
    features.snapshot.set({ settled: true, flags: { ...NO_FEATURES, aiProjection: true } });
    environment.premiumBasePriceUsd = '4.99';
    Object.defineProperty(window, 'location', { configurable: true, value: { href: '' } });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
    entitlements.snapshot.set({ ...FREE, loadState: 'idle' });
    features.snapshot.set({ settled: false, flags: NO_FEATURES });
    vi.restoreAllMocks();
  });

  /** The page at /premium, or at /premium with the query `search`. */
  const render = (search = '') => renderAt(<PremiumPage />, `/premium${search}`);

  const premiumCard = () => document.querySelector<HTMLElement>('.plan-card--premium')!;
  const ctaButton = () =>
    document.querySelector<HTMLButtonElement>('.plan-card--premium .plan-cta button')!;

  /**
   * Premium given by an admin has no subscription behind it, so the billing portal would open on
   * nothing. The page has to say where the membership came from and offer no way to manage it.
   */
  it('says Premium was given, and offers no portal, when nothing was paid for it', () => {
    entitlements.snapshot.set({
      ...FREE,
      premium: true,
      source: 'grant',
      premiumUntil: '2026-11-09T00:00:00Z',
    });

    const { container } = render();

    expect(container.textContent).toContain('Given to you free until');
    expect(container.textContent).not.toContain('Manage subscription');
  });

  it('gives Subscribe back when the visitor comes back from checkout without paying', async () => {
    startCheckout.mockResolvedValue({ checkoutUrl: 'https://checkout.example/go' });
    render();

    await userEvent.click(ctaButton());
    expect(window.location.href).toEqual('https://checkout.example/go');
    expect(ctaButton().disabled).toBe(true);

    restoreFromBackForwardCache();

    expect(ctaButton().disabled).toBe(false);
    expect(ctaButton().textContent).toContain('Subscribe');
  });

  it('shows a Subscribe button for a signed-in user without Premium', () => {
    const { container } = render();

    expect(container.textContent).toContain('Subscribe');
  });

  it('prompts a signed-out user to sign in', () => {
    signIn({ loggedIn: false });

    const { container } = render();

    expect(container.textContent).toContain('Sign in to subscribe');
  });

  /**
   * Premium is announced before it is sold. Whoever would have been offered checkout, or asked to
   * sign in for it, gets a disabled Subscribe button and the note instead; a subscriber or a
   * granted account still sees their own plan.
   */
  describe('while Premium is coming soon', () => {
    beforeEach(() => {
      environment.premiumComingSoon = true;
    });

    afterEach(() => {
      environment.premiumComingSoon = false;
    });

    it('disables Subscribe for a signed-in user without Premium, and says why', async () => {
      render();

      const button = ctaButton();
      expect(button.textContent).toContain('Subscribe');
      expect(button.disabled).toBe(true);
      expect(document.querySelector('.plan-card--premium .plan-cta')!.textContent).toContain(
        'Subscriptions open soon.',
      );

      await userEvent.click(button);
      expect(startCheckout).not.toHaveBeenCalled();
    });

    it('offers a signed-out visitor the same note rather than a way to sign in for it', () => {
      signIn({ loggedIn: false });

      render();

      const cta = document.querySelector<HTMLElement>('.plan-card--premium .plan-cta')!;
      expect(cta.textContent).toContain('Subscriptions open soon.');
      expect(cta.textContent).not.toContain('Sign in to subscribe');
    });

    it('still shows a subscriber their plan', () => {
      entitlements.snapshot.set({ ...FREE, premium: true });

      render();

      expect(premiumCard().textContent).toContain('Premium active');
      expect(premiumCard().textContent).not.toContain('Subscriptions open soon.');
    });
  });

  // The perks are the page's argument, so both columns have to actually say something: the
  // free plan by name, and Premium as a list of things rather than "features as they roll out".
  it('lists what the free plan has and what Premium adds to it', () => {
    const { container } = render();

    expect(container.querySelectorAll('.plan-card--free .plan-perks li').length).toBeGreaterThan(2);
    expect(container.textContent).toContain('Everything in Free');
    expect(container.textContent).toContain('AI projection');
  });

  it('redirects to the checkout URL when Subscribe is clicked', async () => {
    startCheckout.mockResolvedValue({ checkoutUrl: 'https://checkout.example/go' });
    render();

    await userEvent.click(
      document.querySelector<HTMLButtonElement>('.plan-card--premium .btn-primary')!,
    );

    expect(startCheckout).toHaveBeenCalled();
    expect(window.location.href).toEqual('https://checkout.example/go');
  });

  // The page reads the entitlement again on arrival because it is where checkout and the
  // billing portal come back to, and the plan is the thing they may just have changed.
  it('re-reads the plan on arrival', () => {
    render();

    expect(refresh).toHaveBeenCalled();
  });

  /**
   * The whole reason the subscription page is gone: a subscriber who opens this one has to find
   * their subscription here, and must never be handed a second checkout for a plan they already
   * pay for.
   */
  describe('for a subscriber', () => {
    beforeEach(() => entitlements.snapshot.set({ ...FREE, premium: true }));

    it('replaces Subscribe with the way into the billing portal', async () => {
      openPortal.mockResolvedValue({ portalUrl: 'https://portal.example/go' });

      render();
      expect(premiumCard().textContent).toContain('Premium active');
      expect(premiumCard().textContent).not.toContain('Subscribe');

      await userEvent.click(ctaButton());

      expect(openPortal).toHaveBeenCalled();
      expect(window.location.href).toEqual('https://portal.example/go');
    });

    /**
     * Back from Stripe restores this page from the back/forward cache exactly as it was left, so
     * the button stood disabled at "Opening" until the page was reloaded.
     */
    it('gives the portal button back, and re-reads the plan, when the visitor comes back', async () => {
      openPortal.mockResolvedValue({ portalUrl: 'https://portal.example/go' });
      render();

      await userEvent.click(ctaButton());
      expect(ctaButton().disabled).toBe(true);
      refresh.mockClear();

      restoreFromBackForwardCache();

      expect(ctaButton().disabled).toBe(false);
      expect(ctaButton().textContent).toContain('Manage subscription');
      expect(refresh).toHaveBeenCalled();
    });

    it('says when the next charge falls', () => {
      setPlan({ premium: true, currentPeriodEnd: '2026-10-07T09:00:00Z' });

      const { container } = render();

      expect(container.textContent).toContain('Renews on October 7, 2026');
    });

    it('says when a cancelled subscription ends, and that nothing more is charged', () => {
      setPlan({ premium: true, cancelAtPeriodEnd: true, currentPeriodEnd: '2026-10-07T09:00:00Z' });

      const { container } = render();

      const text = container.textContent;
      expect(text).toContain('Premium stays active until October 7, 2026');
      expect(text).toContain('with no further charges');
      expect(text).not.toContain('Renews on');
    });

    /**
     * Opening the portal fails when something on our side is wrong, never because the user did
     * anything, so the copy says what is safe rather than telling them to retry: the
     * subscription is untouched. Pinned so that promise cannot quietly stop being true.
     */
    it('says the subscription is unchanged when the portal cannot be opened', async () => {
      openPortal.mockRejectedValue(new Error('502'));

      render();
      await userEvent.click(ctaButton());

      expect(error).toHaveBeenCalledWith(expect.stringContaining('Your subscription is unchanged'));
      expect(error).not.toHaveBeenCalledWith(expect.stringContaining('try again'));
    });
  });

  /**
   * The plan is read per visit, and a Subscribe button rendered before that read lands would sell
   * a subscriber the plan they already have. So nothing is offered until the plan is known.
   */
  it('offers nothing until the plan has been read', () => {
    entitlements.snapshot.set({ ...FREE, loadState: 'loading' });

    render();

    const pending = document.querySelector('.plan-lead app-loading-indicator')!;
    expect(pending.textContent).toEqual('Loading your plan');
    expect(premiumCard().contains(pending)).toBe(true);
    expect(premiumCard().textContent).not.toContain('Subscribe');
  });

  it('offers a way to try again when the plan cannot be read', () => {
    entitlements.snapshot.set({ ...FREE, loadState: 'error' });

    render();

    expect(premiumCard().textContent).toContain("Couldn't load your plan");
    expect(premiumCard().textContent).not.toContain('Subscribe');
  });

  describe('back from checkout', () => {
    /**
     * Stripe redirects the browser the moment the payment clears and tells our server separately.
     * The redirect wins, so the first read still says free plan. Offering Subscribe there put a
     * second checkout in front of someone who had just paid, under a banner thanking them for
     * subscribing.
     */
    it('does not offer a just-paid account a second checkout while confirmation is coming', () => {
      render('?checkout=success');

      expect(premiumCard().textContent).toContain('Confirming');
      expect(premiumCard().textContent).not.toContain('Subscribe');
    });

    /**
     * The welcome waits until the subscription has actually landed: before that the page cannot
     * vouch that Premium is active.
     */
    it('welcomes a new subscriber once the subscription lands', () => {
      const { container } = render('?checkout=success');
      expect(container.textContent).not.toContain('Welcome to Premium');

      setPlan({ premium: true });

      expect(container.textContent).toContain('Welcome to Premium');
      expect(container.querySelectorAll('.checkout-welcome a')).toHaveLength(0);
      expect(premiumCard().textContent).toContain('Premium active');
      expect(premiumCard().textContent).not.toContain('Confirming');
    });

    /**
     * The webhook that grants Premium can land seconds after the redirect, so the page keeps asking
     * until it does, and stops asking once it has.
     */
    it('keeps reading the plan until the subscription lands, then stops', () => {
      vi.useFakeTimers();
      try {
        render('?checkout=success');
        expect(refresh).toHaveBeenCalledTimes(1);

        act(() => {
          vi.advanceTimersByTime(2_000);
        });
        expect(refresh).toHaveBeenCalledTimes(2);

        setPlan({ premium: true });
        act(() => {
          vi.advanceTimersByTime(10_000);
        });
        expect(refresh).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // Only the return from checkout is a race. An ordinary visit with no subscription is a fact,
  // and hiding it behind "confirming" would leave a free account with no way to subscribe.
  it('still offers checkout to an ordinary account with no subscription', () => {
    render();

    expect(premiumCard().textContent).toContain('Subscribe');
    expect(premiumCard().textContent).not.toContain('Confirming');
  });

  /**
   * The price comes from the build, the same figure the prerendered page states, so a reader with
   * JavaScript and one without are quoted one price. The free card writes its zero the same way.
   */
  it("quotes the build's price, and prices the free plan to match", () => {
    render();

    expect(document.querySelector('.plan-card--premium .plan-price-amount')!.textContent).toEqual(
      '$4.99',
    );
    expect(document.querySelector('.plan-card--free .plan-price-amount')!.textContent).toEqual(
      '$0.00',
    );
  });

  // A build with no price has no figure to match, so the free card says the word, and the Premium
  // card says where the price will be confirmed rather than inventing one.
  it('says where the price is confirmed when the build has none', () => {
    environment.premiumBasePriceUsd = '';

    render();

    expect(document.querySelector('.plan-card--premium .plan-price')!.textContent).toEqual(
      'Your exact price is confirmed at checkout.',
    );
    expect(document.querySelector('.plan-card--free .plan-price-amount')!.textContent).toEqual(
      'Free',
    );
  });

  /**
   * The BFF answers 502 when the payment provider is misconfigured, which is a fault on our
   * side. Telling the user to try again would send them at something that cannot work, so the
   * promise the copy makes instead is that no money moved. Pinned, because that promise going
   * stale would be a lie told at a payment step.
   */
  it('says nothing was charged when checkout cannot be started', async () => {
    startCheckout.mockRejectedValue(new Error('502'));

    render();
    await userEvent.click(ctaButton());

    expect(error).toHaveBeenCalledWith(expect.stringContaining('Nothing was charged'));
    expect(error).not.toHaveBeenCalledWith(expect.stringContaining('try again'));
  });

  /**
   * A second tab, or a page left open, can ask for a checkout the account no longer needs. The BFF
   * refuses it with 409 so nobody pays twice, and the page reads the plan again so the card shows
   * the subscription, rather than an error about a checkout that should never have started.
   */
  it('shows the subscription instead of an error when the account already has one', async () => {
    startCheckout.mockRejectedValue(new HttpError(409, '/api/v1/billing/checkout-session'));

    render();
    refresh.mockClear();
    await userEvent.click(ctaButton());

    expect(refresh).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
  // Beyond Angular's spec: what React does on its own to keep Angular's behaviour.

  describe('back from checkout, when confirmation never comes', () => {
    /**
     * Angular's page gives up after 30 s, and its last poll, due the same moment, loses to the
     * give-up set before it: two reads on arrival here are one (the shell's is the other), then
     * one every 2 s until 28 s.
     */
    it('stops reading at 30 s, says so, and reads once more when asked to', async () => {
      vi.useFakeTimers();
      try {
        render('?checkout=success');

        act(() => {
          vi.advanceTimersByTime(30_000);
        });

        expect(refresh).toHaveBeenCalledTimes(15);
        expect(premiumCard().textContent).toContain("confirmation hasn't arrived yet");
        act(() => {
          vi.advanceTimersByTime(10_000);
        });
        expect(refresh).toHaveBeenCalledTimes(15);
      } finally {
        vi.useRealTimers();
      }

      await userEvent.click(screen.getByRole('button', { name: 'Check again' }));

      // One read, and no more waiting: as in Angular, a plan that still reads free is then
      // offered as one.
      expect(refresh).toHaveBeenCalledTimes(16);
      expect(premiumCard().textContent).not.toContain("confirmation hasn't arrived yet");
      expect(premiumCard().textContent).toContain('Subscribe');
    });

    it('stops reading when the page is left', () => {
      vi.useFakeTimers();
      try {
        const { unmount } = render('?checkout=success');
        unmount();

        act(() => {
          vi.advanceTimersByTime(10_000);
        });

        expect(refresh).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  /**
   * The page prerendered at build time lists the perks the BFF served then, and hydrating keeps
   * them until the browser's own read lands, so a reader without JavaScript and one with it are
   * sold the same thing, and nothing blinks as the page comes alive.
   */
  describe('before the features have been read in the browser', () => {
    beforeEach(() => features.snapshot.set({ settled: false, flags: NO_FEATURES }));

    it('sells what the build was told is served', () => {
      const { container } = renderAt(<PremiumPage aiProjectionServedAtBuild />, '/premium');

      expect(container.textContent).toContain('AI projection');

      act(() => features.snapshot.set({ settled: true, flags: NO_FEATURES }));

      expect(container.textContent).not.toContain('AI projection');
    });

    it('sells nothing it was not told of, on a page a link led to', () => {
      const { container } = renderAt(<PremiumPage aiProjectionServedAtBuild={null} />, '/premium');

      expect(container.textContent).not.toContain('AI projection');
    });
  });
});

describe('loader', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Run at build time only, where it asks the BFF the one thing the page needs of it.
  it('asks which features are served, for the perks the prerendered page lists', async () => {
    vi.spyOn(api, 'GET').mockResolvedValue({
      data: { ...NO_FEATURES, aiProjection: true },
      response: new Response(null, { status: 200 }),
    });

    expect(await loader()).toEqual({ aiProjectionServed: true });
  });

  it('lists no perk it cannot vouch for when nothing answers', async () => {
    vi.spyOn(api, 'GET').mockRejectedValue(new TypeError('fetch failed'));

    expect(await loader()).toEqual({ aiProjectionServed: false });
  });
});
