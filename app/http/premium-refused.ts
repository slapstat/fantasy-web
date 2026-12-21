import { isPremiumRefusalStatus } from '../../src/app/shared/premium/premium-refusal';
import { HttpError } from './http-error';

/**
 * Whether the BFF refused a call for want of a subscription this account does not have: Angular's
 * `isPremiumRefusal` (`shared/premium/premium-refused.ts`), over React's `HttpError`. Both read the
 * rule, and the one message for it, from `premium-refusal.ts`, whose comment says why the message
 * does not ask the reader to try again.
 */
export function isPremiumRefusal(error: unknown): boolean {
  return error instanceof HttpError && isPremiumRefusalStatus(error.status);
}

export { PREMIUM_REFUSED_MESSAGE } from '../../src/app/shared/premium/premium-refusal';
