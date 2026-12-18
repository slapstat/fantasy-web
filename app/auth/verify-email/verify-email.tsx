import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { auth } from '../auth';
import styles from '../../shared/auth-page/auth-page.module.css';

const cx = moduleClasses(styles);

type VerifyStatus = 'verifying' | 'succeeded' | 'failed' | 'no-token';

/**
 * Confirms an address from the link the verification email carries (`/verify-email?token=…`):
 * Angular's `VerifyEmailComponent`. The token goes to the BFF once, as the page arrives.
 */
export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token') ?? '');
  const [status, setStatus] = useState<VerifyStatus>(token.length > 0 ? 'verifying' : 'no-token');

  // Once per page, though React's strict mode runs an effect twice in development: a token is
  // spent by the first confirmation, and a second would answer "failed" over one that worked.
  const sent = useRef(false);
  useEffect(() => {
    if (token.length === 0 || sent.current) {
      return;
    }
    sent.current = true;
    auth.verifyEmail(token).then(
      () => setStatus('succeeded'),
      () => setStatus('failed'),
    );
  }, [token]);

  function page() {
    switch (status) {
      case 'verifying':
        return (
          <>
            <h1 className={cx('auth-title')}>Verifying your email</h1>
            <p className={cx('auth-subtitle')}>
              <LoadingIndicator variant="inline" label="Confirming your email address" />
            </p>
          </>
        );
      case 'succeeded':
        return (
          <>
            <h1 className={cx('auth-title')}>Email verified</h1>
            <p className={cx('auth-subtitle')}>Your email address is confirmed.</p>
            <AppLink to="/projections" className={cx('btn btn-primary btn-block btn-lg')}>
              Go to your projections
            </AppLink>
          </>
        );
      case 'failed':
        return (
          <>
            <h1 className={cx('auth-title')}>Verification failed</h1>
            <p className={cx('auth-subtitle')}>
              This verification link is invalid or has expired. Sign in and request a new one.
            </p>
            <AppLink to="/login" className={cx('btn btn-primary btn-block btn-lg')}>
              Go to sign in
            </AppLink>
          </>
        );
      case 'no-token':
        return (
          <>
            <h1 className={cx('auth-title')}>Invalid link</h1>
            <p className={cx('auth-subtitle')}>This verification link is missing or invalid.</p>
            <p className={cx('auth-footer')}>
              <AppLink to="/login">Back to sign in</AppLink>
            </p>
          </>
        );
    }
  }

  return (
    <app-verify-email className={styles['host']}>
      <div className={cx('auth-container')}>
        <div className={cx('auth-card')}>{page()}</div>
      </div>
    </app-verify-email>
  );
}
