import { memo, useMemo, useRef } from 'react';
import type { ScoringType } from '../../../../src/app/models/projection.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  type ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
} from '../../../../src/app/models/stat-key.model';
import {
  formatGames,
  formatToi,
  type LineColumn,
  lineColumns,
  type LineStat,
  lineStats,
  NO_RATE,
} from '../../../../src/app/streamer-planner/planner-free-agents';
import {
  LOWEST_FIRST,
  type NightStatus,
  type RosterNight,
  type RosterRow,
  type RosterSort,
  type RosterSortKey,
} from '../../../../src/app/streamer-planner/planner-roster';
import {
  dayName,
  formatDay,
  type PlannerDay,
  weekdayName,
} from '../../../../src/app/streamer-planner/planner-schedule-core';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { PositionChips } from '../../../shared/position-chips/position-chips';
import { TeamLogo } from '../../../shared/team-logo/team-logo';
import { Tooltip, type TooltipHandle } from '../../../shared/tooltip/tooltip';
import { NOT_HIS } from '../free-agents-table/free-agents-table';
import styles from './roster-table.module.css';

const cx = moduleClasses(styles);

const SKATER_KEYS: ReadonlySet<string> = new Set(SKATER_SCORING_STAT_KEYS);
const GOALIE_KEYS: ReadonlySet<string> = new Set(GOALIE_SCORING_STAT_KEYS);

/** One of the user's players with his line in the league's categories, ready to draw. */
export interface RosterEntry {
  readonly row: RosterRow;
  /** His line under the table's columns, a cell a column, null where the model gave him no number. */
  readonly cells: readonly (LineStat | null)[];
  /** Per column, whether the category is the other kind's. */
  readonly notHis: readonly boolean[];
}

export interface RosterTableProps {
  readonly rows: readonly RosterRow[];
  /** The nights, in order, the dark ones too: a column of marks each. */
  readonly nights: readonly PlannerDay[];
  readonly scoringType: ScoringType;
  /** The categories the league scores, in the league's order. */
  readonly categories: readonly ScoringStatKey[];
  /** The order the list is in, which the headings show. */
  readonly sort?: RosterSort;
  /** A heading pressed: the page sorts by that column, or turns it round. */
  readonly onSortBy?: (key: RosterSortKey) => void;
}

/**
 * The user's own players over the nights counted, the one who gives the least first, drawn as
 * the free agents are: the same score, the same categories, so a player here reads against a
 * pickup there. What sets the table apart is the two counts beside the score: the games he is
 * expected to play on the nights, and the ones he would start in the user's lineup with the
 * best lineup set each night. A player with games but no starts sits behind better players at
 * his positions, and gives nothing however good his week looks on the schedule. Each night is
 * marked, so the reader sees which ones he sits. Angular's `RosterTableComponent`.
 */
