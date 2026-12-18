import { type SubmitEvent, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { EMAIL_MAX_LENGTH, emailErrors } from '../../../src/app/auth/auth-validation';
import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import { withQueryOf } from '../../shared/link/preserve-query';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { auth } from '../auth';
import styles from '../../shared/auth-page/auth-page.module.css';
import { showsInvalid, useField, useFormName } from '../form-field';

const cx = moduleClasses(styles);

/**
 * The form that sends a reset link: Angular's `ForgotPasswordComponent`. It says the same thing
 * whether or not an account exists for the address, so it tells nobody which addresses do.
 */
export default function ForgotPassword() {
  const formName = useFormName();
  const email = useField();
  const errors = emailErrors(email.value);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // Signal Forms' submit() ignores a second send while the first is still out.
  const submitting = useRef(false);
  const { search } = useLocation();
  const toSignIn = withQueryOf('/login', search);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) {
      return;
    }
    email.touch();
    if (errors.length > 0) {
      return;
    }
    submitting.current = true;
    setLoading(true);
    setErrorMessage(null);
    try {
      await auth.forgotPassword(email.value);
      setSubmitted(true);
    } catch {
      setErrorMessage("Couldn't complete the request. Please try again.");
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  return (
    <app-forgot-password className={styles['host']}>
      <div className={cx('auth-container')}>
        <div className={cx('auth-card')}>
          {submitted && (
            <>
              <h1 className={cx('auth-title')}>Check your email</h1>
              <p className={cx('auth-subtitle')}>
                If an account exists for this address, we've sent a reset link. It expires in 30
                minutes.
              </p>
              <p className={cx('auth-footer')}>
                Back to <AppLink to={toSignIn}>sign in</AppLink>
              </p>
            </>
          )}
          {/* Where Angular's `@if` keeps the anchor its first branch is drawn before, the form's
              after it. Sending removes the focused button with the form, and the next Tab starts
              from where it was: past the sent view drawn before this, so Tab goes on to the
              footer, as in Angular. */}
          <template />
          {!submitted && (
            <>
              <h1 className={cx('auth-title')}>Forgot password?</h1>
              <p className={cx('auth-subtitle')}>
                Enter your email and we'll send you a reset link.
              </p>

              <form onSubmit={(event) => void onSubmit(event)} noValidate>
                <div className={cx('form-group')}>
                  <label htmlFor="email">Email</label>
                  <input
                    id="email"
                    type="email"
                    name={`${formName}.email`}
                    required
                    maxLength={EMAIL_MAX_LENGTH}
                    placeholder="you@example.com"
                    {...email.input}
                    className={cx(showsInvalid(email, errors) && 'invalid') || undefined}
                  />
                  {email.touched &&
                    errors.map((error) => (
                      <span key={error.kind} className={cx('field-error')}>
                        {error.message}
                      </span>
                    ))}
                </div>

                {errorMessage && <div className={cx('error-banner')}>{errorMessage}</div>}

                <button
                  type="submit"
                  className={cx('btn btn-primary btn-block btn-lg')}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <LoadingIndicator variant="inline" label="Sending reset link" />
                  ) : (
                    'Send reset link'
                  )}
                </button>
              </form>

              <p className={cx('auth-footer')}>
                Know your password? <AppLink to={toSignIn}>Sign in</AppLink>
              </p>
            </>
          )}
        </div>
      </div>
    </app-forgot-password>
  );
}
