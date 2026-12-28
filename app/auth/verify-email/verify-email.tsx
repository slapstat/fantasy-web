import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { buttonVariants } from '~/components/ui/button';
import { Card, CardContent, CardHeader } from '~/components/ui/card';
import { Spinner } from '~/components/ui/spinner';
import { AppLink } from '../../shared/link/app-link';
import { auth } from '../auth';
import '../../styles.css';

type VerifyStatus = 'verifying' | 'succeeded' | 'failed' | 'no-token';

/**
 * Confirms an address from the link the verification email carries (`/verify-email?token=…`).
 * The token goes to the BFF once, as the page arrives.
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
          <CardHeader>
            <h1 className="type-headline">Verifying your email</h1>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner aria-hidden="true" />
              Confirming your email address
            </p>
          </CardHeader>
        );
      case 'succeeded':
        return (
          <>
            <CardHeader>
              <h1 className="type-headline">Email verified</h1>
              <p className="text-sm text-muted-foreground">Your email address is confirmed.</p>
            </CardHeader>
            <CardContent>
              <AppLink
                to="/projections"
                className={buttonVariants({ size: 'lg', className: 'w-full' })}
              >
                Go to your projections
              </AppLink>
            </CardContent>
          </>
        );
      case 'failed':
        return (
          <>
            <CardHeader>
              <h1 className="type-headline">Verification failed</h1>
              <p className="text-sm text-muted-foreground">
                This verification link is invalid or has expired. Sign in and request a new one.
              </p>
            </CardHeader>
            <CardContent>
              <AppLink to="/login" className={buttonVariants({ size: 'lg', className: 'w-full' })}>
                Go to sign in
              </AppLink>
            </CardContent>
          </>
        );
      case 'no-token':
        return (
          <>
            <CardHeader>
              <h1 className="type-headline">Invalid link</h1>
              <p className="text-sm text-muted-foreground">
                This verification link is missing or invalid.
              </p>
            </CardHeader>
            <CardContent>
              <p className="text-center text-sm text-muted-foreground">
                <AppLink
                  to="/login"
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Back to sign in
                </AppLink>
              </p>
            </CardContent>
          </>
        );
    }
  }

  return (
    <div data-ds className="flex shrink-0 grow flex-col items-center justify-center p-4 sm:p-8">
      <Card className="w-full max-w-105">{page()}</Card>
    </div>
  );
}
