import type { components } from '../api/schema';
import { api } from '../app-services';
import { unwrap } from '../http/http-error';

export type CheckoutUrlResponse = components['schemas']['CheckoutUrlResponse'];
export type PortalUrlResponse = components['schemas']['PortalUrlResponse'];

/**
 * The BFF's billing endpoints the Premium page calls: Angular's `BillingService`, call for call
 * (its entitlement read is the entitlement store's, `entitlement-store.ts`). Checkout and the
 * portal each return a URL on the payment provider's site, which the page sends the browser to.
 * An object, so a spec can stand in for either call.
 */
export const billing = {
  startCheckout: (): Promise<CheckoutUrlResponse> =>
    unwrap(api.POST('/api/v1/billing/checkout-session')),
  openPortal: (): Promise<PortalUrlResponse> => unwrap(api.POST('/api/v1/billing/portal-session')),
};
