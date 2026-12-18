import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AuthCredentials } from '../../../src/app/auth/auth-form/model';
import { messageForError } from '../../http/http-error';
import { AuthForm } from '../auth-form/auth-form';
import { auth } from '../auth';
import styles from './login.module.css';

/**
 * The sign-in page: Angular's `LoginComponent`. Not prerendered and not indexable (the root's
 * crawl tags): a sign-in form has nothing to find in search, and while it was indexed Google
 * folded it into the home page as a duplicate.
 */
export default function Login() {
  const [searchParams] = useSearchParams();
  // Read once, as the page arrives: a change of query under the page does not ask again.
  const [returnUrl] = useState(() => searchParams.get('returnUrl'));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(false);

  // Handed to the session rather than kept here: the visitor may still switch between Sign in and
  // Register, or leave for Google and come back, and where they were headed should survive all of
  // it.
  useEffect(() => {
    auth.rememberReturnUrl(returnUrl);
  }, [returnUrl]);

  // The busy state ends however the call ends: a sign-in whose navigation then fails must not
  // leave the button spinning.
  async function onSubmit(credentials: AuthCredentials) {
    setLoading(true);
    setErrorMessage(null);
    try {
      await auth.login(credentials);
    } catch (error) {
      setErrorMessage(messageForError(error, 'Invalid email or password.'));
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
    <app-login className={styles['host']}>
      <AuthForm
        title="Sign in"
        subtitle="Welcome back to SlapStat"
        submitLabel="Sign in"
        loadingLabel="Signing in"
        footerText="Don't have an account?"
        footerLinkLabel="Register"
        footerLinkRoute="/register"
        showForgotPasswordLink={true}
        errorMessage={errorMessage}
        isLoading={isLoading}
        onFormSubmit={(credentials) => void onSubmit(credentials)}
        onGoogleLogin={onGoogleLogin}
        onFacebookSubmit={(token) => void onFacebookSubmit(token)}
      />
    </app-login>
  );
}
