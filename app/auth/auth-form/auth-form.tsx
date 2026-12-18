import type { SubmitEvent } from 'react';
import { useLocation } from 'react-router';
import { environment } from '../../../src/environments/environment';
import type { AuthCredentials } from '../../../src/app/auth/auth-form/model';
import {
  confirmPasswordErrors,
  EMAIL_MAX_LENGTH,
  emailErrors,
  passwordErrors,
  shownErrors,
} from '../../../src/app/auth/auth-validation';
import { PASSWORD_MAX_LENGTH } from '../../../src/app/auth/password-policy';
import { moduleClasses } from '../../shared/class-names';
import { useHydrated } from '../../shared/defer';
import { AppLink } from '../../shared/link/app-link';
import { withQueryOf } from '../../shared/link/preserve-query';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { FacebookSignInButton } from '../facebook-sign-in-button/facebook-sign-in-button';
import { showsInvalid, useField, useFormName } from '../form-field';
import { GoogleSignInButton } from '../google-sign-in-button/google-sign-in-button';
import { PasswordRequirements } from '../password-requirements/password-requirements';
import styles from './auth-form.module.css';

const cx = moduleClasses(styles);

export interface AuthFormProps {
  readonly title: string;
  /** Optional: a form whose title already says what it is for passes none, and no line renders. */
  readonly subtitle?: string;
  readonly submitLabel: string;
  readonly loadingLabel: string;
  readonly footerText: string;
  readonly footerLinkLabel: string;
  readonly footerLinkRoute: string;
  readonly enforcePasswordPolicy?: boolean;
  readonly requireConfirmPassword?: boolean;
  readonly showForgotPasswordLink?: boolean;
  readonly errorMessage?: string | null;
  readonly isLoading?: boolean;
  readonly onFormSubmit: (credentials: AuthCredentials) => void;
  readonly onGoogleLogin: () => void;
  readonly onFacebookSubmit: (accessToken: string) => void;
}

/**
 * The sign-in and sign-up form: Angular's `<app-auth-form>`, with its fields checked by the same
 * rules (`auth-validation.ts`) and its errors shown at the same moment (`form-field.ts`).
 *
 * The host keeps the `title` attribute Angular leaves on it (a page sets the input as plain text,
 * which Angular writes onto the element too): a browser shows it as the tooltip of the whole card.
 */
export function AuthForm({
  title,
  subtitle,
  submitLabel,
  loadingLabel,
  footerText,
  footerLinkLabel,
  footerLinkRoute,
  enforcePasswordPolicy = false,
  requireConfirmPassword = false,
  showForgotPasswordLink = false,
  errorMessage = null,
  isLoading = false,
  onFormSubmit,
  onGoogleLogin,
  onFacebookSubmit,
}: AuthFormProps) {
  const googleEnabled = !!environment.googleClientId;
  const facebookEnabled = !!environment.facebookAppId && environment.facebookLoginEnabled;

  const formName = useFormName();
  const email = useField();
  const password = useField();
  const confirmPassword = useField();

  const emailErrorList = emailErrors(email.value);
  const passwordErrorList = passwordErrors(password.value, enforcePasswordPolicy);
  const confirmErrorList = requireConfirmPassword
    ? confirmPasswordErrors(confirmPassword.value, password.value)
    : [];

  // The links keep the page's query, which is how a returnUrl survives a change of mind. A page
  // rendered at build time had none, and hydrating it keeps its links as they are until it runs.
  const { search } = useLocation();
  const query = useHydrated() ? search : '';

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // Signal Forms' submit(): every field is touched, and nothing is sent while one is invalid.
    email.touch();
    password.touch();
    confirmPassword.touch();
    if (emailErrorList.length > 0 || passwordErrorList.length > 0 || confirmErrorList.length > 0) {
      return;
    }
    onFormSubmit({ email: email.value, password: password.value });
  }

  return (
    <app-auth-form className={styles['host']} title={title}>
      <div className={cx('auth-container')}>
        <div className={cx('auth-card')}>
          <h1 className={cx('auth-title')}>{title}</h1>
          {subtitle && <p className={cx('auth-subtitle')}>{subtitle}</p>}

          {/* The script sends the form, never the browser: `method="dialog"` outside a <dialog>
              sends nothing. /register is prerendered, and Enter pressed before its scripts ran
              sent it as a GET, every named field in the address, the password included. */}
          <form onSubmit={onSubmit} noValidate method="dialog">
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
                className={cx(showsInvalid(email, emailErrorList) && 'invalid') || undefined}
              />
              {email.touched &&
                emailErrorList.map((error) => (
                  <span key={error.kind} className={cx('field-error')}>
                    {error.message}
                  </span>
                ))}
            </div>

            <div className={cx('form-group')}>
              <label htmlFor="password">Password</label>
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
              {enforcePasswordPolicy && <PasswordRequirements password={password.value} />}
            </div>

            {requireConfirmPassword && (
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
            )}

            {showForgotPasswordLink && (
              <div className={cx('auth-forgot')}>
                <AppLink to={withQueryOf('/forgot-password', query)}>Forgot password?</AppLink>
              </div>
            )}

            {errorMessage && <div className={cx('error-banner')}>{errorMessage}</div>}

            <button
              type="submit"
              className={cx('btn btn-primary btn-block btn-lg')}
              disabled={isLoading}
            >
              {isLoading ? <LoadingIndicator variant="inline" label={loadingLabel} /> : submitLabel}
            </button>
          </form>

          {(googleEnabled || facebookEnabled) && (
            <>
              <div className={cx('auth-divider')}>
                <span>or</span>
              </div>
              <div className={cx('auth-social')}>
                {googleEnabled && <GoogleSignInButton onLogin={onGoogleLogin} />}
                {facebookEnabled && <FacebookSignInButton onAccessToken={onFacebookSubmit} />}
              </div>
            </>
          )}

          <p className={cx('auth-footer')}>
            {footerText}{' '}
            <AppLink to={withQueryOf(footerLinkRoute, query)}>{footerLinkLabel}</AppLink>
          </p>
        </div>
      </div>
    </app-auth-form>
  );
}
