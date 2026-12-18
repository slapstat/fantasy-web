import type { components } from '../api/schema';
import type { SessionSnapshot } from '../session/session-store';
import { createStore, type Store } from '../store';

export type AccountResponse = components['schemas']['AccountResponse'];

/** What a page reads of the signed-in account's own profile; replaced, never changed in place. */
export interface AccountSnapshot {
  /** The profile as the BFF last sent it; null until it has, and without a session. */
  readonly account: AccountResponse | null;
  /** The public name; null until it is set, and without a session. */
  readonly username: string | null;
  /**
   * An object URL for the picture, or null without one. The picture sits behind the bearer token,
   * which an `<img src>` cannot send, so it is fetched as a blob and handed to the image as a URL
   * of its own. Each new value revokes the one before it.
   */
  readonly avatarUrl: string | null;
}

const NO_ACCOUNT: AccountSnapshot = { account: null, username: null, avatarUrl: null };

export interface AccountDeps {
  readonly session: Store<SessionSnapshot>;
  /** The email the session's token claims, which stands in until the profile has loaded. */
  readonly tokenEmail: () => string | null;
  /** GET /api/v1/account. */
  readonly getAccount: () => Promise<AccountResponse>;
  /** GET /api/v1/account/avatar: the picture, or null for the empty 204 of an account without one. */
  readonly getAvatar: () => Promise<Blob | null>;
  /** PUT /api/v1/account/username. */
  readonly putUsername: (username: string) => Promise<AccountResponse>;
  /** PUT /api/v1/account/avatar, the picture as the form's `file`. */
  readonly putAvatar: (picture: Blob) => Promise<void>;
  /** DELETE /api/v1/account/avatar. */
  readonly deleteAvatar: () => Promise<void>;
  readonly createObjectURL: (picture: Blob) => string;
  readonly revokeObjectURL: (url: string) => void;
}

export interface AccountStore {
  readonly snapshot: Store<AccountSnapshot>;
  /**
   * The account's email: from the profile once it has loaded, and from the token's own claim
   * until then, so the header has something to show from the first frame.
   */
  email(): string | null;
  /**
   * Follows the session from now on: loads the profile and the picture when one starts, or at
   * once if one is there, and drops both when it ends. Once per document, however often it is
   * called; the shell calls it, as Angular's root component brings `AccountService` up.
   */
  follow(): void;
  load(): Promise<AccountResponse>;
  loadAvatar(): Promise<Blob | null>;
  /** Sets the public name, and remembers the profile the BFF answers with. */
  setUsername(username: string): Promise<AccountResponse>;
  /** Uploads the picture, and shows it from then on without fetching it back. */
  setAvatar(picture: Blob): Promise<void>;
  removeAvatar(): Promise<void>;
}

/**
 * The signed-in account's own profile, its public name and its picture: Angular's
 * `AccountService`, whose comment says why both are cached and why they follow the session.
 */
export function createAccountStore(deps: AccountDeps): AccountStore {
  const snapshot = createStore<AccountSnapshot>(NO_ACCOUNT);
  let following = false;
  let wasSignedIn: boolean | null = null;

  const remember = (account: AccountResponse) =>
    snapshot.set({ ...snapshot.get(), account, username: account.username ?? null });

  const rememberAvatar = (picture: Blob | null) => {
    const previous = snapshot.get().avatarUrl;
    if (previous) {
      deps.revokeObjectURL(previous);
    }
    snapshot.set({
      ...snapshot.get(),
      avatarUrl: picture ? deps.createObjectURL(picture) : null,
    });
  };

  const load = () =>
    deps.getAccount().then((account) => {
      remember(account);
      return account;
    });

  const loadAvatar = () =>
    deps.getAvatar().then((body) => {
      const picture = body instanceof Blob && body.size > 0 ? body : null;
      rememberAvatar(picture);
      return picture;
    });

  const sessionChanged = () => {
    const signedIn = deps.session.get().loggedIn;
    if (signedIn === wasSignedIn) {
      return;
    }
    wasSignedIn = signedIn;
    if (signedIn) {
      // The header has a fallback for both (the first letter of the name, or of the email), and
      // the page underneath reports an outage in its own words; a second report from the header
      // would say nothing the page does not.
      load().catch(() => undefined);
      loadAvatar().catch(() => undefined);
    } else {
      rememberAvatar(null);
      snapshot.set(NO_ACCOUNT);
    }
  };

  return {
    snapshot,
    email: () => snapshot.get().account?.email ?? deps.tokenEmail(),
    follow() {
      if (following) {
        return;
      }
      following = true;
      deps.session.subscribe(sessionChanged);
      sessionChanged();
    },
    load,
    loadAvatar,
    setUsername: (username) =>
      deps.putUsername(username).then((account) => {
        remember(account);
        return account;
      }),
    setAvatar: (picture) => deps.putAvatar(picture).then(() => rememberAvatar(picture)),
    removeAvatar: () => deps.deleteAvatar().then(() => rememberAvatar(null)),
  };
}
