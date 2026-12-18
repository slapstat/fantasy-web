import { environment } from '../../src/environments/environment';
import type { AuthCredentials } from '../../src/app/auth/auth-form/model';
import {
  GOOGLE_STATE_KEY,
  googleAuthUrl,
  googleRedirectUri,
  takeGoogleState,
} from '../../src/app/services/google-oauth';
import { api, session } from '../app-services';
import { unwrap } from '../http/http-error';
import { analytics } from '../reporting/reporting';
import type { AuthResponse } from '../session/session-store';

/** This tab's sessionStorage, or null where the browser refuses it. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * What the sign-in pages ask of the BFF and of the session: the form-facing half of Angular's
 * `AuthService`, method for method. Each sign-in ends in the session store's `storeTokens`, which
 * keeps the session where Angular's pages read it and goes on to the page the visitor was headed
 * for. Each call rejects with an `HttpError` when the BFF refuses it. A plain object, so a spec
 * can stand in for one call.
 */
export const auth = {
  async login(credentials: AuthCredentials): Promise<AuthResponse> {
    const response = await unwrap(api.POST('/api/v1/auth/login', { body: credentials }));
    session.storeTokens(response);
    return response;
  },

  async register(credentials: AuthCredentials): Promise<AuthResponse> {
    const response = await unwrap(api.POST('/api/v1/auth/register', { body: credentials }));
    session.storeTokens(response);
    analytics.capture('user_registered');
    return response;
  },

  /** Leaves for Google's consent page, with a `state` of this tab's own (google-oauth.ts). */
  startGoogleRedirect(): void {
    const state = crypto.randomUUID();
    tabStorage()?.setItem(GOOGLE_STATE_KEY, state);
    window.location.assign(
      googleAuthUrl(environment.googleClientId, window.location.origin, state),
    );
  },

  /**
   * Lands Google's redirect: checks the `state` it brought back against the one this tab sent,
   * then has the BFF exchange the code (the confidential half happens there). A missing or
   * mismatched state fails closed, without asking the BFF anything.
   */
  async completeGoogleLogin(code: string, state: string): Promise<AuthResponse> {
    if (!takeGoogleState(tabStorage(), state)) {
      throw new Error('Google sign-in could not be verified.');
    }
    const response = await unwrap(
      api.POST('/api/v1/auth/google/code', {
        body: { code, redirectUri: googleRedirectUri(window.location.origin) },
      }),
    );
    session.storeTokens(response);
    return response;
  },

  async facebookLogin(accessToken: string): Promise<AuthResponse> {
    const response = await unwrap(api.POST('/api/v1/auth/facebook', { body: { accessToken } }));
    session.storeTokens(response);
    return response;
  },

  async forgotPassword(email: string): Promise<void> {
    await unwrap(api.POST('/api/v1/auth/password/forgot', { body: { email } }));
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await unwrap(api.POST('/api/v1/auth/password/reset', { body: { token, newPassword } }));
  },

  async verifyEmail(token: string): Promise<void> {
    await unwrap(api.POST('/api/v1/auth/verify', { body: { token } }));
    session.markEmailVerified();
  },

  /**
   * Keeps where the visitor was headed until they have signed in, across the switch between the
   * two forms and the hop to Google; forgets an earlier one when they arrive without one.
   */
  rememberReturnUrl(url: string | null | undefined): void {
    session.rememberReturnUrl(url);
  },
};
