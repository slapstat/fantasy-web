/**
 * "Continue with Google" as a top-level redirect, free of any framework: `AuthService` and React's
 * sign-in pages (`app/auth/auth.ts`) both start it and both land it, and the two halves may run in
 * different apps, so the state's key and the redirect address are spelt once, here.
 *
 * Unlike Google's embedded button (a third-party script and iframe that iOS Safari's tracking
 * prevention silently blocks), a top-level navigation always works. A random `state` kept in
 * sessionStorage guards the round trip against CSRF.
 */

/** sessionStorage: the `state` sent to Google, checked once when Google sends the visitor back. */
export const GOOGLE_STATE_KEY = 'google_oauth_state';

/** Where Google sends the visitor back, the page that finishes the sign-in. */
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';

/** The redirect address registered with Google, on this site's origin. */
export function googleRedirectUri(origin: string): string {
  return `${origin}${GOOGLE_CALLBACK_PATH}`;
}

/** Google's consent page for the authorization-code flow, carrying `state`. */
export function googleAuthUrl(clientId: string, origin: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(origin),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

/**
 * Whether Google sent back the `state` this tab sent, which is used up either way so it cannot be
 * replayed. A missing state fails closed, as a mismatched one does.
 */
export function takeGoogleState(storage: Storage | null, state: string): boolean {
  const expected = storage?.getItem(GOOGLE_STATE_KEY) ?? null;
  storage?.removeItem(GOOGLE_STATE_KEY);
  return !!expected && expected === state;
}