export const RosterTable = memo(function RosterTable({
  rows,
  nights,
  scoringType,
  categories,
  sort = LOWEST_FIRST,
  onSortBy,
}: RosterTableProps) {
  /** Ice time a game is a skater's number: no column of blanks over goalies alone. */
  const hasSkaters = useMemo(() => rows.some((row) => row.line.type === 'skater'), [rows]);

  const columns = useMemo<readonly LineColumn[]>(
    () =>
      lineColumns(
        rows.map((row) => lineStats(row, categories)),
        categories,
      ),
    [rows, categories],
  );

  /** As on the free agents: a rule before the first category, and before the goalies'. */
  const groupStarts = useMemo<readonly boolean[]>(() => {
    const goalieOnly = columns.map((column) => !SKATER_KEYS.has(column.key));
    return goalieOnly.map((goalie, index) => index === 0 || (goalie && !goalieOnly[index - 1]));
  }, [columns]);

  const entries = useMemo<readonly RosterEntry[]>(
    () =>
      rows.map((row) => {
        const byKey = new Map(lineStats(row, categories).map((stat) => [stat.key, stat]));
        const own = row.line.type === 'skater' ? SKATER_KEYS : GOALIE_KEYS;
        return {
          row,
          cells: columns.map((column) => byKey.get(column.key) ?? null),
          notHis: columns.map((column) => !own.has(column.key)),
        };
      }),
    [rows, columns, categories],
  );

  const scoreHeading = scoringType === 'points' ? 'Points' : 'Z-Score';
  const scoreTip =
    scoringType === 'points'
      ? 'Points over his starts, and per start under it'
      : 'Z-Score over his starts, and per start under it';
  const decimals = scoringType === 'points' ? 1 : 2;

  const ariaSort = (key: RosterSortKey): 'ascending' | 'descending' | undefined => {
    if (sort.key !== key) {
      return undefined;
    }
    return sort.descending ? 'descending' : 'ascending';
  };

  return (
    <app-roster-table>
      <div className={cx('table-scroll')}>
        <table className={cx('roster-table')}>
          <thead>
            <tr>
              <th scope="col" className={cx('player-col')} aria-sort={ariaSort('name')}>
                <button type="button" className={cx('sort')} onClick={() => onSortBy?.('name')}>
                  Player
                  {sortArrow(sort, 'name')}
                </button>
              </th>
              <th scope="col" className={cx('num')} aria-sort={ariaSort('score')}>
                <Tooltip text={scoreTip}>
                  <button type="button" className={cx('sort')} onClick={() => onSortBy?.('score')}>
                    {sortArrow(sort, 'score')}
                    {scoreHeading}
                  </button>
                </Tooltip>
              </th>
              {/* The two counts the table is for, side by side: the games he would start in the
                  user's lineup, and the games his club gives him on the nights. */}
              <th scope="col" className={cx('num starts-col')} aria-sort={ariaSort('games')}>
                <Tooltip text="Games he starts in your best lineup">
                  <button type="button" className={cx('sort')} onClick={() => onSortBy?.('games')}>
                    {sortArrow(sort, 'games')}
                    Starts
                  </button>
                </Tooltip>
              </th>
              <th scope="col" className={cx('num')} aria-sort={ariaSort('clubGames')}>
                <Tooltip text="Projected games, started or not">
                  <button
                    type="button"
                    className={cx('sort')}
                    onClick={() => onSortBy?.('clubGames')}
                  >
                    {sortArrow(sort, 'clubGames')}
                    GP
                  </button>
                </Tooltip>
              </th>
              {/* A mark a night: which games he starts and which he sits, so a 0 of 3 says where. */}
              {nights.map((day, index) => (
                <th
                  key={day.date}
                  scope="col"
                  className={cx('night-col', index === 0 && 'night-col--first')}
                >
                  <Tooltip text={nightHeading(day)}>
                    <span className={cx('night-head')}>
                      <span className={cx('night-day')}>{dayName(day)}</span>
                      <span className={cx('night-date')}>{dayOfMonth(day)}</span>
                    </span>
                  </Tooltip>
                </th>
              ))}
              {hasSkaters ? (
                <th scope="col" className={cx('num toi-col')} aria-sort={ariaSort('toi')}>
                  <Tooltip text="Ice time per game">
                    <button type="button" className={cx('sort')} onClick={() => onSortBy?.('toi')}>
                      {sortArrow(sort, 'toi')}
                      TOI
                    </button>
                  </Tooltip>
                </th>
              ) : null}
              {columns.map((column, index) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cx('num stat-col', groupStarts[index] && 'stat-col--start')}
                  aria-sort={ariaSort(column.key)}
                >
                  <Tooltip text={column.name}>
                    <button
                      type="button"
                      className={cx('sort')}
                      onClick={() => onSortBy?.(column.key)}
                    >
                      {sortArrow(sort, column.key)}
                      {column.label}
                    </button>
                  </Tooltip>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const row = entry.row;
              const out = row.player.out;
              const rate = perGame(row, decimals);
              // A player on injured reserve, or out, fills no slot this stretch: his row steps
              // back and every figure is a dash, as the Power Rankings fade a player outside the
              // count, rather than a score that reads as the week's worst.
              return (
                <tr
                  key={row.player.playerId}
                  className={cx(
                    'player-row',
                    benchedAll(row) && 'player-row--benched',
                    out && 'player-row--out',
                  )}
                >
                  <th scope="row" className={cx('player-col')}>
                    <span className={cx('player-cell')}>
                      <TeamLogo
                        className={cx('player-logo')}
                        team={row.player.teamAbbrev}
                        alt={row.player.teamAbbrev ?? ''}
                      />
                      <span className={cx('player-identity')}>
                        <span className={cx('player-name-line')}>
                          <span className={cx('player-name')}>{row.player.name}</span>
                          {/* Out is his status, not a position: by the name, in the danger red the
                              FA scout tags an injured player in. */}
                          {out ? (
                            <span className={cx('player-out')}>
                              {row.player.injuryStatus ?? 'Out'}
                            </span>
                          ) : null}
                        </span>
                        <PositionChips positions={row.player.positions} />
                      </span>
                    </span>
                  </th>
                  {/* The rate a start in small type under the score, so a three-start week is
                      compared to a four without a column of its own. */}
                  <td className={cx('num score')}>
                    {out ? NOT_HIS : row.score.toFixed(decimals)}
                    {rate ? <span className={cx('per-game')}>{rate}</span> : null}
                  </td>
                  <td className={cx('num starts-col')}>
                    {/* Fewer starts than games is the finding: set off in the warning's ink, and
                        none at all in red, since he gives nothing this week whatever his line
                        says. A player who is out has no starts to lose: a dash, like the rest of
                        his row. */}
                    {out ? (
                      NOT_HIS
                    ) : (
                      <span
                        className={cx(
                          'starts',
                          benchedSome(row) && 'starts--some',
                          benchedAll(row) && 'starts--none',
                        )}
                      >
                        {formatGames(row.games)}
                      </span>
                    )}
                  </td>
                  <td className={cx('num games-col')}>
                    {out ? NOT_HIS : formatGames(row.clubGames)}
                  </td>
                  {row.nights.map((night, index) => (
                    <td
                      key={night.date}
                      className={cx('night-col', index === 0 && 'night-col--first')}
                    >
                      <NightMark night={night} />
                    </td>
                  ))}
                  {hasSkaters ? (
                    <td
                      className={cx(
                        'num toi-col',
                        row.player.projection.type !== 'skater' && 'not-his',
                      )}
                    >
                      {toi(row)}
                    </td>
                  ) : null}
                  {entry.cells.map((cell, index) => (
                    <td
                      // Angular tracks the cells by $index: a cell is its column's.
                      key={index}
                      className={cx(
                        'num stat-col',
                        groupStarts[index] && 'stat-col--start',
                        cell && isNil(cell) && 'nil',
                        entry.notHis[index] && 'not-his',
                      )}
                    >
                      {out || entry.notHis[index] ? <span>{NOT_HIS}</span> : cell?.value}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </app-roster-table>
  );
});

/**
 * A night's mark: a tick for a start, "BN" for a game on the bench, a faint dot for no game, its
 * tip saying which. Angular's `#markTip="appTooltip"` with `(click)="markTip.toggle()"`: there the
 * tooltip's own click listener, registered first, hides the bubble before the template's toggle
 * runs, so a press always ends with the tip shown (a tap on a phone opens it, and a second keeps
 * it). React's tooltip runs the trigger's handler first and its own dismissal after, so the same
 * end is asked for directly: no dismissal on the press, and `show`.
 */
function NightMark({ night }: { readonly night: RosterNight }) {
  const markTip = useRef<TooltipHandle>(null);
  const tip = nightTip(night);
  return (
    <Tooltip text={tip} dismissOnClick={false} handle={markTip}>
      <span
        className={cx(
          'night',
          night.status === 'start' && 'night--start',
          night.status === 'bench' && 'night--bench',
          night.status === 'none' && 'night--none',
        )}
        role="img"
        tabIndex={0}
        aria-label={tip}
        onClick={() => markTip.current?.show()}
      >
        {nightGlyph(night.status)}
      </span>
    </Tooltip>
  );
}

/** What a night's mark shows: Angular's `@switch (night.status)`. */
function nightGlyph(status: NightStatus) {
  switch (status) {
    case 'start':
      return <Icon name="check" size={14} />;
    case 'bench':
      return <span aria-hidden="true">BN</span>;
    default:
      return null;
  }
}

/** The arrow a sorted heading wears, pointing the way the list runs; nothing on any other. */
function sortArrow(sort: RosterSort, key: RosterSortKey) {
  if (sort.key !== key) {
    return null;
  }
  return <Icon name={sort.descending ? 'arrow-down' : 'arrow-up'} size={14} />;
}

/** "0.93/G", the score a start; empty for a player who starts none, or is out. */
function perGame(row: RosterRow, decimals: number): string {
  if (row.player.out || row.games <= 0) {
    return '';
  }
  return `${(row.score / row.games).toFixed(decimals)}/G`;
}

/**
 * Games on the nights but no start among them: the whole week on the bench. Not a player who is
 * out: he sits nowhere, he is missing.
 */
function benchedAll(row: RosterRow): boolean {
  return !row.player.out && row.games === 0 && row.clubGames > 0;
}

/** Some of his games started, the rest on the bench. */
function benchedSome(row: RosterRow): boolean {
  return row.games > 0 && row.games < row.clubGames;
}

/** "Tue Oct 13": the night in full, for the heading's tip. */
function nightHeading(day: PlannerDay): string {
  return `${weekdayName(day.date)} ${formatDay(day.date)}`;
}

/** The day of the month alone: the heading is a column of marks wide. */
function dayOfMonth(day: PlannerDay): string {
  return formatDay(day.date).split(' ')[1];
}

/** What a night's mark says: "Tue Oct 13: starts", ": on the bench", ": no game". */
function nightTip(night: RosterNight): string {
  const day = `${weekdayName(night.date)} ${formatDay(night.date)}`;
  switch (night.status) {
    case 'start':
      return `${day}: starts`;
    case 'bench':
      return `${day}: on the bench`;
    default:
      return `${day}: no game`;
  }
}

/** Ice time a game, for a skater; a goalie's is the whole game or none of it. */
function toi(row: RosterRow): string {
  const projection = row.player.projection;
  if (row.player.out || projection.type !== 'skater') {
    return NOT_HIS;
  }
  return formatToi(projection.stats.utility.toiPerGame);
}

/** No rate to show (a benched player's), so a dash rather than a figure. A 0.0 is a figure. */
function isNil(stat: LineStat): boolean {
  return stat.value === NO_RATE;
}
