import { type SubmitEvent, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  confirmPasswordErrors,
  passwordErrors,
  shownErrors,
} from '../../../src/app/auth/auth-validation';
import { PASSWORD_MAX_LENGTH } from '../../../src/app/auth/password-policy';
import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { auth } from '../auth';
import styles from '../../shared/auth-page/auth-page.module.css';
import { showsInvalid, useField, useFormName } from '../form-field';
import { PasswordRequirements } from '../password-requirements/password-requirements';

const cx = moduleClasses(styles);

/**
 * Sets a new password from the link the reset email carries (`/reset-password?token=…`):
 * Angular's `ResetPasswordComponent`, held to the same password policy as signing up.
 */
export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token') ?? '');
  const hasToken = token.length > 0;

  const formName = useFormName();
  const password = useField();
  const confirmPassword = useField();
  const passwordErrorList = passwordErrors(password.value, true);
  const confirmErrorList = confirmPasswordErrors(confirmPassword.value, password.value);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  // Signal Forms' submit() ignores a second send while the first is still out.
  const submitting = useRef(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) {
      return;
    }
    password.touch();
    confirmPassword.touch();
    if (passwordErrorList.length > 0 || confirmErrorList.length > 0) {
      return;
    }
    submitting.current = true;
    setLoading(true);
    setErrorMessage(null);
    try {
      await auth.resetPassword(token, password.value);
      setSucceeded(true);
    } catch {
      setErrorMessage('This reset link is invalid or has expired. Request a new one.');
    } finally {
      setLoading(false);
      submitting.current = false;
    }
  }

  function form() {
    return (
      <>
        <h1 className={cx('auth-title')}>Set a new password</h1>
        <p className={cx('auth-subtitle')}>Choose a new password.</p>

        <form onSubmit={(event) => void onSubmit(event)} noValidate>
          <div className={cx('form-group')}>
            <label htmlFor="password">New password</label>
            <input
              id="password"
              type="password"
              name={`${formName}.password`}
              required
              maxLength={PASSWORD_MAX_LENGTH}
              placeholder="••••••••"
              {...password.input}
              className={cx(showsInvalid(password, passwordErrorList) && 'invalid') || undefined}
            />
            {password.touched &&
              shownErrors(passwordErrorList).map((error) => (
                <span key={error.kind} className={cx('field-error')}>
                  {error.message}
                </span>
              ))}
            <PasswordRequirements password={password.value} />
          </div>

          <div className={cx('form-group')}>
            <label htmlFor="confirmPassword">Confirm password</label>
            <input
              id="confirmPassword"
              type="password"
              name={`${formName}.confirmPassword`}
              placeholder="••••••••"
              {...confirmPassword.input}
              className={
                cx(showsInvalid(confirmPassword, confirmErrorList) && 'invalid') || undefined
              }
            />
            {confirmPassword.touched &&
              confirmErrorList.map((error) => (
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
              <LoadingIndicator variant="inline" label="Resetting password" />
            ) : (
              'Reset password'
            )}
          </button>
        </form>

        <p className={cx('auth-footer')}>
          Back to <AppLink to="/login">sign in</AppLink>
        </p>
      </>
    );
  }

  return (
    <app-reset-password className={styles['host']}>
      <div className={cx('auth-container')}>
        <div className={cx('auth-card')}>
          {succeeded && (
            <>
              <h1 className={cx('auth-title')}>Password updated</h1>
              <p className={cx('auth-subtitle')}>Sign in with your new password.</p>
              <AppLink to="/login" className={cx('btn btn-primary btn-block btn-lg')}>
                Go to sign in
              </AppLink>
            </>
          )}
          {/* The anchors of Angular's `@if`, `@else if` and `@else`, each branch drawn before its
              own. Resetting removes the focused button with the form, and the next Tab starts
              from where it was: past "Go to sign in", drawn before the first, so Tab goes on to
              the footer, as in Angular. */}
          <template />
          {!succeeded && !hasToken && (
            <>
              <h1 className={cx('auth-title')}>Invalid link</h1>
              <AppLink to="/forgot-password" className={cx('btn btn-primary btn-block btn-lg')}>
                Request a new reset link
              </AppLink>
            </>
          )}
          <template />
          {!succeeded && hasToken && form()}
        </div>
      </div>
    </app-reset-password>
  );
}
