import { environment } from '../../environments/environment';
import { GoalieResponse } from '../api/models/goalie-response';
import { SkaterResponse } from '../api/models/skater-response';
import { Goalie, Skater } from '../models/player.model';

// How the BFF's player rows become the app's players. Framework-free, so React's pages read the
// pool the same way Angular's `PlayerService` does.

/**
 * A headshot arrives either as a path relative to the API base — which stays correct whichever
 * environment served it — or as an absolute URL when the picture lives on the platform's own
 * image CDN and the browser should fetch it there rather than through the BFF. Everything
 * downstream — the table, the draft board, a shared projection's snapshot — just reads
 * `headshot`.
 */
function headshotUrl(pathOrUrl: string | undefined): string | undefined {
  if (!pathOrUrl) {
    return undefined;
  }
  return /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : `${environment.apiUrl}${pathOrUrl}`;
}

export function skaterResponseToSkater(skater: SkaterResponse): Skater {
  return {
    type: 'skater',
    id: skater.id,
    name: skater.name,
    teamAbbrev: skater.teamAbbrev,
    headshot: headshotUrl(skater.headshot),
    positions: new Set(skater.positions),
    stats: skater.stats,
  };
}

export function goalieResponseToGoalie(goalie: GoalieResponse): Goalie {
  return {
    type: 'goalie',
    id: goalie.id,
    name: goalie.name,
    teamAbbrev: goalie.teamAbbrev,
    headshot: headshotUrl(goalie.headshot),
    stats: goalie.stats,
  };
}
