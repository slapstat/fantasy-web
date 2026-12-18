import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { messageForError } from '../../http/http-error';
import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { auth } from '../auth';
import styles from '../../shared/auth-page/auth-page.module.css';

const cx = moduleClasses(styles);

/** Why Google's redirect cannot be finished, from its query, or null when it can be. */
function refusalOf(params: URLSearchParams): string | null {
  const errorParam = params.get('error');
  if (errorParam || !params.get('code') || !params.get('state')) {
    // Google appends ?error=access_denied when the visitor cancels the consent screen.
    return errorParam === 'access_denied'
      ? 'Google sign-in was cancelled. You can sign in with Google again or use your email and password.'
      : 'Google sign-in failed.';
  }
  return null;
}

/**
 * Lands Google's redirect (`/auth/google/callback?code=…&state=…`): Angular's
 * `GoogleCallbackComponent`. The code and state go to `auth.completeGoogleLogin`, which checks the
 * state and has the BFF exchange the code; the session store then goes on to the page the visitor
 * was headed for. A cancelled or failed redirect says so, with the way back to the form.
 */
export default function GoogleCallback() {
  const [searchParams] = useSearchParams();
  // Decided before the first paint, as Angular's ngOnInit decides it: a refused redirect never
  // shows "Signing you in" first.
  const [arrival] = useState(() => ({
    code: searchParams.get('code') ?? '',
    state: searchParams.get('state') ?? '',
    refusal: refusalOf(searchParams),
  }));
  const [errorMessage, setErrorMessage] = useState<string | null>(arrival.refusal);

  // Once per page: the state is used up by the first exchange, so a second one (React's strict
  // mode runs an effect twice in development) would fail closed over a sign-in that worked.
  const exchanged = useRef(false);
  useEffect(() => {
    if (arrival.refusal || exchanged.current) {
      return;
    }
    exchanged.current = true;
    auth.completeGoogleLogin(arrival.code, arrival.state).catch((error: unknown) => {
      setErrorMessage(messageForError(error, 'Google sign-in failed.'));
    });
  }, [arrival]);

  return (
    <app-google-callback className={styles['host']}>
      <div className={cx('auth-container')}>
        <div className={cx('auth-card')}>
          {errorMessage ? (
            <>
              <h1 className={cx('auth-title')}>Sign-in failed</h1>
              <p className={cx('auth-subtitle')}>{errorMessage}</p>
              <AppLink to="/login" className={cx('btn btn-primary btn-block btn-lg')}>
                Back to sign in
              </AppLink>
            </>
          ) : (
            <>
              <h1 className={cx('auth-title')}>Signing you in</h1>
              <p className={cx('auth-subtitle')}>
                <LoadingIndicator variant="inline" label="Finishing sign-in with Google" />
              </p>
            </>
          )}
        </div>
      </div>
    </app-google-callback>
  );
}
