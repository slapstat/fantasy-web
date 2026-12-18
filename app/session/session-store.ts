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
  RESTORE_WAIT_MS,
  RETURN_URL_KEY,
  TOKEN_KEY,
  userIdOf,
} from '../../src/app/services/session-rules';
import { isRefreshRefusal } from '../../src/app/interceptors/request-policy';
import type { components } from '../api/schema';
import { HttpError } from '../http/http-error';
import { createStore, type Store } from '../store';

export type AuthResponse = components['schemas']['AuthResponse'];

/** What a page reads of the session; replaced, never changed in place. */
export interface SessionSnapshot {
  readonly loggedIn: boolean;
  readonly admin: boolean;
  readonly emailVerified: boolean;
}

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
  const snapshot = createStore<SessionSnapshot>(read());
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
    snapshot.set({ loggedIn: false, admin: false, emailVerified: true });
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
      deps.requestLogout().catch(() => {
        // Deliberately unreported, as in AuthService.logout: signing out goes ahead regardless.
      });
      endSession();
      deps.navigate('/login');
    },
    endExpiredSession() {
      endSession();
      const lost = deps.currentUrl();
      deps.navigate(
        isAuthPage(lost)
          ? '/login'
          : `/login?${new URLSearchParams({ returnUrl: lost }).toString()}`,
      );
    },
    rememberReturnUrl(url) {
      if (url && isInternalPath(url)) {
        tab?.setItem(RETURN_URL_KEY, url);
        return;
      }
      tab?.removeItem(RETURN_URL_KEY);
    },
  };
}
