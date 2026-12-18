/**
 * How either app tells that the BFF refused a request for want of a subscription, and what it
 * says then, free of any framework: Angular's `premium-refused.ts` and React's
 * `app/http/premium-refused.ts` read their errors through it.
 *
 * <p>The pages hold these requests back on their own, so reaching one means the two disagreed:
 * a subscription that lapsed mid-session, an entitlement read that failed, or the moment
 * between a page rendering and the live read landing. Rare, but the message matters — "please
 * try again" over a refusal that will never change is the worst thing to say.
 */
export function isPremiumRefusalStatus(status: number): boolean {
  return status === 403;
}

export const PREMIUM_REFUSED_MESSAGE =
  'The AI projection is part of Premium. Open Premium from the account menu to subscribe.';
