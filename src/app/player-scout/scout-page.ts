import type { TeamPlayer } from '../services/player-scout';
import type { LineupValue } from './lineup-value';

// What Player Scout's page exports, framework-free so React's page reads the same code
// (docs/REACT-MIGRATION.md): moved here from player-scout.ts as it was, which re-exports it.

/** Players to a page: enough to reach well past a league's bench without a second page. */
export const SCOUT_PAGE_SIZE = 25;

/** Drops offered on the room line: the few a manager would actually consider, the cheapest first. */
export const DROP_CHIPS = 4;

/** "Hughes" for "T.J. Hughes": the name a heading has room for. */
export function surname(name: string): string {
  return name.trim().split(/\s+/).at(-1) ?? name;
}

/**
 * Whose players the list shows, as Yahoo's player list offers it: by status, or one league team.
 * `team:<name>` is that team's roster.
 */
export type ScoutPool = 'available' | 'fa' | 'waivers' | 'taken' | 'all' | `team:${string}`;

/** Which way the model has moved on the players shown, once a comparison is on. */
export type ScoutMovers = 'all' | 'risers' | 'fallers';

/** One of the user's own players as the roster fold-out lists him. */
export interface RosterEntry {
  readonly player: TeamPlayer;
  /** His rest of the season scored by the league's settings; null when the model has no line. */
  readonly score: number | null;
  readonly value: LineupValue | null;
  /** The change in his score since the day; null without a then-line. */
  readonly delta: number | null;
  /**
   * Whether his place in the lineup could be weighed: the league's slots known, and his club's
   * nights too. A healthy player on a club the schedule does not know starts nowhere by our
   * reckoning, which is not the same as being worth nothing, so he is never the cheapest. A
   * streamer is a spot, whatever his club, so he always is.
   */
  readonly weighed: boolean;
  /** Held as a streamer, as the reader marked him: a streaming spot, not a lineup cost. */
  readonly streamer: boolean;
}

/** A league team as the pool offers it. */
export interface LeagueTeamOption {
  readonly pool: ScoutPool;
  readonly name: string;
  readonly mine: boolean;
}
