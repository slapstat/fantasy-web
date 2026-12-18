import { HttpErrorResponse } from '@angular/common/http';
import { isPremiumRefusalStatus } from './premium-refusal';

/**
 * What the BFF answers when a request needs a subscription this account does not have
 * (`premium-refusal.ts` says when that happens, and why the message is what it is).
 */
export function isPremiumRefusal(error: unknown): boolean {
  return error instanceof HttpErrorResponse && isPremiumRefusalStatus(error.status);
}

export { PREMIUM_REFUSED_MESSAGE } from './premium-refusal';
