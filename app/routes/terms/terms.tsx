import { crawlMeta } from '../../crawl/crawl-meta';
import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import type { Route } from './+types/terms';
import styles from './terms.module.css';

const cx = moduleClasses(styles);

const lastUpdated = '17 September 2026';

/** The page's title, description and canonical link, from the indexable pages both apps share. */
export function meta({ location }: Route.MetaArgs) {
  return crawlMeta('/terms', location.pathname);
}

/**
 * Terms and conditions: Angular's `TermsComponent` (src/app/terms/), prerendered.
 *
 * Static, public and unguarded, like the privacy policy: a payment provider's website review
 * requires terms, a refund policy and visible pricing to be reachable without an account, and a
 * customer deciding whether to pay has to be able to read them before they do. The refund policy
 * is a section here (`#refunds`), and `/refunds` redirects to it, so the refund wording has one
 * home.
 *
 * The content describes what actually happens, not what a template says might. If the
 * subscription mechanics change, this page changes with them.
 */
function Conditions() {
  return (
    <div className={cx('terms')}>
      <h1 className={cx('terms__title')}>Terms and conditions</h1>
      <p className={cx('terms__updated')}>Last updated {lastUpdated}</p>
      <p className={cx('terms__lead')}>
        These terms govern your use of SlapStat, including any paid features or subscriptions. By
        using SlapStat, you agree to these terms and our{' '}
        <AppLink to="/privacy">Privacy Policy</AppLink>.
      </p>
      <h2>Service</h2>
      <p>
        SlapStat is operated by Alexander Berglund, based in Sweden. For questions about the
        service, contact <a href="mailto:info@slapstat.com">info@slapstat.com</a>.
      </p>
      <p>
        SlapStat provides statistical information, estimates, and other content for informational
        purposes. Such information may be inaccurate or incomplete and should not be relied upon as
        financial, betting, or professional advice.
      </p>
      <h2>Accounts</h2>
      <p>
        You are responsible for keeping your account credentials secure and for activity carried out
        through your account. You may not access another person's account or use SlapStat in a way
        that interferes with the service or other users.
      </p>
      <p>
        We may suspend or terminate accounts that materially breach these terms or misuse the
        service.
      </p>
      <h2>Premium</h2>
      <p>
        Premium is a monthly subscription that renews automatically until cancelled. Its price is
        shown on the <AppLink to="/premium">Premium page</AppLink> and includes any sales tax or
        VAT. Checkout may show it converted into your currency.
      </p>
      <p>
        Premium is sold through Link, a Stripe service that acts as the merchant of record. Payments
        show as LINK.COM on your statement, and <a href="https://link.com/terms">Link's terms</a>{' '}
        also apply to your purchase.
      </p>
      <h2 id="refunds">Cancelling and refunds</h2>
      <h3>Cancelling</h3>
      <p>
        You can cancel at any time. On the Premium page, choose Manage subscription and cancel in
        the billing portal. Premium stays active until the end of the period you've paid for, and
        you won't be charged again.
      </p>
      <p>Cancelling stops future payments. It doesn't refund a payment you've already made.</p>
      <h3>Your first payment</h3>
      <p>
        If Premium isn't right for you, ask within 14 days of your first payment and we'll refund it
        in full. You don't need to give a reason.
      </p>
      <h3>Renewals</h3>
      <p>
        Monthly renewals aren't refunded once the new period has started, except in the cases below.
        To avoid the next charge, cancel before your renewal date.
      </p>
      <h3>Charges we always refund</h3>
      <ul>
        <li>A payment taken after you cancelled.</li>
        <li>A second payment for the same period.</li>
        <li>A payment you didn't authorise.</li>
      </ul>
      <h3>If SlapStat shuts down</h3>
      <p>
        If SlapStat is discontinued while you have an active Premium subscription, you will receive
        a refund for any unused portion of the period already paid for, unless otherwise required by
        law.
      </p>
      <h3>Asking for a refund</h3>
      <p>
        Email <a href="mailto:info@slapstat.com">info@slapstat.com</a> from the address on your
        SlapStat account and tell us which payment you mean, or ask through{' '}
        <a href="https://support.link.com/topics/sold-through-link">Link's support</a>. The money
        goes back to the payment method you used. How long it takes to show depends on your bank or
        card issuer.
      </p>
      <p>When a payment is refunded, the Premium it paid for ends.</p>
      <h2>Acceptable use</h2>
      <p>
        You may not scrape, crawl, or otherwise access SlapStat or its data in bulk or through
        automated means, circumvent access restrictions, resell or commercially redistribute the
        service or its content, or use the service unlawfully.
      </p>
      <h2>Availability and changes</h2>
      <p>
        SlapStat is provided on an “as available” basis without any guarantee of uninterrupted
        availability. We may modify, suspend, or discontinue the service or any part of it at any
        time.
      </p>
      <h2>Liability</h2>
      <p>
        To the extent permitted by law, SlapStat is not liable for indirect or consequential losses,
        or for losses arising from reliance on information or estimates provided by the service.
      </p>
      <p>
        Nothing in these terms excludes or limits liability or consumer rights that cannot legally
        be excluded or limited.
      </p>
      <h2>Changes to these terms</h2>
      <p>
        We may update these terms from time to time. If we make a material change affecting your
        rights or obligations, we will provide reasonable notice before the change takes effect.
      </p>
      <h2>Governing law</h2>
      <p>
        These terms are governed by Swedish law, subject to any mandatory consumer protection laws
        that apply to you.
      </p>
    </div>
  );
}

/** Angular's `<app-terms>` element, with the terms in it. */
export default function Terms() {
  return (
    <app-terms>
      <Conditions />
    </app-terms>
  );
}
