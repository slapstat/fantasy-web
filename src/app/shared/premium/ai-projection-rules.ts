/** What the two answers below read of the account's plan, in either app. */
export interface PlanRead {
  readonly premium: boolean;
  readonly loadState: 'idle' | 'loading' | 'loaded' | 'error';
}

/**
 * The rules behind `AiProjectionAccess` (Angular's, `ai-projection-access.ts`, whose comment says
 * what they are for) and React's `useAiProjectionAccess` (`app/account/ai-projection-access.ts`),
 * free of any framework, so the two apps cannot lock the AI projection on different terms.
 *
 * The entitlement is a live read and says non-premium until it lands, so acting on it early
 * would put a lock on a subscriber's own feature for the length of a request. Nothing is
 * locked until the answer is in. A read that failed counts as in: we do not know, the server
 * will refuse anyway, and the pitch is a better thing to meet than an unexplained refusal.
 */
function settled(plan: PlanRead): boolean {
  return plan.loadState === 'loaded' || plan.loadState === 'error';
}

/** Whether this account still has to buy the AI projection. */
export function aiProjectionLocked(plan: PlanRead): boolean {
  return !plan.premium && settled(plan);
}

/**
 * Whether the BFF serves this account the model's whole board, and not only the free teaser.
 * Null until the entitlement has landed, since it says non-premium until then and acting on
 * that would draw a subscriber the teaser first. A read that failed is settled as false: the
 * teaser is what the BFF would serve on the same doubt.
 */
export function readsWholeBoard(plan: PlanRead): boolean | null {
  if (plan.premium) {
    return true;
  }
  return settled(plan) ? false : null;
}
