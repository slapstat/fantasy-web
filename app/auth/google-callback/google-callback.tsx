import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { messageForError } from '../../http/http-error';
import { buttonVariants } from '~/components/ui/button';
import { Card, CardContent, CardHeader } from '~/components/ui/card';
import { Spinner } from '~/components/ui/spinner';
import { AppLink } from '../../shared/link/app-link';
import { auth } from '../auth';
import '../../styles.css';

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
 * Lands Google's redirect (`/auth/google/callback?code=…&state=…`). The code and state go to `auth.completeGoogleLogin`, which checks the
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
    <div data-ds className="flex shrink-0 grow flex-col items-center justify-center p-4 sm:p-8">
      <Card className="w-full max-w-105">
        {errorMessage ? (
          <>
            <CardHeader>
              <h1 className="type-headline">Sign-in failed</h1>
              <p className="text-sm text-muted-foreground">{errorMessage}</p>
            </CardHeader>
            <CardContent>
              <AppLink to="/login" className={buttonVariants({ size: 'lg', className: 'w-full' })}>
                Back to sign in
              </AppLink>
            </CardContent>
          </>
        ) : (
          <CardHeader>
            <h1 className="type-headline">Signing you in</h1>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner aria-hidden="true" />
              Finishing sign-in with Google
            </p>
          </CardHeader>
        )}
      </Card>
    </div>
  );
}
