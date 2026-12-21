import { PlayerSplitResponse } from '../api/models/player-split-response';
import {
  GOALIE_SCORING_STAT_KEYS,
  GOALIE_UTILITY_STAT_KEYS,
  SKATER_SCORING_STAT_KEYS,
  SKATER_UTILITY_STAT_KEYS,
} from '../models/stat-key.model';
import { Projection } from '../models/projection.model';
import { Player } from '../models/player.model';

/**
 * What Who's Hot measures and how a split becomes a board row, free of any framework: Angular's
 * `WhosHotService` and React's page shape the BFF's answers through these.
 */

/**
 * A stretch of a season's schedule, in team game numbers: both bounds, inclusive, or `lastGames`,
 * each team's own last N, which the server counts back from that team's latest game. Mid-season
 * teams stand on different game numbers, so no pair of bounds could say "the last 5".
 */
export type GameSpan =
  | { season: number; fromGame: number; toGame: number; lastGames?: undefined }
  | { season: number; lastGames: number; fromGame?: undefined; toGame?: undefined };

/**
 * One player's measured production over a span, shaped as a {@link Projection} so the same
 * fantasy-points and z-score engine that ranks a projection can rank these too.
 */
export interface HotPlayer {
  projection: Projection;
  name: string;
  teamAbbrev?: string;
  /** Games this player actually dressed for within the span, which is rarely the whole span. */
  games: number;
  firstTeamGame?: number;
  lastTeamGame?: number;
}

/** A league the board can be narrowed to the available players of: the platform and its id. */
export interface RosterLeague {
  platform: 'YAHOO' | 'ESPN';
  /** The Yahoo league key or the ESPN league id. */
  leagueId: string;
}

/**
 * The whole league, near enough — the page ranks everyone and filters client-side, and asking
 * for fewer would silently cut off the tail of a position filter.
 */
export const MAX_PLAYERS = 1000;

/**
 * The board with every pool player it has no game for added beneath the measured ones: on it at
 * zero games, rather than off it. The server measures game logs, so a player with none in the
 * range — their team has not played yet — is not in its answer at all, and a board built from
 * that answer alone reads as though it hid them.
 *
 * Only for a range that reaches back before the first game (see `BEFORE_FIRST_GAME`): one that
 * starts later asks who dressed in it, and a player who did not has no place on it. The pool's
 * own order — highest scoring first — is kept, so the unplayed rows tie at zero in an order that
 * still means something.
 */
export function withPlayersYetToPlay(measured: HotPlayer[], pool: Player[]): HotPlayer[] {
  const onBoard = new Set(measured.map((hot) => hot.projection.playerId));
  const yetToPlay = pool.filter((player) => !onBoard.has(player.id)).map(unmeasured);
  return [...measured, ...yetToPlay];
}

function unmeasured(player: Player): HotPlayer {
  const split: PlayerSplitResponse = {
    playerId: player.id,
    name: player.name,
    teamAbbrev: player.teamAbbrev,
    type: player.type,
    games: 0,
    stats: {},
  };
  return player.type === 'skater' ? toSkater(split) : toGoalie(split);
}

/**
 * A stat the split doesn't mention is zero here rather than absent, because the ranking engine
 * works on complete stat lines. The distinction that does survive is `games`: a player who
 * dressed for none of the span shows zero games, and the per-game view leaves them out.
 */
function statsFrom<K extends string>(
  keys: readonly K[],
  stats: Record<string, number>,
): Record<K, number> {
  return keys.reduce((line, key) => ({ ...line, [key]: stats[key] ?? 0 }), {} as Record<K, number>);
}

export function toSkater(split: PlayerSplitResponse): HotPlayer {
  return {
    ...identity(split),
    projection: {
      type: 'skater',
      playerId: split.playerId,
      stats: {
        scoring: statsFrom(SKATER_SCORING_STAT_KEYS, split.stats),
        utility: { ...statsFrom(SKATER_UTILITY_STAT_KEYS, split.stats), gp: split.games },
      },
    },
  };
}

export function toGoalie(split: PlayerSplitResponse): HotPlayer {
  return {
    ...identity(split),
    projection: {
      type: 'goalie',
      playerId: split.playerId,
      stats: {
        scoring: statsFrom(GOALIE_SCORING_STAT_KEYS, split.stats),
        utility: { ...statsFrom(GOALIE_UTILITY_STAT_KEYS, split.stats), gp: split.games },
      },
    },
  };
}

function identity(split: PlayerSplitResponse): Omit<HotPlayer, 'projection'> {
  return {
    name: split.name,
    teamAbbrev: split.teamAbbrev,
    games: split.games,
    firstTeamGame: split.firstTeamGame,
    lastTeamGame: split.lastTeamGame,
  };
}
