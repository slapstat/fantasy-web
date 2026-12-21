import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entitlements } from '../app-services';
import { type AiProjectionAccess, useAiProjectionAccess } from './ai-projection-access';
import type { EntitlementSnapshot } from './entitlement-store';

// Angular's ai-projection-access.spec.ts, case for case.

const FREE: EntitlementSnapshot = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
  loadState: 'loaded',
};

describe('useAiProjectionAccess', () => {
  let access: { readonly current: AiProjectionAccess };

  /** The plan as the hook reads it, `FREE` with whatever the case changes. */
  const setPlan = (plan: Partial<EntitlementSnapshot>) =>
    act(() => entitlements.snapshot.set({ ...FREE, ...plan }));

  beforeEach(() => {
    entitlements.snapshot.set(FREE);
    access = renderHook(() => useAiProjectionAccess()).result;
  });

  afterEach(() => {
    entitlements.snapshot.set({ ...FREE, loadState: 'idle' });
  });

  it('locks the AI projection for an account without a subscription', () => {
    expect(access.current.locked).toBe(true);
  });

  it('leaves it open to a subscriber', () => {
    setPlan({ premium: true });

    expect(access.current.locked).toBe(false);
  });

  /**
   * The entitlement is a live read that says non-premium until it lands. Locking on that would
   * put a padlock on a subscriber's own feature for the length of a request, every time they
   * open the page.
   */
  it('waits for the entitlement before locking anything', () => {
    setPlan({ loadState: 'loading' });

    expect(access.current.locked).toBe(false);

    setPlan({ loadState: 'loaded' });

    expect(access.current.locked).toBe(true);
  });

  /**
   * A read that failed is settled: we do not know, the server will refuse anyway, and the
   * pitch is a better thing to meet than a refusal with no explanation attached.
   */
  it('treats a failed read as settled, so the pitch shows rather than a later refusal', () => {
    setPlan({ loadState: 'error' });

    expect(access.current.locked).toBe(true);
  });

  describe('readsWholeBoard', () => {
    it('is true for a subscriber', () => {
      setPlan({ premium: true });

      expect(access.current.readsWholeBoard).toBe(true);
    });

    it('is false for an account without a subscription', () => {
      expect(access.current.readsWholeBoard).toBe(false);
    });

    /** Answering false early would show a subscriber the free teaser before their own board. */
    it('is unknown until the entitlement has landed, and false after a failed read', () => {
      setPlan({ loadState: 'loading' });

      expect(access.current.readsWholeBoard).toBeNull();

      setPlan({ loadState: 'error' });

      expect(access.current.readsWholeBoard).toBe(false);
    });
  });
});
