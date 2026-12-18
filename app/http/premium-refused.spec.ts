import { describe, expect, it } from 'vitest';
import { HttpError } from './http-error';
import { isPremiumRefusal, PREMIUM_REFUSED_MESSAGE } from './premium-refused';

// Angular's isPremiumRefusal has no spec of its own; its pages' specs hold it. React's pages that
// will read it (the draft picker, the new-projection page) have not moved yet, so it is held here.
describe('isPremiumRefusal', () => {
  it('reads a 403 from the BFF as a refusal for want of a subscription', () => {
    expect(isPremiumRefusal(new HttpError(403, '/api/v1/projections'))).toBe(true);
  });

  it('reads nothing else as one', () => {
    expect(isPremiumRefusal(new HttpError(401, '/api/v1/projections'))).toBe(false);
    expect(isPremiumRefusal(new HttpError(0, '/api/v1/projections'))).toBe(false);
    expect(isPremiumRefusal(new Error('403'))).toBe(false);
  });

  // "Please try again" over a refusal that will never change is the worst thing to say.
  it('says where to subscribe, and never to try again', () => {
    expect(PREMIUM_REFUSED_MESSAGE).toContain('Open Premium from the account menu');
    expect(PREMIUM_REFUSED_MESSAGE).not.toMatch(/try again/i);
  });
});
