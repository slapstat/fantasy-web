import type { AuthorizeUrlResponse } from '../../src/app/api/models/authorize-url-response';
import type { ConnectionResponse } from '../../src/app/api/models/connection-response';
import type { CredentialStatusResponse } from '../../src/app/api/models/credential-status-response';
import type { EspnCredentialsRequest } from '../../src/app/api/models/espn-credentials-request';
import type { LeagueProjectionSettingsResponse } from '../../src/app/api/models/league-projection-settings-response';
import type { LeaguesResponse } from '../../src/app/api/models/leagues-response';
import { api } from '../app-services';
import { unwrap } from '../http/http-error';

/**
 * The calls Angular's `YahooService` and `EspnService` make for the league pickers, the imports
 * and the connect they start, over the typed client. The types are Angular's generated models, which the
 * framework-free modules these feed are written against; both clients are generated from one spec.
 */

/** Whether the account is connected to Yahoo. */
export async function yahooConnection(): Promise<ConnectionResponse> {
  return unwrap(api.GET('/api/v1/yahoo/connection'));
}

/** Where Yahoo's consent starts. */
export async function startYahooConnect(): Promise<AuthorizeUrlResponse> {
  return unwrap(api.POST('/api/v1/yahoo/connect'));
}

/** Attaches the Yahoo account a consent has just been given for to this one, by its link code. */
export async function completeYahooConnect(code: string): Promise<ConnectionResponse> {
  return unwrap(api.POST('/api/v1/yahoo/connect/complete', { body: { code } }));
}

/** The same for the service account the player sync runs as: an admin's, by the admin API. */
export async function completeServiceYahooConnect(code: string): Promise<ConnectionResponse> {
  return unwrap(api.POST('/api/v1/admin/yahoo/connect/complete', { body: { code } }));
}

/** The account's own Yahoo leagues. */
export async function yahooLeagues(): Promise<LeaguesResponse> {
  return unwrap(api.GET('/api/v1/yahoo/leagues'));
}

/** A Yahoo league's scoring, size and roster, as a projection's settings. */
export async function yahooLeagueSettings(
  leagueKey: string,
): Promise<LeagueProjectionSettingsResponse> {
  return unwrap(
    api.GET('/api/v1/yahoo/leagues/{leagueKey}/projection-settings', {
      params: { path: { leagueKey } },
    }),
  );
}

/** Whether ESPN cookies are stored for the account. */
export async function espnCredentialStatus(): Promise<CredentialStatusResponse> {
  return unwrap(api.GET('/api/v1/espn/credentials'));
}

/** Stores the account's ESPN cookies; the answer is empty (`accept.ts` asks for any type). */
export async function saveEspnCredentials(body: EspnCredentialsRequest): Promise<void> {
  await unwrap(
    api.PUT('/api/v1/espn/credentials', {
      body,
      parseAs: 'text',
    }),
  );
}

/** Forgets the account's ESPN cookies; the answer is empty. */
export async function deleteEspnCredentials(): Promise<void> {
  await unwrap(api.DELETE('/api/v1/espn/credentials', { parseAs: 'text' }));
}

/** An ESPN league's scoring, size and roster, as a projection's settings. */
export async function espnLeagueSettings(
  leagueId: string,
): Promise<LeagueProjectionSettingsResponse> {
  return unwrap(
    api.GET('/api/v1/espn/leagues/{leagueId}/projection-settings', {
      params: { path: { leagueId } },
    }),
  );
}
