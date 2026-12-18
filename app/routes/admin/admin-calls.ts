import type { components } from '../../api/schema';
import { api } from '../../app-services';
import { unwrap } from '../../http/http-error';

export type SyncRunResponse = components['schemas']['SyncRunResponse'];
export type YahooProbeResponse = components['schemas']['YahooProbeResponse'];
export type LeagueSummary = components['schemas']['LeagueSummary'];
export type AdminPremiumCustomerResponse = components['schemas']['AdminPremiumCustomerResponse'];
export type AdminGrantPremiumRequest = components['schemas']['AdminGrantPremiumRequest'];
export type AdminPremiumGrantResponse = components['schemas']['AdminPremiumGrantResponse'];

/**
 * What the admin page asks of the BFF: Angular's `AdminService`, call for call. The page takes
 * them as a prop, so a spec can stand in for the BFF.
 */
export interface AdminCalls {
  yahooConnection(): Promise<components['schemas']['ConnectionResponse']>;
  connectYahoo(): Promise<components['schemas']['AuthorizeUrlResponse']>;
  triggerSync(): Promise<components['schemas']['SyncAcceptedResponse']>;
  syncRuns(limit: number): Promise<SyncRunResponse[]>;
  /**
   * Asks Yahoo whether it will serve a game's players. A refusal comes back as a normal answer
   * with Yahoo's own wording — that is the point, so a non-ok result is not an error.
   */
  probeYahooAccess(
    gameKey: string,
    season?: string,
    leagueKey?: string,
    target?: string,
  ): Promise<YahooProbeResponse>;
  /** The service account's own leagues — where a league key for the probe comes from. */
  yahooLeagues(): Promise<components['schemas']['LeaguesResponse']>;
  /** Everyone with Premium right now, paying and given alike. */
  premiumCustomers(): Promise<AdminPremiumCustomerResponse[]>;
  grantPremium(body: AdminGrantPremiumRequest): Promise<AdminPremiumGrantResponse>;
  revokePremiumGrants(userId: string): Promise<void>;
}

/** The BFF's admin API. */
export const adminCalls: AdminCalls = {
  yahooConnection: () => unwrap(api.GET('/api/v1/admin/yahoo/connection')),
  connectYahoo: () => unwrap(api.POST('/api/v1/admin/yahoo/connect')),
  triggerSync: () => unwrap(api.POST('/api/v1/admin/player/sync')),
  syncRuns: (limit) =>
    unwrap(api.GET('/api/v1/admin/player/sync/runs', { params: { query: { limit } } })),
  probeYahooAccess: (gameKey, season, leagueKey, target) =>
    unwrap(
      api.GET('/api/v1/admin/yahoo/probe', {
        params: { query: { gameKey, season, leagueKey, target } },
      }),
    ),
  yahooLeagues: () => unwrap(api.GET('/api/v1/admin/yahoo/leagues')),
  premiumCustomers: () => unwrap(api.GET('/api/v1/admin/premium/customers')),
  grantPremium: (body) => unwrap(api.POST('/api/v1/admin/premium/grants', { body })),
  revokePremiumGrants: async (userId) => {
    await unwrap(
      api.DELETE('/api/v1/admin/premium/grants/{userId}', { params: { path: { userId } } }),
    );
  },
};
