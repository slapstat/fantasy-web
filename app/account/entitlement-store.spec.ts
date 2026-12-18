import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SIGNED_OUT, type SessionSnapshot } from '../session/session-store';
import { createStore } from '../store';
import {
  createEntitlementStore,
  type EntitlementSnapshot,
  type EntitlementsResponse,
  planOf,
} from './entitlement-store';

const PREMIUM: EntitlementsResponse = {
  premium: true,
  status: 'active',
  currentPeriodEnd: '2027-01-01T00:00:00Z',
  cancelAtPeriodEnd: false,
  source: 'subscription',
};
const SIGNED_IN: SessionSnapshot = { loggedIn: true, admin: false, emailVerified: true };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const session = createStore<SessionSnapshot>(SIGNED_OUT);
  const getEntitlements = vi.fn(() => Promise.resolve(PREMIUM));
  return {
    session,
    getEntitlements,
    entitlements: createEntitlementStore({ session, getEntitlements }),
  };
}

describe('createEntitlementStore', () => {
  let store: ReturnType<typeof setup>;

  beforeEach(() => {
    store = setup();
  });

  it('applies a premium entitlement on refresh', async () => {
    const { entitlements, session } = store;
    session.set(SIGNED_IN);

    entitlements.refresh();
    expect(entitlements.snapshot.get().loadState).toEqual('loading');
    await settle();

    expect(entitlements.snapshot.get()).toMatchObject({
      premium: true,
      status: 'active',
      currentPeriodEnd: '2027-01-01T00:00:00Z',
      loadState: 'loaded',
    });
  });

  it('falls back to non-premium when the read fails', async () => {
    const { entitlements, session, getEntitlements } = store;
    session.set(SIGNED_IN);
    entitlements.refresh();
    await settle();
    getEntitlements.mockRejectedValue(new Error('boom'));

    entitlements.refresh();
    await settle();

    expect(entitlements.snapshot.get()).toMatchObject({
      premium: false,
      status: 'none',
      loadState: 'error',
    });
  });

  /**
   * The plan belongs to an account, so a read without one can only be refused; it is also what a
   * page prerendered at build time would ask, where nobody is ever signed in.
   */
  it('asks nothing, and stays idle, for a signed-out visitor', () => {
    const { entitlements, getEntitlements } = store;

    entitlements.refresh();

    expect(getEntitlements).not.toHaveBeenCalled();
    expect(entitlements.snapshot.get()).toMatchObject({ premium: false, loadState: 'idle' });
  });

  /**
   * Signing in is a navigation, not a reload, so a load that happened once at start-up missed
   * everyone who signed in during the session. The entitlement has to follow the session.
   */
  describe('following the session', () => {
    it('loads the entitlement when a session starts', async () => {
      const { entitlements, session, getEntitlements } = store;
      entitlements.follow();

      session.set(SIGNED_IN);
      await settle();

      expect(getEntitlements).toHaveBeenCalledOnce();
      expect(entitlements.snapshot.get()).toMatchObject({ premium: true, loadState: 'loaded' });
    });

    // The next account to sign in on this browser must not inherit the last one's plan.
    it('forgets the entitlement when the session ends', async () => {
      const { entitlements, session } = store;
      entitlements.follow();
      session.set(SIGNED_IN);
      await settle();

      session.set(SIGNED_OUT);

      expect(entitlements.snapshot.get()).toMatchObject({
        premium: false,
        status: 'none',
        loadState: 'idle',
      });
    });
  });
});

describe('planOf', () => {
  const known = (premium: boolean, loadState: EntitlementSnapshot['loadState']) =>
    ({ premium, loadState }) as EntitlementSnapshot;

  // "Free plan" said of a subscriber whose plan has not landed yet is wrong, not merely early.
  it('states the plan only once it is known', () => {
    expect(planOf(known(true, 'loaded'))).toBe('premium');
    expect(planOf(known(false, 'loaded'))).toBe('free');
    expect(planOf(known(false, 'loading'))).toBeNull();
    expect(planOf(known(false, 'idle'))).toBeNull();
    expect(planOf(known(false, 'error'))).toBeNull();
  });
});
