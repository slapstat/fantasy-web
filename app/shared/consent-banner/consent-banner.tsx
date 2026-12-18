import { analytics, consent } from '../../reporting/reporting';
import { useValue } from '../../store';
import { moduleClasses } from '../class-names';
import { AppLink } from '../link/app-link';
import styles from './consent-banner.module.css';

const cx = moduleClasses(styles);

/**
 * Cookie consent for analytics: Angular's `<app-consent-banner>`. Renders only while the decision
 * is genuinely pending: the decision is null when analytics is disabled (no PostHog key) or still
 * loading, so local dev never shows a banner for a system that isn't running, and neither does a
 * page rendered at build time.
 */
function Banner() {
  if (useValue(consent) !== 'pending') {
    return null;
  }
  return (
    <div
      className={cx('consent-banner')}
      role="dialog"
      aria-live="polite"
      aria-label="Cookie consent"
      data-testid="consent-banner"
    >
      <p className={cx('consent-banner__text')}>
        Allow analytics cookies? If you decline, visits are counted without cookies or account IDs.
        See our <AppLink to="/privacy">privacy policy</AppLink>.
      </p>
      <div className={cx('consent-banner__actions')}>
        <button
          type="button"
          className={cx('btn btn-secondary btn-sm')}
          onClick={() => analytics.optOut()}
        >
          Decline
        </button>
        <button
          type="button"
          className={cx('btn btn-primary btn-sm')}
          onClick={() => analytics.optIn()}
        >
          Accept
        </button>
      </div>
    </div>
  );
}

/** Angular's `<app-consent-banner>` element, with the banner in it while the answer is pending. */
export function ConsentBanner() {
  return (
    <app-consent-banner>
      <Banner />
    </app-consent-banner>
  );
}
