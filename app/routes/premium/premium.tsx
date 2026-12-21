import { useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { leaveFor } from '../../../src/app/shared/leave-for';
import { freeFeatures, premiumPerks } from '../../../src/app/shared/premium/premium-perks';
import { environment } from '../../../src/environments/environment';
import { billing } from '../../account/billing';
import { api, entitlements, features, session } from '../../app-services';
import { HttpError, unwrap } from '../../http/http-error';
import { moduleClasses } from '../../shared/class-names';
import { useHydrated } from '../../shared/defer';
import { Icon } from '../../shared/icon/icon';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { longDate } from '../../shared/long-date';
import { notifications } from '../../shared/toast/notifications';
import { useValue } from '../../store';
import type { Route } from './+types/premium';
import styles from './premium.module.css';

const cx = moduleClasses(styles);

/** How long to keep waiting for the subscription to reach us before saying so, in milliseconds. */
export const CONFIRMATION_TIMEOUT_MS = 30_000;

/** How long to wait between reads while confirming, in milliseconds. */
export const CONFIRMATION_POLL_MS = 2_000;

/** Premium's price is set in US dollars, and both cards write their figure this one way. */
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** The build's base price (`PREMIUM_BASE_PRICE_USD`), or null when the build gives none. */
function basePriceUsd(): number | null {
  const raw = environment.premiumBasePriceUsd;
  const amount = Number(raw);
  return raw && Number.isFinite(amount) ? amount : null;
}

/**
 * Whether the BFF serves the AI projection, asked once as the page is prerendered, so the page a
 * reader without JavaScript gets lists the perks it will actually sell, as Angular's prerender
 * asked (`app.config.server.ts`, the one request it lets through). A build with no BFF to answer
 * lists none it cannot vouch for. Never in the browser: React Router runs it at build time only,
 * and the browser's own read is the features store's.
 */
export async function loader() {
  try {
    const flags = await unwrap(api.GET('/api/v1/features'));
    return { aiProjectionServed: flags.aiProjection };
  } catch {
    return { aiProjectionServed: false };
  }
}

/**
 * A link followed to the page, which has no build-time answer to start from: the page waits for
 * the features store, as Angular's page did on a navigation within the app. Without this React
 * Router would ask the static file of the build's answer, which nginx does not serve.
 */
export function clientLoader() {
  return { aiProjectionServed: null };
}

/** What the Premium card offers this reader (`PremiumPage`'s `cta` says why one answer). */
type Cta =
  | 'signed-out'
  | 'premium'
  | 'granted'
  | 'confirming'
  | 'confirmation-timeout'
  | 'loading'
  | 'error'
  | 'buy'
  | 'coming-soon';

export default function Premium({ loaderData }: Route.ComponentProps) {
  return <PremiumPage aiProjectionServedAtBuild={loaderData.aiProjectionServed} />;
}

export interface PremiumPageProps {
  /**
   * Whether the BFF served the AI projection when the page was prerendered; null on a page a link
   * led to. Stands until the browser's own read has landed, so the page hydrates on the perks it
   * was rendered with.
   */
  readonly aiProjectionServedAtBuild?: boolean | null;
}

/**
 * Premium: Angular's `PremiumComponent` (src/app/premium/), prerendered signed out. The free plan
 * and Premium side by side, what each includes, and the one thing to do about it, whichever plan
 * the reader is on.
 *
 * One page rather than two. The subscription page it replaces said "Premium active" and offered
 * the billing portal under a heading and a perk list the pricing cards already carried, so a
 * subscriber who opened it read the same page twice, and a free account that reached it was told
 * it had no subscription before being sent here anyway. Now the Premium card carries the plan: a
 * stranger is asked to sign in, a free account is offered checkout, and a subscriber sees their
 * status, their next charge or their last day, and the billing portal, in the place the Subscribe
 * button would have been.
 *
 * Two cards rather than one on purpose. A lone Premium card that listed "everything in the free
 * app" as its first perk left the reader to guess what the free app was, and so what they would
 * actually be paying for. Beside the free column, Premium's perks read as the difference.
 */
export function PremiumPage({ aiProjectionServedAtBuild = null }: PremiumPageProps) {
  const [searchParams] = useSearchParams();
  // The page rendered at build time had no query and nobody signed in, so hydrating it shows
  // neither until the page runs (`useHydrated`), as `/register` reads its query.
  const hydrated = useHydrated();
  // Read once, from the address the page was opened at, as Angular's `ngOnInit` read its snapshot.
  const [backFromCheckout] = useState(() => searchParams.get('checkout') === 'success');
  const justSubscribed = hydrated && backFromCheckout;

  const loggedIn = useValue(session.snapshot).loggedIn;
  const entitlement = useValue(entitlements.snapshot);
  const flags = useValue(features.snapshot);
  const aiProjectionServed = flags.settled
    ? flags.flags.aiProjection
    : (aiProjectionServedAtBuild ?? false);
  const perks = premiumPerks(aiProjectionServed);

  const [starting, setStarting] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  /**
   * True while we are back from a completed checkout but the subscription has not reached us yet.
   *
   * Stripe redirects the browser the moment the payment clears and tells our server separately,
   * over a webhook. The redirect usually wins that race, so the first read of the entitlement
   * says the account is on the free plan. Rendering that verdict put a Subscribe button in front
   * of someone who had just paid, directly beneath a banner thanking them for subscribing;
   * reloading a few seconds later put it right. So the free verdict is held back and we keep
   * asking, rather than reporting an absence that is really a race.
   *
   * Held in a ref as well, which the timers read: the poll due as the wait runs out must see the
   * give-up that fired a moment before it, as Angular's signal does. A plan already Premium on
   * arrival (a link followed from a page that had read it) ends the wait before it starts, where
   * Angular's effect ended it as the page first drew.
   */
  const [confirming, setConfirmingState] = useState(
    () => backFromCheckout && !entitlements.snapshot.get().premium,
  );
  const confirmingNow = useRef(confirming);
  const setConfirming = (value: boolean) => {
    confirmingNow.current = value;
    setConfirmingState(value);
  };

  /** Set when the wait ran out. Distinguishes "still on its way" from "never arrived". */
  const [confirmationTimedOut, setConfirmationTimedOut] = useState(false);

  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const giveUpTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stopTimers = () => {
    clearTimeout(pollTimer.current);
    clearTimeout(giveUpTimer.current);
  };

  // Back from checkout or the billing portal, where the plan is exactly what may have just
  // changed, so the page re-reads it rather than trusting what the session loaded earlier. A
  // signed-out visitor has no plan to read, and the store asks nothing for one.
  //
  // Before the first paint, as Angular's `ngOnInit` ran before its first draw: the read marks the
  // plan loading at once, so a page a link led to opens on "Loading your plan" rather than on the
  // plan an earlier page read, a Subscribe button included, for a frame.
  useLayoutEffect(() => {
    let unsubscribe = () => {};
    if (confirmingNow.current) {
      giveUpTimer.current = setTimeout(() => {
        setConfirming(false);
        setConfirmationTimedOut(true);
      }, CONFIRMATION_TIMEOUT_MS);
      const scheduleNextRead = () => {
        pollTimer.current = setTimeout(() => {
          if (!confirmingNow.current) {
            return;
          }
          entitlements.refresh();
          scheduleNextRead();
        }, CONFIRMATION_POLL_MS);
      };
      scheduleNextRead();
      // Whichever read sees it first, the initial one or a poll, ends the wait.
      unsubscribe = entitlements.snapshot.subscribe(() => {
        if (entitlements.snapshot.get().premium && confirmingNow.current) {
          setConfirming(false);
          stopTimers();
        }
      });
    }
    entitlements.refresh();
    return () => {
      unsubscribe();
      stopTimers();
    };
    // Once, as the page arrives and leaves: Angular's `ngOnInit` and `ngOnDestroy`.
  }, []);

  /**
   * What the Premium card offers this reader. One answer rather than a ladder of conditions in
   * the markup, because the states are mutually exclusive and the order between them is the
   * point: a subscriber must never be handed a second Subscribe button, and an entitlement that
   * has not landed yet must not be reported as a free plan.
   */
  const cta = ((): Cta => {
    // While Premium is announced but not sold, every card that would lead to checkout, the
    // sign-in prompt included, says so instead: signing in to reach a disabled button is a
    // detour with nothing at the end of it.
    if (!loggedIn) {
      return environment.premiumComingSoon ? 'coming-soon' : 'signed-out';
    }
    // Premium that was given rather than bought has no subscription behind it, so the portal
    // would open on nothing. 'both' is not one of these: there is still a subscription to manage.
    if (entitlement.premium && entitlement.source === 'grant') {
      return 'granted';
    }
    if (entitlement.premium) {
      return 'premium';
    }
    if (confirming) {
      return 'confirming';
    }
    if (confirmationTimedOut) {
      return 'confirmation-timeout';
    }
    switch (entitlement.loadState) {
      case 'error':
        return 'error';
      case 'loaded':
        return environment.premiumComingSoon ? 'coming-soon' : 'buy';
      default:
        return 'loading';
    }
  })();

  /**
   * Premium's monthly price, from the build. The same figure the prerendered page states, so a
   * reader with JavaScript and one without read one price. Checkout may show it converted into the
   * buyer's own currency.
   */
  const basePrice = basePriceUsd();
  const formattedPrice = basePrice === null ? null : usd.format(basePrice);

  /**
   * The free plan's price, written the way the Premium one is ("$0.00" beside "$4.99"), and the
   * word "Free" when there is no Premium price to match.
   */
  const freePrice = formattedPrice === null ? null : usd.format(0);

  const reload = () => {
    setConfirmationTimedOut(false);
    entitlements.refresh();
  };

  /**
   * Back from Stripe's checkout or portal with the browser's Back button, which restores this page
   * as it was left: the button still busy, and the plan as it stood before whatever was changed
   * there. Both are put right.
   */
  const backFromStripe = () => {
    setStarting(false);
    setOpeningPortal(false);
    entitlements.refresh();
  };

  async function subscribe() {
    setStarting(true);
    let response;
    try {
      response = await billing.startCheckout();
    } catch (error) {
      setStarting(false);
      // 409: the account already has a live subscription, say one started in another tab a
      // moment ago. The BFF refused a second checkout, so nothing was charged, and reading the
      // plan again turns this card into the subscriber's view, which says the rest.
      if (error instanceof HttpError && error.status === 409) {
        entitlements.refresh();
        return;
      }
      // No "please try again". The BFF answers 502 here, and it does so for faults on our
      // side: a misconfigured payment provider, a key that stopped working. Retrying that
      // never helps, and at a payment step the thing worth saying is that no money moved.
      notifications.error('Checkout could not be started. Nothing was charged.');
      return;
    }
    leaveFor(response.checkoutUrl, backFromStripe);
  }

  async function manageBilling() {
    setOpeningPortal(true);
    let response;
    try {
      response = await billing.openPortal();
    } catch {
      setOpeningPortal(false);
      // Same reasoning as the checkout message: this fails when something on our side is
      // wrong, so the useful thing to say is that the subscription itself is untouched.
      notifications.error(
        'The billing portal could not be opened. Your subscription is unchanged, and we have been notified.',
      );
      return;
    }
    leaveFor(response.portalUrl, backFromStripe);
  }

  return (
    <app-premium>
      <section className={cx('premium-page')}>
        <header className={cx('premium-header')}>
          <h1 className={cx('premium-title')}>
            SlapStat <span className={cx('premium-title-accent')}>Premium</span>
          </h1>
          <p className={cx('premium-sub')}>One monthly plan. Cancel anytime.</p>
        </header>

        {/* Straight after checkout. Once the subscription has landed, the welcome; until then,
            only the thanks, and the card below says what is true at that moment. */}
        {justSubscribed &&
          (entitlement.premium ? (
            <section className={cx('checkout-welcome')} role="status">
              <h2 className={cx('checkout-welcome-title')}>Welcome to Premium</h2>
              <p className={cx('checkout-welcome-text')}>
                Thanks for subscribing. Premium is now active.
              </p>
            </section>
          ) : (
            <p className={cx('checkout-thanks')} role="status">
              Thanks for subscribing.
            </p>
          ))}

        <div className={cx('plans')}>
          <article className={cx('plan-card plan-card--free')}>
            <div className={cx('plan-head')}>
              <h2 className={cx('plan-name')}>Free</h2>
              <p className={cx('plan-price')}>
                <span className={cx('plan-price-amount')}>{freePrice ?? 'Free'}</span>
              </p>
            </div>
            <ul className={cx('plan-perks')}>
              {freeFeatures().map((feature) => (
                <li key={feature}>
                  <Icon name="check" className={cx('perk-check')} />
                  {feature}
                </li>
              ))}
            </ul>
            <div className={cx('plan-cta')}>
              <FreePlanAction loggedIn={loggedIn} premium={entitlement.premium} />
              <p className={cx('plan-note')}>No card required. No time limit.</p>
            </div>
          </article>

          <article className={cx('plan-card plan-card--premium')}>
            <div className={cx('plan-head')}>
              <h2 className={cx('plan-name plan-name--premium')}>Premium</h2>
              <p className={cx('plan-price')}>
                {formattedPrice ? (
                  <>
                    <span className={cx('plan-price-amount')}>{formattedPrice}</span>
                    <span className={cx('plan-price-period')}>per month</span>
                  </>
                ) : (
                  <span className={cx('plan-tagline')}>
                    Your exact price is confirmed at checkout.
                  </span>
                )}
              </p>
            </div>

            <ul className={cx('plan-perks plan-perks--premium')}>
              <li>
                <Icon name="check" className={cx('perk-check')} />
                <span className={cx('perk-title')}>Everything in Free</span>
              </li>
              {perks.map((perk) => (
                <li key={perk.title}>
                  <Icon name="check" className={cx('perk-check')} />
                  <span className={cx('perk-title')}>{perk.title}</span>
                  {perk.description && <span className={cx('perk-desc')}>{perk.description}</span>}
                </li>
              ))}
            </ul>

            {/* The plan and the one thing to do about it, in the same place for everyone: the
                way in for an account without Premium, the billing portal for one that has it. */}
            <div className={cx('plan-cta')}>
              <PlanAction
                cta={cta}
                currentPeriodEnd={entitlement.currentPeriodEnd}
                cancelAtPeriodEnd={entitlement.cancelAtPeriodEnd}
                premiumUntil={entitlement.premiumUntil}
                starting={starting}
                openingPortal={openingPortal}
                onSubscribe={() => void subscribe()}
                onManageBilling={() => void manageBilling()}
                onReload={reload}
              />
            </div>
          </article>
        </div>
      </section>
    </app-premium>
  );
}

/** The free card's footer: the way in for a stranger, or where this account stands. */
function FreePlanAction({
  loggedIn,
  premium,
}: {
  readonly loggedIn: boolean;
  readonly premium: boolean;
}) {
  if (!loggedIn) {
    return (
      <AppLink to="/register" className={cx('btn btn-secondary btn-lg btn-block')}>
        Create a free account
      </AppLink>
    );
  }
  return premium ? (
    <p className={cx('plan-current')}>Included in Premium</p>
  ) : (
    <p className={cx('plan-current')}>Your current plan</p>
  );
}

/** A subscription's next charge, or its last day once it has been cancelled. */
function SubscriptionTerms({
  currentPeriodEnd,
  cancelAtPeriodEnd,
}: {
  readonly currentPeriodEnd: string | null;
  readonly cancelAtPeriodEnd: boolean;
}) {
  if (!cancelAtPeriodEnd) {
    return (
      currentPeriodEnd && (
        <p className={cx('plan-state')}>Renews on {longDate(currentPeriodEnd)}.</p>
      )
    );
  }
  return currentPeriodEnd ? (
    <p className={cx('plan-state plan-state--ending')}>
      Cancelled. Premium stays active until {longDate(currentPeriodEnd)}, with no further charges.
    </p>
  ) : (
    <p className={cx('plan-state plan-state--ending')}>
      Cancelled. Premium stays active until your paid period ends, with no further charges.
    </p>
  );
}

interface PlanActionProps {
  readonly cta: Cta;
  readonly currentPeriodEnd: string | null;
  readonly cancelAtPeriodEnd: boolean;
  readonly premiumUntil: string | null;
  readonly starting: boolean;
  readonly openingPortal: boolean;
  readonly onSubscribe: () => void;
  readonly onManageBilling: () => void;
  readonly onReload: () => void;
}

/** The Premium card's footer, case by case: Angular's `@switch (cta())`. */
function PlanAction({
  cta,
  currentPeriodEnd,
  cancelAtPeriodEnd,
  premiumUntil,
  starting,
  openingPortal,
  onSubscribe,
  onManageBilling,
  onReload,
}: PlanActionProps) {
  switch (cta) {
    case 'signed-out':
      return (
        <>
          <AppLink to="/login" className={cx('btn btn-primary btn-lg btn-block')}>
            Sign in to subscribe
          </AppLink>
          <p className={cx('plan-note')}>
            New here? <AppLink to="/register">Create a free account</AppLink> first.
          </p>
        </>
      );
    case 'premium':
      return (
        <>
          <div className={cx('plan-lead')}>
            <p className={cx('plan-status')}>
              <span className={cx('status status-ok')}>Premium active</span>
            </p>
            <SubscriptionTerms
              currentPeriodEnd={currentPeriodEnd}
              cancelAtPeriodEnd={cancelAtPeriodEnd}
            />
          </div>
          <button
            type="button"
            className={cx('btn btn-secondary btn-lg btn-block')}
            disabled={openingPortal}
            onClick={onManageBilling}
          >
            {openingPortal ? (
              <LoadingIndicator variant="inline" label="Opening" />
            ) : (
              'Manage subscription'
            )}
          </button>
          <p className={cx('plan-note')}>
            Change your card, get receipts or cancel. Charges show as LINK.COM.
          </p>
        </>
      );
    case 'granted':
      return (
        <div className={cx('plan-lead')}>
          <p className={cx('plan-status')}>
            <span className={cx('status status-ok')}>Premium active</span>
          </p>
          {premiumUntil ? (
            <p className={cx('plan-state')}>
              Given to you free until {longDate(premiumUntil)}. Nothing to pay or cancel.
            </p>
          ) : (
            <p className={cx('plan-state')}>Given to you free. Nothing to pay or cancel.</p>
          )}
        </div>
      );
    case 'confirming':
      return (
        <div className={cx('plan-lead')}>
          <p className={cx('plan-status')}>
            <span className={cx('status status-pending')}>Confirming</span>
          </p>
          <p className={cx('plan-state')}>
            Your payment went through. Confirmation usually takes a few seconds.
          </p>
        </div>
      );
    case 'confirmation-timeout':
      return (
        <>
          <div className={cx('plan-lead')}>
            <p className={cx('plan-status')}>
              <span className={cx('status status-pending')}>Confirming</span>
            </p>
            <p className={cx('plan-state')}>
              Your payment went through, but confirmation hasn't arrived yet. If this still shows in
              a few minutes, email <a href="mailto:info@slapstat.com">info@slapstat.com</a>.
            </p>
          </div>
          <button
            type="button"
            className={cx('btn btn-secondary btn-lg btn-block')}
            onClick={onReload}
          >
            Check again
          </button>
        </>
      );
    case 'error':
      return (
        <>
          <div className={cx('plan-lead')}>
            <p className={cx('plan-state plan-state--error')} role="alert">
              Couldn't load your plan.
            </p>
          </div>
          <button
            type="button"
            className={cx('btn btn-secondary btn-lg btn-block')}
            onClick={onReload}
          >
            Try again
          </button>
        </>
      );
    case 'loading':
      // No Subscribe button until the plan is known: offered to a subscriber whose entitlement
      // has not landed yet, it starts a second checkout for what they already pay for.
      return (
        <div className={cx('plan-lead')}>
          <p className={cx('plan-state')}>
            <LoadingIndicator variant="inline" label="Loading your plan" />
          </p>
        </div>
      );
    case 'coming-soon':
      return (
        <>
          <button type="button" className={cx('btn btn-primary btn-lg btn-block')} disabled>
            Subscribe
          </button>
          <p className={cx('plan-note')}>Subscriptions open soon.</p>
        </>
      );
    case 'buy':
      return (
        <>
          <button
            type="button"
            className={cx('btn btn-primary btn-lg btn-block')}
            disabled={starting}
            onClick={onSubscribe}
          >
            {starting ? <LoadingIndicator variant="inline" label="Starting" /> : 'Subscribe'}
          </button>
          <p className={cx('plan-note')}>Secure checkout through Stripe. Cancel anytime.</p>
        </>
      );
  }
}
