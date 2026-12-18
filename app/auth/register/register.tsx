import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AuthCredentials } from '../../../src/app/auth/auth-form/model';
import { subtitleForReason } from '../../../src/app/auth/auth-reason';
import { crawlMeta } from '../../crawl/crawl-meta';
import { messageForError } from '../../http/http-error';
import { useHydrated } from '../../shared/defer';
import { AuthForm } from '../auth-form/auth-form';
import { auth } from '../auth';
import type { Route } from './+types/register';
import styles from './register.module.css';

/** The page's title, description and canonical link, from the indexable pages both apps share. */
export function meta({ location }: Route.MetaArgs) {
  return crawlMeta('/register', location.pathname);
}

/**
 * The sign-up page: Angular's `RegisterComponent`, prerendered (signed out, without a query) and
 * indexable.
 */
export default function Register() {
  const [searchParams] = useSearchParams();
  // Read once from the URL the visitor landed on: the form does not navigate, so there is nothing
  // for either to follow.
  const [returnUrl] = useState(() => searchParams.get('returnUrl'));
  const [reason] = useState(() => searchParams.get('reason'));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);

  // Why they are here, for a visitor who arrived by pressing something else. The page rendered at
  // build time had no query, so hydrating it says nothing extra until the page runs.
  const subtitle = useHydrated() ? subtitleForReason(reason) : undefined;

  // Handed to the session rather than kept here: the visitor may still switch between Sign in and
  // Register, or leave for Google and come back, and where they were headed should survive all of
  // it.
  useEffect(() => {
    auth.rememberReturnUrl(returnUrl);
  }, [returnUrl]);

  // The busy state ends however the call ends: a sign-up whose navigation then fails (a tab open
  // across a deploy, asking for chunks that no longer exist) must not leave the button spinning
  // on "Creating account" over an account that was created.
  async function onSubmit(credentials: AuthCredentials) {
    setLoading(true);
    setErrorMessage(null);
    try {
      await auth.register(credentials);
    } catch (error) {
      setErrorMessage(
        messageForError(error, 'Could not create your account. Check your details and try again.'),
      );
    } finally {
      setLoading(false);
    }
  }

  function onGoogleLogin() {
    setErrorMessage(null);
    // Leaves for Google; the callback page finishes the sign-in on the way back.
    auth.startGoogleRedirect();
  }

  async function onFacebookSubmit(accessToken: string) {
    setLoading(true);
    setErrorMessage(null);
    try {
      await auth.facebookLogin(accessToken);
    } catch (error) {
      setErrorMessage(messageForError(error, 'Facebook sign-in failed.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <app-register className={styles['host']}>
      <AuthForm
        title="Create account"
        subtitle={subtitle}
        submitLabel="Create account"
        loadingLabel="Creating account"
        footerText="Already have an account?"
        footerLinkLabel="Sign in"
        footerLinkRoute="/login"
        enforcePasswordPolicy={true}
        requireConfirmPassword={true}
        errorMessage={errorMessage}
        isLoading={isLoading}
        onFormSubmit={(credentials) => void onSubmit(credentials)}
        onGoogleLogin={onGoogleLogin}
        onFacebookSubmit={(token) => void onFacebookSubmit(token)}
      />
    </app-register>
  );
}
