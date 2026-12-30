import { type SubmitEvent, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  confirmPasswordErrors,
  passwordErrors,
  shownErrors,
} from '../../../src/app/auth/auth-validation';
import { PASSWORD_MAX_LENGTH } from '../../../src/app/auth/password-policy';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button, buttonVariants } from '~/components/ui/button';
import { Card, CardContent, CardHeader } from '~/components/ui/card';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Spinner } from '~/components/ui/spinner';
import { AppLink } from '../../shared/link/app-link';
import { auth } from '../auth';
import '../../styles.css';
import { showsInvalid, useField, useFormName } from '../form-field';
import { PasswordRequirements } from '../password-requirements/password-requirements';

/**
 * Sets a new password from the link the reset email carries (`/reset-password?token=…`), held to the
 * same password policy as signing up.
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
        <CardHeader>
          <h1 className="type-headline">Set a new password</h1>
          <p className="text-sm text-muted-foreground">Choose a new password.</p>
        </CardHeader>
        <CardContent className="gap-5">
          <form onSubmit={(event) => void onSubmit(event)} noValidate>
            <FieldGroup>
              <Field data-invalid={showsInvalid(password, passwordErrorList) || undefined}>
                <FieldLabel htmlFor="password">New password</FieldLabel>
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
                <PasswordRequirements password={password.value} />
              </Field>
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
              {errorMessage && (
                <Alert variant="destructive" role="alert">
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                    Resetting password
                  </>
                ) : (
                  'Reset password'
                )}
              </Button>
            </FieldGroup>
          </form>
          <p className="text-center text-sm text-muted-foreground">
            Back to{' '}
            <AppLink
              to="/login"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              sign in
            </AppLink>
          </p>
        </CardContent>
      </>
    );
  }

  return (
    <div data-ds className="flex shrink-0 grow flex-col items-center justify-center p-4 sm:p-8">
      <Card className="w-full max-w-105">
        {succeeded && (
          <>
            <CardHeader>
              <h1 className="type-headline">Password updated</h1>
              <p className="text-sm text-muted-foreground">Sign in with your new password.</p>
            </CardHeader>
            <CardContent>
              <AppLink to="/login" className={buttonVariants({ size: 'lg', className: 'w-full' })}>
                Go to sign in
              </AppLink>
            </CardContent>
          </>
        )}
        {/* The anchors of Angular's `@if`, `@else if` and `@else`, each branch drawn before its
            own. Resetting removes the focused button with the form, and the next Tab starts
            from where it was: past "Go to sign in", drawn before the first, so Tab goes on to
            the footer, as in Angular. */}
        <template />
        {!succeeded && !hasToken && (
          <>
            <CardHeader>
              <h1 className="type-headline">Invalid link</h1>
            </CardHeader>
            <CardContent>
              <AppLink
                to="/forgot-password"
                className={buttonVariants({ size: 'lg', className: 'w-full' })}
              >
                Request a new reset link
              </AppLink>
            </CardContent>
          </>
        )}
        <template />
        {!succeeded && hasToken && form()}
      </Card>
    </div>
  );
}
