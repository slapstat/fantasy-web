import type { AdminPremiumCustomerResponse } from '../../../src/app/api/models/admin-premium-customer-response';
import type { AuthResponse } from '../../../src/app/api/models/auth-response';
import type { EntitlementsResponse } from '../../../src/app/api/models/entitlements-response';
import type { FeaturesResponse } from '../../../src/app/api/models/features-response';
import type { PlayerSyncStatusResponse } from '../../../src/app/api/models/player-sync-status-response';
import type { SyncRunResponse } from '../../../src/app/api/models/sync-run-response';
import type { VersionsResponse } from '../../../src/app/api/models/versions-response';
import { hoursAgo } from '../clock.ts';
import { fakeJwt, type Persona } from '../personas.ts';

/** Every runtime switch the BFF answers, on: the parity pages draw every feature there is. */
export function features(): FeaturesResponse {
  return {
    aiProjection: true,
    draftAnalysis: true,
    playerScout: true,
    playerScoutPositionAdjusted: true,
    playerScoutTrades: true,
    restOfSeasonPreset: true,
    roleChanges: true,
    startBench: true,
    whosHotAvailableFilter: true,
  };
}

export function versions(): VersionsResponse {
  return {
    playerSource: 'yahoo',
    services: [
      { name: 'bff', up: true, version: '0.0.0-mock' },
      { name: 'db-service', up: true, version: '0.0.0-mock' },
      { name: 'yahoo-service', up: true, version: '0.0.0-mock' },
      { name: 'espn-service', up: true, version: '0.0.0-mock' },
      { name: 'projection-service', up: true, version: '0.0.0-mock' },
    ],
  };
}

export function authResponse(who: Persona): AuthResponse {
  return {
    token: fakeJwt(who),
    admin: who.admin,
    emailVerified: true,
    expiresInSeconds: 900,
    refreshExpiresInSeconds: 2_592_000,
  };
}

/** The public name the Premium persona has picked; the others have not picked one. */
export const PREMIUM_USERNAME = 'rinkside';

export function initialUsername(who: Persona): string | null {
  return who.kind === 'premium' ? PREMIUM_USERNAME : null;
}

/** `granted`: made Premium during the run (`POST /__mock/premium`), as a paid checkout is. */
export function entitlements(who: Persona, granted = false): EntitlementsResponse {
  return who.premium || granted
    ? {
        premium: true,
        source: 'subscription',
        status: 'active',
        cancelAtPeriodEnd: false,
        currentPeriodEnd: '2027-01-10T09:00:00Z',
      }
    : { premium: false, source: 'none', status: 'none', cancelAtPeriodEnd: false };
}

export function premiumCustomers(): AdminPremiumCustomerResponse[] {
  return [
    {
      userId: 'e2e-premium-parity',
      email: 'e2e-premium-parity@example.test',
      username: PREMIUM_USERNAME,
      source: 'subscription',
      provider: 'stripe',
      subscriptionStatus: 'active',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: '2027-01-10T09:00:00Z',
      createdAt: hoursAgo(24 * 60),
    },
    {
      userId: 'e2e-user-granted',
      email: 'granted@example.test',
      source: 'grant',
      grantExpiresAt: '2027-03-01T00:00:00Z',
      grantReason: 'Beta tester',
      grantedBy: 'e2e-admin-parity@example.test',
      premiumUntil: '2027-03-01T00:00:00Z',
      cancelAtPeriodEnd: false,
      createdAt: hoursAgo(24 * 9),
    },
  ];
}

export function syncRuns(): SyncRunResponse[] {
  return [
    {
      id: 42,
      status: 'SUCCEEDED',
      startedAt: hoursAgo(20),
      finishedAt: hoursAgo(19.9),
      skaters: 1000,
      goalies: 100,
      addedCount: 2,
      added: ['Bram Corvarsky', 'Nils Delwenov'],
      removedCount: 1,
      removed: ['Ulf Pelmarson'],
    },
    {
      id: 41,
      status: 'FAILED',
      startedAt: hoursAgo(44),
      finishedAt: hoursAgo(43.9),
      error: 'Yahoo refused the request (403)',
      addedCount: 0,
      added: [],
      removedCount: 0,
      removed: [],
    },
  ];
}

export function espnSyncStatus(): PlayerSyncStatusResponse {
  return { players: 1100, running: false, syncedAt: hoursAgo(26) };
}
