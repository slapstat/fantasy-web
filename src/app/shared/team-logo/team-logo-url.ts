import { nhlTeamKey } from '../../models/nhl-team';

/**
 * Where a club's crest is read from, free of any framework: Angular's `TeamLogoComponent` and
 * React's `TeamLogo` hot-link the same address.
 */

/** Where the NHL publishes each club's crest, under the club's own abbreviation. */
export const NHL_LOGO_BASE = 'https://assets.nhle.com/logos/nhl/svg/';

/** The NHL's crest for a club in any source's spelling, or nothing for no club at all. */
export function teamLogoUrl(team: string | null | undefined): string | undefined {
  const key = nhlTeamKey(team);
  return key ? `${NHL_LOGO_BASE}${key}_light.svg` : undefined;
}
