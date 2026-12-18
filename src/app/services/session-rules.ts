/**
 * The session's storage and its rules, free of any framework: `AuthService` reads them, and so
 * does React's session store (`app/session/session-store.ts`). Both apps run on one origin and
 * share localStorage, so a key or a rule spelt differently in one of them would sign the visitor
 * out, or in as someone else, on the way from one app's page to the other's.
 */

/** localStorage: the access token, a JWT. */
export const TOKEN_KEY = 'auth_token';
/**
 * localStorage: where the refresh token used to be kept. It lives in an HttpOnly cookie the BFF
 * sets now, out of reach of script and of Safari's seven-day cap on script-writable storage; this
 * key is only read to carry a session from before that move across once, and is then removed.
 */
export const LEGACY_REFRESH_TOKEN_KEY = 'refresh_token';
/** localStorage: `'true'` for an admin account. */
export const ADMIN_KEY = 'is_admin';
/** localStorage: `'false'` for an account whose email is unverified; see `isEmailVerifiedValue`. */
export const EMAIL_VERIFIED_KEY = 'email_verified';
/** sessionStorage: the page to land on once signed in; see `isInternalPath`. */
export const RETURN_URL_KEY = 'auth_return_url';

/**
 * Absent means "unknown" — treat as verified so we never nag a session predating this flag; the
 * real value lands on the next login/refresh. Only an explicit 'false' shows the banner.
 */
export function isEmailVerifiedValue(stored: string | null): boolean {
  return stored !== 'false';
}

/**
 * How long the guards wait on a page load's session restore before treating the visitor as signed
 * out. A refresh normally answers in well under a second; a hung server (staging's BFF deadlocked
 * on 2026-09-11) would otherwise hold every first page, the landing page included, until the 60 s
 * write timeout.
 */
export const RESTORE_WAIT_MS = 5000;

/**
 * How long signing out waits for the BFF to clear the refresh cookie before a page load takes the
 * visitor to the other app's `/login`: one round trip normally, and a hung server holds nobody on
 * a signed-out page. The page load would cancel the request, and the form's page would then sign
 * this browser back in from the cookie.
 */
export const LOGOUT_WAIT_MS = 2000;

/** The forms and the pages that only exist to get someone to one. */
export const AUTH_PATHS = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/auth',
];

export function isAuthPage(url: string): boolean {
  const path = url.split('?')[0];
  return AUTH_PATHS.some((auth) => path === auth || path.startsWith(`${auth}/`));
}

/**
 * A path on this site, and nothing else. Rejects an absolute URL, and `//evil.example` with it —
 * the browser reads a protocol-relative URL as another origin, and it starts with a slash like
 * any local path does.
 */
export function isInternalPath(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/\\');
}

/** The claims the app reads from the access token. */
export interface SessionClaims {
  sub?: string;
  email?: string;
}

/** The access token's payload, or null when there is none or it does not decode. */
export function claimsOf(token: string | null | undefined): SessionClaims | null {
  const payload = token?.split('.')[1];
  if (!payload) {
    return null;
  }
  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) as SessionClaims;
  } catch {
    return null;
  }
}

/**
 * The account UUID from the token's `sub` claim: the identifier analytics and error reporting
 * use. The `email` claim lives in the same payload and must never be used in its place.
 */
export function userIdOf(token: string | null | undefined): string | null {
  const subject = claimsOf(token)?.sub;
  return typeof subject === 'string' ? subject : null;
}

/** The signed-in user's email, from the token's `email` claim. */
export function emailOf(token: string | null | undefined): string | null {
  const email = claimsOf(token)?.email;
  return typeof email === 'string' ? email : null;
}

/** Whoever hears whose session this is: analytics and error reporting. */
export interface IdentityFollower {
  identify(userId: string): void;
  reset(): void;
}

/**
 * Tells analytics and error reporting whose session this is: the account UUID from the token's
 * `sub` claim, or nobody once the token has gone. Each app calls it from the one place that reads
 * or writes the token, so neither follower can lag the session or disagree with the other.
 */
export function followIdentity(
  token: string | null | undefined,
  followers: readonly IdentityFollower[],
): void {
  const userId = userIdOf(token);
  for (const follower of followers) {
    if (userId) {
      follower.identify(userId);
    } else {
      follower.reset();
    }
  }
}
