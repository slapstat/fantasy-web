import { crawlMeta } from '../../crawl/crawl-meta';
import { moduleClasses } from '../../shared/class-names';
import type { Route } from './+types/privacy';
import styles from './privacy.module.css';

const cx = moduleClasses(styles);

const lastUpdated = '17 September 2026';

/** The page's title, description and canonical link, from the indexable pages both apps share. */
export function meta({ location }: Route.MetaArgs) {
  return crawlMeta('/privacy', location.pathname);
}

/**
 * Static privacy policy: Angular's `PrivacyComponent` (src/app/privacy/), prerendered.
 *
 * Public and unguarded, like the terms: consent has to be informed, so the policy must be
 * readable from the cookie banner before anyone has agreed to anything, and a payment
 * provider's website review expects it reachable without an account.
 *
 * The content describes what the code actually does: the tables in db-service, the categories
 * of processor we really send data to, and the storage we really set. If any of those change,
 * this page has to change with them; it is not boilerplate, and a stale privacy policy is worse
 * than none. The spec pins the parts that would silently rot: the controller and contact, the
 * named third parties, the consent gate on analytics, and the promises about retention.
 */
function Policy() {
  return (
    <div className={cx('privacy')}>
      <h1 className={cx('privacy__title')}>Privacy policy</h1>
      <p className={cx('privacy__updated')}>Last updated {lastUpdated}</p>
      <p className={cx('privacy__lead')}>
        This Privacy Policy explains how SlapStat collects and uses personal data when you use the
        service.
      </p>
      <h2>Who is responsible</h2>
      <p>
        SlapStat is operated by Alexander Berglund, based in Sweden. Alexander Berglund is the
        controller of your personal data.
      </p>
      <p>
        For privacy questions or to exercise your rights, contact{' '}
        <a href="mailto:privacy@slapstat.com">privacy@slapstat.com</a>.
      </p>
      <h2>What we collect</h2>
      <p>We collect only the information needed to operate and improve SlapStat.</p>
      <h3>Account information</h3>
      <p>
        When you create an account, we collect your email address and account information such as
        your account ID, account status, and creation date. We use this to provide and secure your
        account and to communicate with you about the service.
      </p>
      <p>
        If you sign in with Google or Facebook, we store the account identifier they provide. If you
        add a username or a profile picture, we store those too.
      </p>
      <h3>Saved data</h3>
      <p>
        We store the projections and settings you save in SlapStat. A saved projection may include a
        league name and league identifier, as well as team names entered or edited by you.
      </p>
      <p>
        If you connect Yahoo Fantasy, we store your Yahoo user ID where provided by Yahoo, together
        with encrypted access and refresh tokens needed to maintain the connection. League and team
        data is retrieved from Yahoo when needed and is not otherwise stored by SlapStat. League and
        team information may become part of a saved projection when you use it to set up a draft.
      </p>
      <p>
        If you add your ESPN cookies (espn_s2 and SWID) to read a private ESPN league, we store them
        encrypted and use them only to read your leagues from ESPN.
      </p>
      <p>
        When you share a projection, anyone with the link can see it, together with your username.
      </p>
      <h3>Payments</h3>
      <p>
        Premium is sold through Link, a Stripe service that acts as the merchant of record. Stripe
        processes your payment details under{' '}
        <a href="https://link.com/privacy-center">its own privacy policy</a>. SlapStat never
        receives your card details.
      </p>
      <p>
        We store your subscription's status and renewal date, and the customer and subscription
        identifiers Stripe gives us. If your email address is verified, we send it to Stripe to fill
        in checkout.
      </p>
      <h3>Analytics</h3>
      <p>
        If you consent to analytics cookies, we use PostHog to understand how the service is used
        and to improve it. Analytics data may be associated with your SlapStat account when you are
        signed in. If you do not consent, we do not set analytics cookies.
      </p>
      <h3>Communications</h3>
      <p>
        If you contact us by email, we process the contents of your message and your contact details
        to respond to you and handle your request.
      </p>
      <p>
        If you send feedback from SlapStat, we store your message, the page you sent it from, your
        email address and your account ID in a private GitHub repository, so we can act on it and
        reply to you.
      </p>
      <h2>Why we use your data</h2>
      <p>We process personal data to:</p>
      <ul>
        <li>provide and secure SlapStat and your account;</li>
        <li>provide features you request, including third-party integrations;</li>
        <li>process Premium subscriptions and payments;</li>
        <li>communicate with you about your account or requests;</li>
        <li>understand and improve the service where you have consented to analytics; and</li>
        <li>comply with legal obligations and protect the service against misuse.</li>
      </ul>
      <p>
        Depending on the purpose, our legal basis is performance of a contract, our legitimate
        interests, compliance with a legal obligation, or your consent.
      </p>
      <h2>Who we share it with</h2>
      <p>We do not sell your personal data or use it for third-party advertising.</p>
      <p>
        We use service providers to operate SlapStat, including providers for hosting, email
        delivery, analytics, error monitoring, issue tracking, authentication, third-party
        integrations, and payment processing. These providers process personal data only as
        necessary to provide their services.
      </p>
      <p>
        Some of our providers are located outside the European Economic Area. Where we transfer
        personal data outside the EEA, we rely on the European Commission's standard contractual
        clauses or on an adequacy decision. You can request a copy of the relevant safeguards by
        emailing <a href="mailto:privacy@slapstat.com">privacy@slapstat.com</a>.
      </p>
      <p>
        Third-party services that you choose to connect, such as Google, Facebook, Yahoo, or ESPN,
        process data under their own privacy policies.
      </p>
      <h2>Cookies and similar technologies</h2>
      <p>
        SlapStat uses necessary cookies and similar technologies to provide the service, maintain
        your session, and remember your preferences.
      </p>
      <p>
        Analytics cookies are only used where you have given consent. You can change or withdraw
        your consent through the available cookie controls.
      </p>
      <p>
        Third-party services may also receive information directly from your browser when their
        content or software is loaded. We limit such integrations to what is necessary to provide
        the relevant feature.
      </p>
      <h2>How long we keep your data</h2>
      <p>We keep your account and saved data while your account remains active.</p>
      <p>
        Yahoo access and refresh tokens are kept while your Yahoo connection is active, and ESPN
        cookies until you replace them. You can request removal of the stored Yahoo connection or
        ESPN cookies by contacting us.
      </p>
      <p>
        If you ask us to delete your account, we delete your personal data unless we need to retain
        it to comply with a legal obligation, resolve a dispute, prevent abuse, or otherwise comply
        with applicable law. Stripe keeps records of your payments as the seller, under its own
        obligations.
      </p>
      <p>
        Analytics data is retained only for as long as reasonably necessary for the purposes
        described above.
      </p>
      <h2>Your rights</h2>
      <p>
        Depending on where you live, you may have the right to access, correct, delete, restrict, or
        receive a copy of your personal data, and to object to certain processing. Where we rely on
        consent, you may withdraw it at any time.
      </p>
      <p>
        To exercise your rights, contact{' '}
        <a href="mailto:privacy@slapstat.com">privacy@slapstat.com</a>.
      </p>
      <p>
        You also have the right to lodge a complaint with your local data protection authority. In
        Sweden, this is the{' '}
        <a href="https://www.imy.se" target="_blank" rel="noopener noreferrer">
          Integritetsskyddsmyndigheten (IMY)
        </a>
        .
      </p>
      <h2>Changes</h2>
      <p>
        We may update this Privacy Policy when our processing of personal data changes or when
        required by law. We will publish the updated version on this page and update the date above.
      </p>
    </div>
  );
}

/** Angular's `<app-privacy>` element, with the policy in it. */
export default function Privacy() {
  return (
    <app-privacy>
      <Policy />
    </app-privacy>
  );
}
