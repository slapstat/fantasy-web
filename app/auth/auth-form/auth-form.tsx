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
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardHeader } from '~/components/ui/card';
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Spinner } from '~/components/ui/spinner';
import { useHydrated } from '../../shared/defer';
import { AppLink } from '../../shared/link/app-link';
import { withQueryOf } from '../../shared/link/preserve-query';
import { FacebookSignInButton } from '../facebook-sign-in-button/facebook-sign-in-button';
import { showsInvalid, useField, useFormName } from '../form-field';
import { GoogleSignInButton } from '../google-sign-in-button/google-sign-in-button';
import { PasswordRequirements } from '../password-requirements/password-requirements';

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
 * The sign-in and sign-up form, the whole page around it included: its fields are checked by
 * `auth-validation.ts`, and its errors show when `form-field.ts` says. The page that draws it
 * imports the theme.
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
    <div data-ds className="flex shrink-0 grow flex-col items-center justify-center p-4 sm:p-8">
      <Card className="w-full max-w-105">
        <CardHeader>
          <h1 className="type-headline">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </CardHeader>
        <CardContent className="gap-5">
          {/* The script sends the form, never the browser: `method="dialog"` outside a <dialog>
              sends nothing. /register is prerendered, and Enter pressed before its scripts ran
              sent it as a GET, every named field in the address, the password included. */}
          <form onSubmit={onSubmit} noValidate method="dialog">
            <FieldGroup>
              <Field data-invalid={showsInvalid(email, emailErrorList) || undefined}>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  name={`${formName}.email`}
                  required
                  maxLength={EMAIL_MAX_LENGTH}
                  placeholder="you@example.com"
                  aria-invalid={showsInvalid(email, emailErrorList) || undefined}
                  aria-describedby={
                    email.touched && emailErrorList.length > 0 ? 'email-error' : undefined
                  }
                  {...email.input}
                />
                {email.touched && <FieldError id="email-error" errors={emailErrorList} />}
              </Field>
              <Field data-invalid={showsInvalid(password, passwordErrorList) || undefined}>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  name={`${formName}.password`}
                  required
                  maxLength={PASSWORD_MAX_LENGTH}
                  placeholder="••••••••"
                  aria-invalid={showsInvalid(password, passwordErrorList) || undefined}
                  aria-describedby={
                    password.touched && shownErrors(passwordErrorList).length > 0
                      ? 'password-error'
                      : undefined
                  }
                  {...password.input}
                />
                {password.touched && (
                  <FieldError id="password-error" errors={shownErrors(passwordErrorList)} />
                )}
                {enforcePasswordPolicy && <PasswordRequirements password={password.value} />}
              </Field>
              {requireConfirmPassword && (
                <Field data-invalid={showsInvalid(confirmPassword, confirmErrorList) || undefined}>
                  <FieldLabel htmlFor="confirmPassword">Confirm password</FieldLabel>
                  <Input
                    id="confirmPassword"
                    type="password"
                    name={`${formName}.confirmPassword`}
                    placeholder="••••••••"
                    aria-invalid={showsInvalid(confirmPassword, confirmErrorList) || undefined}
                    aria-describedby={
                      confirmPassword.touched && confirmErrorList.length > 0
                        ? 'confirmPassword-error'
                        : undefined
                    }
                    {...confirmPassword.input}
                  />
                  {confirmPassword.touched && (
                    <FieldError id="confirmPassword-error" errors={confirmErrorList} />
                  )}
                </Field>
              )}
              {showForgotPasswordLink && (
                <AppLink
                  to={withQueryOf('/forgot-password', query)}
                  className="self-end text-sm text-primary underline-offset-4 hover:underline"
                >
                  Forgot password?
                </AppLink>
              )}
              {errorMessage && (
                <Alert variant="destructive" role="alert">
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                    {loadingLabel}
                  </>
                ) : (
                  submitLabel
                )}
              </Button>
            </FieldGroup>
          </form>
          {(googleEnabled || facebookEnabled) && (
            <>
              <FieldSeparator>or</FieldSeparator>
              <div className="flex flex-col gap-3">
                {googleEnabled && <GoogleSignInButton onLogin={onGoogleLogin} />}
                {facebookEnabled && <FacebookSignInButton onAccessToken={onFacebookSubmit} />}
              </div>
            </>
          )}
          <p className="text-center text-sm text-muted-foreground">
            {footerText}{' '}
            <AppLink
              to={withQueryOf(footerLinkRoute, query)}
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              {footerLinkLabel}
            </AppLink>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
