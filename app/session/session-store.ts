import {
  ADMIN_KEY,
  EMAIL_VERIFIED_KEY,
  emailOf,
  followIdentity,
  type IdentityFollower,
  isAuthPage,
  isEmailVerifiedValue,
  isInternalPath,
  LEGACY_REFRESH_TOKEN_KEY,
  LOGOUT_WAIT_MS,
  RESTORE_WAIT_MS,
  RETURN_URL_KEY,
  TOKEN_KEY,
  userIdOf,
} from '../../src/app/services/session-rules';
import { isRefreshRefusal } from '../../src/app/interceptors/request-policy';
import type { components } from '../api/schema';
import { HttpError } from '../http/http-error';
import { routerHref } from '../shared/link/router-href';
import { createStore, type Store } from '../store';

export type AuthResponse = components['schemas']['AuthResponse'];

/** What a page reads of the session; replaced, never changed in place. */
export interface SessionSnapshot {
  readonly loggedIn: boolean;
  readonly admin: boolean;
  readonly emailVerified: boolean;
}

/** No session: what a page rendered at build time shows, and what signing out leaves. */
export const SIGNED_OUT: SessionSnapshot = { loggedIn: false, admin: false, emailVerified: true };

export { LOGOUT_WAIT_MS };

export interface SessionDeps {
  /** localStorage, or null where the browser refuses it. */
  readonly local: Storage | null;
  /** sessionStorage, or null where the browser refuses it. */
  readonly tab: Storage | null;
  /** POST /api/v1/auth/refresh; rejects with an `HttpError`. */
  readonly requestRefresh: (legacyRefreshToken: string | null) => Promise<AuthResponse>;
  /** POST /api/v1/auth/logout, which clears the refresh cookie script cannot touch. */
  readonly requestLogout: () => Promise<unknown>;
  /** Analytics and error reporting, which hear whose session this is. */
  readonly followers: readonly IdentityFollower[];
  /** Goes to a page of this site: React's router for its own, a page load for Angular's. */
  readonly navigate: (url: string) => void;
  /** Whether `navigate` to this address loads another page, which cancels requests in flight. */
  readonly loadsPage: (url: string) => boolean;
  /** The page being read: path, query and fragment. */
  readonly currentUrl: () => string;
}

export interface SessionStore {
  /** Signed in or not, admin, verified: what pages render from. */
  readonly snapshot: Store<SessionSnapshot>;
  token(): string | null;
  userId(): string | null;
  email(): string | null;
  refresh(): Promise<AuthResponse>;
  restoreSession(): Promise<void>;
  storeTokens(response: AuthResponse, options?: { thenNavigate: boolean }): void;
  logout(): void;
  endExpiredSession(): void;
  rememberReturnUrl(url: string | null | undefined): void;
  /** The address was confirmed: the nudge to verify it goes, here and on the next page load. */
  markEmailVerified(): void;
}

/**
 * React's session: Angular's `AuthService` without the forms, on the same storage and the same
 * rules (`session-rules.ts`), so a visitor stays signed in, or out, as they cross from one app's
 * page to the other's. Everything here mirrors a method of `AuthService`; the comments there say
 * why each rule is what it is.
 */
