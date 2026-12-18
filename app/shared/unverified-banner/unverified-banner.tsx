import { useState } from 'react';
import { api, session } from '../../app-services';
import { unwrap } from '../../http/http-error';
import { useValue } from '../../store';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import styles from './unverified-banner.module.css';

const cx = moduleClasses(styles);

/** POST /api/v1/auth/verify/resend (Angular's `AuthService.resendVerification`). */
export function resendVerification(email: string): Promise<unknown> {
  return unwrap(api.POST('/api/v1/auth/verify/resend', { body: { email } }));
}

/**
 * The nudge to verify an address, with a way to have the email sent again: Angular's
 * `<app-unverified-banner>`.
 */
function Banner({
  resend = resendVerification,
}: {
  /** Sends the verification email again; the BFF's, unless a spec stands in for it. */
  readonly resend?: (email: string) => Promise<unknown>;
}) {
  const { loggedIn, emailVerified } = useValue(session.snapshot);
  const [isSending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);

  async function resendEmail() {
    const email = session.email();
    if (!email) {
      setFailed(true);
      return;
    }
    setSending(true);
    setFailed(false);
    try {
      await resend(email);
      setSent(true);
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  if (!loggedIn || emailVerified) {
    return null;
  }
  return (
    <div className={cx('unverified-banner')} role="status">
      <Icon name="mail" className={cx('unverified-banner__icon')} />
      {sent ? (
        <span className={cx('unverified-banner__text')}>
          Verification email sent. Check your inbox or spam folder.
        </span>
      ) : (
        <>
          <span className={cx('unverified-banner__text')}>Please verify your email.</span>
          <button
            type="button"
            className={cx('unverified-banner__button')}
            onClick={() => void resendEmail()}
            disabled={isSending}
          >
            {isSending ? <LoadingIndicator variant="inline" label="Sending" /> : 'Resend email'}
          </button>
          {failed && (
            <span className={cx('unverified-banner__error')}>
              Couldn't send the verification email.
            </span>
          )}
        </>
      )}
    </div>
  );
}

/** Angular's `<app-unverified-banner>` element, with the banner in it for an unverified account. */
export default function UnverifiedBanner(props: {
  readonly resend?: (email: string) => Promise<unknown>;
}) {
  return (
    <app-unverified-banner>
      <Banner {...props} />
    </app-unverified-banner>
  );
}
