import { type SubmitEvent, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { EMAIL_MAX_LENGTH, emailErrors } from '../../../src/app/auth/auth-validation';
import { Alert, AlertDescription } from '~/components/ui/alert';
import { Button } from '~/components/ui/button';
import { Card, CardContent, CardHeader } from '~/components/ui/card';
import { Field, FieldError, FieldGroup, FieldLabel } from '~/components/ui/field';
import { Input } from '~/components/ui/input';
import { Spinner } from '~/components/ui/spinner';
import { AppLink } from '../../shared/link/app-link';
import { withQueryOf } from '../../shared/link/preserve-query';
import { auth } from '../auth';
import '../../styles.css';
import { showsInvalid, useField, useFormName } from '../form-field';

/**
 * The form that sends a reset link. It says the same thing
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
    <div data-ds className="flex shrink-0 grow flex-col items-center justify-center p-4 sm:p-8">
      <Card className="w-full max-w-105">
        {submitted && (
          <>
            <CardHeader>
              <h1 className="type-headline">Check your email</h1>
              <p className="text-sm text-muted-foreground">
                If an account exists for this address, we've sent a reset link. It expires in 30
                minutes.
              </p>
            </CardHeader>
            <CardContent>
              <p className="text-center text-sm text-muted-foreground">
                Back to{' '}
                <AppLink
                  to={toSignIn}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  sign in
                </AppLink>
              </p>
            </CardContent>
          </>
        )}
        {/* Where Angular's `@if` keeps the anchor its first branch is drawn before, the form's
            after it. Sending removes the focused button with the form, and the next Tab starts
            from where it was: past the sent view drawn before this, so Tab goes on to the
            footer, as in Angular. */}
        <template />
        {!submitted && (
          <>
            <CardHeader>
              <h1 className="type-headline">Forgot password?</h1>
              <p className="text-sm text-muted-foreground">
                Enter your email and we'll send you a reset link.
              </p>
            </CardHeader>
            <CardContent className="gap-5">
              <form onSubmit={(event) => void onSubmit(event)} noValidate>
                <FieldGroup>
                  <Field data-invalid={showsInvalid(email, errors) || undefined}>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input
                      id="email"
                      type="email"
                      name={`${formName}.email`}
                      required
                      maxLength={EMAIL_MAX_LENGTH}
                      placeholder="you@example.com"
                      aria-invalid={showsInvalid(email, errors) || undefined}
                      aria-describedby={
                        email.touched && errors.length > 0 ? 'email-error' : undefined
                      }
                      {...email.input}
                    />
                    {email.touched && <FieldError id="email-error" errors={errors} />}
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
                        Sending reset link
                      </>
                    ) : (
                      'Send reset link'
                    )}
                  </Button>
                </FieldGroup>
              </form>
              <p className="text-center text-sm text-muted-foreground">
                Know your password?{' '}
                <AppLink
                  to={toSignIn}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Sign in
                </AppLink>
              </p>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}