export function createSessionStore(deps: SessionDeps): SessionStore {
  const { local, tab } = deps;
  const read = (): SessionSnapshot => ({
    loggedIn: !!local?.getItem(TOKEN_KEY),
    admin: local?.getItem(ADMIN_KEY) === 'true',
    emailVerified: isEmailVerifiedValue(local?.getItem(EMAIL_VERIFIED_KEY) ?? null),
  });
  const snapshot = createStore<SessionSnapshot>(read(), SIGNED_OUT);
  let refreshInFlight: Promise<AuthResponse> | null = null;
  let sessionRestore: Promise<void> | null = null;

  const token = () => local?.getItem(TOKEN_KEY) ?? null;
  const follow = () => followIdentity(token(), deps.followers);

  function takeReturnUrl(): string | null {
    const url = tab?.getItem(RETURN_URL_KEY) ?? null;
    tab?.removeItem(RETURN_URL_KEY);
    return url && isInternalPath(url) ? url : null;
  }

  function storeTokens(response: AuthResponse, options = { thenNavigate: true }): void {
    local?.setItem(TOKEN_KEY, response.token);
    // The cookie that came with this response is the refresh token from here on.
    local?.removeItem(LEGACY_REFRESH_TOKEN_KEY);
    local?.setItem(ADMIN_KEY, String(response.admin));
    local?.setItem(EMAIL_VERIFIED_KEY, String(response.emailVerified));
    snapshot.set({ loggedIn: true, admin: response.admin, emailVerified: response.emailVerified });
    follow();
    if (options.thenNavigate) {
      deps.navigate(takeReturnUrl() ?? '/home');
    }
  }

  function endSession(): void {
    local?.removeItem(TOKEN_KEY);
    local?.removeItem(LEGACY_REFRESH_TOKEN_KEY);
    local?.removeItem(ADMIN_KEY);
    local?.removeItem(EMAIL_VERIFIED_KEY);
    snapshot.set(SIGNED_OUT);
    // Without this the next person to sign in on this browser inherits the previous identity.
    follow();
  }

  function refresh(): Promise<AuthResponse> {
    refreshInFlight ??= deps
      .requestRefresh(local?.getItem(LEGACY_REFRESH_TOKEN_KEY) ?? null)
      .then((response) => {
        // Stored but not followed by a navigation: a refresh happens behind the page.
        storeTokens(response, { thenNavigate: false });
        return response;
      })
      .finally(() => {
        refreshInFlight = null;
      });
    return refreshInFlight;
  }

  function attemptRestore(): Promise<void> {
    if (!local || token()) {
      return Promise.resolve();
    }
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const attempt = refresh().then(
      () => undefined,
      (error: unknown) => {
        // A token the server refused will be refused on every load after this one too.
        if (error instanceof HttpError && isRefreshRefusal(error.status)) {
          local.removeItem(LEGACY_REFRESH_TOKEN_KEY);
        }
      },
    );
    const timeLimit = new Promise<void>((resolve) => {
      giveUp = setTimeout(resolve, RESTORE_WAIT_MS);
    });
    return Promise.race([attempt, timeLimit]).finally(() => clearTimeout(giveUp));
  }

  // A session carried over from an earlier page load never passes through storeTokens.
  if (snapshot.get().loggedIn) {
    follow();
  }

  return {
    snapshot,
    token,
    userId: () => userIdOf(token()),
    email: () => emailOf(token()),
    refresh,
    restoreSession() {
      sessionRestore ??= attemptRestore();
      return sessionRestore;
    },
    storeTokens,
    logout() {
      const cleared = deps.requestLogout().catch(() => {
        // Deliberately unreported, as in AuthService.logout: signing out goes ahead regardless.
      });
      endSession();
      if (!deps.loadsPage('/login')) {
        deps.navigate('/login');
        return;
      }
      // AuthService.logout goes to the form at once, inside Angular, and the request finishes
      // behind it. A page load would cancel it, and the form's page would then sign this browser
      // back in from the refresh cookie the request was to clear: so the page load waits for the
      // answer, LOGOUT_WAIT_MS at most.
      let giveUp: ReturnType<typeof setTimeout> | undefined;
      const timeLimit = new Promise<void>((resolve) => {
        giveUp = setTimeout(resolve, LOGOUT_WAIT_MS);
      });
      void Promise.race([cleared, timeLimit]).then(() => {
        clearTimeout(giveUp);
        deps.navigate('/login');
      });
    },
    endExpiredSession() {
      endSession();
      const lost = deps.currentUrl();
      // Written as Angular's router writes `queryParams: { returnUrl }`.
      deps.navigate(
        isAuthPage(lost) ? '/login' : routerHref('/login', { query: { returnUrl: lost } }),
      );
    },
    rememberReturnUrl(url) {
      if (url && isInternalPath(url)) {
        tab?.setItem(RETURN_URL_KEY, url);
        return;
      }
      tab?.removeItem(RETURN_URL_KEY);
    },
    markEmailVerified() {
      // As AuthService.verifyEmail writes it, signed in or not.
      local?.setItem(EMAIL_VERIFIED_KEY, 'true');
      snapshot.set({ ...snapshot.get(), emailVerified: true });
    },
  };
}
