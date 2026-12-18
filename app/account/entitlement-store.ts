import type { components } from '../api/schema';
import type { SessionSnapshot } from '../session/session-store';
import { createStore, type Store } from '../store';

export type EntitlementsResponse = components['schemas']['EntitlementsResponse'];

/** What a page reads of the account's plan; replaced, never changed in place. */
export interface EntitlementSnapshot {
  readonly premium: boolean;
  readonly status: string;
  readonly currentPeriodEnd: string | null;
  readonly cancelAtPeriodEnd: boolean;
  /** What premium rests on: 'none', 'subscription', 'grant' or 'both'. */
  readonly source: string;
  readonly premiumUntil: string | null;
  readonly loadState: 'idle' | 'loading' | 'loaded' | 'error';
}

/** Knowing nothing: no account, or one whose plan has not been read. */
const UNKNOWN: Omit<EntitlementSnapshot, 'loadState'> = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
};

const IDLE: EntitlementSnapshot = { ...UNKNOWN, loadState: 'idle' };

export interface EntitlementDeps {
  readonly session: Store<SessionSnapshot>;
  /** GET /api/v1/billing/entitlements. */
  readonly getEntitlements: () => Promise<EntitlementsResponse>;
}

export interface EntitlementStore {
  readonly snapshot: Store<EntitlementSnapshot>;
  /** Follows the session from now on, once per document (see `AccountStore.follow`). */
  follow(): void;
  /**
   * Reads the plan again, for the signed-in account only: without one the read can only come back
   * 401 (Angular's `EntitlementService.refresh` says why the rule sits here).
   */
  refresh(): void;
}

/**
 * The account's plan, read live: Angular's `EntitlementService`, whose comment says why it is
 * a live read rather than a claim of the token, and why it follows the session. A failed read
 * falls back to the non-premium default, so an error never leaves a stale "premium" unlocked.
 */
export function createEntitlementStore(deps: EntitlementDeps): EntitlementStore {
  const snapshot = createStore<EntitlementSnapshot>(IDLE);
  let following = false;
  let wasSignedIn: boolean | null = null;

  function refresh(): void {
    if (!deps.session.get().loggedIn) {
      return;
    }
    // What is known stays while it is read again: a subscriber's plan does not blink to free.
    snapshot.set({ ...snapshot.get(), loadState: 'loading' });
    deps.getEntitlements().then(
      (entitlement) =>
        snapshot.set({
          premium: entitlement.premium,
          status: entitlement.status,
          currentPeriodEnd: entitlement.currentPeriodEnd ?? null,
          cancelAtPeriodEnd: entitlement.cancelAtPeriodEnd,
          source: entitlement.source,
          premiumUntil: entitlement.premiumUntil ?? null,
          loadState: 'loaded',
        }),
      () => snapshot.set({ ...UNKNOWN, loadState: 'error' }),
    );
  }

  const sessionChanged = () => {
    const signedIn = deps.session.get().loggedIn;
    if (signedIn === wasSignedIn) {
      return;
    }
    wasSignedIn = signedIn;
    if (signedIn) {
      refresh();
    } else {
      // Back to knowing nothing, so the next account to sign in never inherits the last one's plan.
      snapshot.set(IDLE);
    }
  };

  return {
    snapshot,
    follow() {
      if (following) {
        return;
      }
      following = true;
      deps.session.subscribe(sessionChanged);
      sessionChanged();
    },
    refresh,
  };
}

/**
 * The plan as the header may state it. Null until it is known: "Free plan" said of a subscriber
 * whose entitlement has not landed yet is wrong, not merely early, and the header link that sells
 * Premium to a free account would be selling it to someone who already pays.
 */
export function planOf(entitlement: EntitlementSnapshot): 'premium' | 'free' | null {
  if (entitlement.premium) {
    return 'premium';
  }
  return entitlement.loadState === 'loaded' ? 'free' : null;
}
