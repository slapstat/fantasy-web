import { SharedPlayer } from '../api/models/shared-player';
import { SharedProjectionResponse } from '../api/models/shared-projection-response';
import { Player } from '../models/player.model';
import { SkaterPosition } from '../models/position.model';
import {
  GoalieStats,
  PlayerScore,
  PositionFilter,
  Projection,
  SkaterStats,
  SortColumn,
  SortDirection,
} from '../models/projection.model';
import { compareStatValues } from '../models/sorting';
import { StatKey } from '../models/stat-key.model';
import { matchesPlayerFilter } from '../shared/player-picker/player-filter';

/**
 * How a shared board's rows are read, narrowed, ordered and paged, free of any framework: the
 * Angular page and React's (`app/routes/shared-projection`) both call it.
 */

/**
 * A published board is the owner's whole pool — some 1600 rows — and someone arriving from a link
 * came to read the top of it, not to scroll past everyone. Each step down roughly doubles what is
 * on screen: the first four rounds of a twelve-team draft, the next four, about every rostered
 * player in a normal league, the waiver wire behind them, then the whole pool. Show less walks
 * back up the same steps.
 */
export const ROW_STEPS = [50, 100, 200, 300, Infinity] as const;

/** What the next step shows — "Show top 200", or "Show all 1612" once it reaches the end. */
export function showMoreLabel(rowStep: number, matchingCount: number): string {
  const next = ROW_STEPS[Math.min(rowStep + 1, ROW_STEPS.length - 1)];
  return next < matchingCount ? `Show top ${next}` : `Show all ${matchingCount}`;
}

/** One published row, in the shapes the editor's table components expect. */
export interface SharedRow {
  readonly shared: SharedPlayer;
  readonly player: Player;
  readonly projection: Projection;
  readonly score: PlayerScore;
}

/**
 * The snapshot carries everything the row needs — identity was denormalised into it at share
 * time precisely so this page needs nothing else. `stats` on the Player is the read model's
 * measured season, which a row never reads; the projected stats are what it renders.
 */
export function toSharedRow(shared: SharedPlayer): SharedRow {
  const stats = { utility: shared.stats.utility, scoring: shared.stats.scoring };
  const player: Player =
    shared.type === 'goalie'
      ? {
          id: shared.playerId,
          type: 'goalie',
          name: shared.name,
          teamAbbrev: shared.teamAbbrev,
          headshot: shared.headshot,
          stats: stats as GoalieStats,
        }
      : {
          id: shared.playerId,
          type: 'skater',
          name: shared.name,
          teamAbbrev: shared.teamAbbrev,
          headshot: shared.headshot,
          positions: new Set((shared.positions ?? []) as SkaterPosition[]),
          stats: stats as SkaterStats,
        };
  const projection =
    shared.type === 'goalie'
      ? ({ playerId: shared.playerId, type: 'goalie', stats: stats as GoalieStats } as Projection)
      : ({
          playerId: shared.playerId,
          type: 'skater',
          stats: stats as SkaterStats,
        } as Projection);
  return {
    shared,
    player,
    projection,
    score: { fantasyPoints: shared.value, zScore: shared.value },
  };
}

/** Every control over the board at once, which is what decides whether a row is on screen. */
export interface SharedBoardFilter {
  readonly position: PositionFilter;
  readonly search: string;
  readonly picked: ReadonlySet<number>;
  /** A club, or `ALL`. */
  readonly team: string;
  readonly rookiesOnly: boolean;
  /** The board's rookies; empty where nobody is one, or nobody can say. */
  readonly rookieIds: ReadonlySet<number>;
}

/** The rows the controls leave, in the order of the column sorted by. */
export function arrangeSharedRows(
  rows: readonly SharedRow[],
  filter: SharedBoardFilter,
  column: SortColumn,
  direction: SortDirection,
): SharedRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  return rows
    .filter((row) => matches(row, filter))
    .sort((first, second) => compare(first, second, column, sign));
}

/** The line under the board's name that says which kind of league it was scored for. */
export function leagueSummaryOf(board: SharedProjectionResponse | undefined): string {
  const settings = board?.data.settings;
  if (!settings) {
    return '';
  }
  const scoring = settings.scoringType === 'points' ? 'Points league' : 'Category league';
  return settings.leagueSize ? `${scoring} · ${settings.leagueSize} teams` : scoring;
}

function compare(first: SharedRow, second: SharedRow, column: SortColumn, sign: number): number {
  if (column === 'name') {
    return sign * first.player.name.localeCompare(second.player.name);
  }
  if (column === 'summary') {
    // The published order, which is what the ranking said when it was shared. Reversed against
    // the others because rank counts the good way down: rank 1 is the top of the table.
    return sign * (second.shared.rank - first.shared.rank);
  }
  return compareStatValues(statValue(first.shared, column), statValue(second.shared, column), sign);
}

/** Null rather than a sentinel low value, so a stat the player cannot have sorts last either way. */
function statValue(shared: SharedPlayer, key: StatKey): number | null {
  const stats: Record<string, number | undefined> = {
    ...shared.stats.utility,
    ...shared.stats.scoring,
  };
  return stats[key] ?? null;
}

function matches(row: SharedRow, filter: SharedBoardFilter): boolean {
  return (
    matchesPosition(row, filter.position) &&
    matchesPlayerFilter(row.shared.playerId, row.shared.name, filter.search, filter.picked) &&
    (filter.team === 'ALL' || row.shared.teamAbbrev === filter.team) &&
    matchesRookie(row, filter)
  );
}

function matchesPosition(row: SharedRow, position: PositionFilter): boolean {
  if (position === 'ALL') {
    return true;
  }
  if (position === 'G') {
    return row.shared.type === 'goalie';
  }
  if (position === 'SKATER') {
    return row.shared.type === 'skater';
  }
  return (row.shared.positions ?? []).includes(position);
}

/** A board nobody can name the rookies on is left whole rather than narrowed to nothing. */
function matchesRookie(row: SharedRow, { rookiesOnly, rookieIds }: SharedBoardFilter): boolean {
  if (!rookiesOnly || rookieIds.size === 0) {
    return true;
  }
  return rookieIds.has(row.shared.playerId);
}
