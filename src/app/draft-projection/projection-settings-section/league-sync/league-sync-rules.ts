import type { YahooSync } from '../../../api/models/yahoo-sync';
import type { LeaguePlatform } from '../../../services/league-choice';
import type { Platform } from '../../../shared/platform-tabs/platform';

/**
 * What the league import decides, framework-free: Angular's `<app-league-sync>` and React's
 * `LeagueSync` both read it, so the two open on the same tab and say the same thing. The
 * component's own comment says why each rule is what it is.
 */

/** How a platform is named in a sentence. */
export type PlatformName = 'Yahoo' | 'ESPN';

/**
 * Why the league was let go of: a Disconnect button, which is all the user came for, or a
 * confirmed move to the other platform's tab, where they are about to sync another league.
 */
export type DisconnectCause = 'button' | 'platform-switch';

/** The tab open: a platform, or `none` while nothing is chosen. */
export type Provider = Platform | 'none';

/** Which platforms this build can sync from. */
export interface SyncAvailability {
  readonly yahoo: boolean;
  readonly espn: boolean;
}

export const PLATFORM_NAMES: Record<Platform, PlatformName> = { yahoo: 'Yahoo', espn: 'ESPN' };

/** The tab a league remembered from another page opens, by the platform it is on. */
export const REMEMBERED_TABS: Record<LeaguePlatform, Platform> = { YAHOO: 'yahoo', ESPN: 'espn' };

/**
 * The platform whose league the settings are held to, if any. Yahoo wins when both are set, as it
 * does in the draft's own reading of the link. The ESPN stamp, not the remembered id, says an
 * ESPN league is linked: the id outlives a disconnect so the next import can start from it.
 */
export function linkedPlatformOf(
  lastSync: YahooSync | null,
  lastEspnSyncedAt: string | null,
): Platform | null {
  if (lastSync) {
    return 'yahoo';
  }
  return lastEspnSyncedAt ? 'espn' : null;
}

/** The league the settings are held to, if any. */
export function linkedLeagueNameOf(
  linked: Platform | null,
  lastSync: YahooSync | null,
  lastEspnLeagueName: string | null,
  lastEspnLeagueId: string | null,
): string | null {
  switch (linked) {
    case 'yahoo':
      return lastSync?.leagueName ?? null;
    case 'espn':
      return lastEspnLeagueName ?? lastEspnLeagueId;
    default:
      return null;
  }
}

/** The tabs on offer, in order: a platform whose sync is off has none. */
export function offeredPlatforms(available: SyncAvailability): Platform[] {
  return [
    ...(available.yahoo ? ['yahoo' as const] : []),
    ...(available.espn ? ['espn' as const] : []),
  ];
}

/**
 * The tab the import opens on. Already synced from somewhere? That platform, so its status stays
 * shown and re-syncing is one click, unless its sync is currently off. Otherwise the tabs only mean
 * something when there are two of them: with a single platform on offer the picker is a
 * one-button choice, so it is made. With two, the platform of the league chosen anywhere
 * (`remembered`, read only then) says which one the user plays on.
 */
export function openingProvider(
  linked: Platform | null,
  openOnYahoo: boolean,
  available: SyncAvailability,
  remembered: () => LeaguePlatform | undefined,
): Provider {
  if ((openOnYahoo || linked === 'yahoo') && available.yahoo) {
    return 'yahoo';
  }
  if (linked === 'espn' && available.espn) {
    return 'espn';
  }
  if (available.yahoo && available.espn) {
    const platform = remembered();
    return platform ? REMEMBERED_TABS[platform] : 'none';
  }
  if (available.yahoo) {
    return 'yahoo';
  }
  return available.espn ? 'espn' : 'none';
}

/** The line above the tabs, naming only what is on offer. */
export function syncHint(available: SyncAvailability): string {
  if (available.yahoo && available.espn) {
    return "Choose Yahoo or ESPN to import your league's scoring and roster settings.";
  }
  const platform = available.yahoo ? 'Yahoo' : 'ESPN';
  return `On ${platform}? Import your league's scoring and roster settings.`;
}
