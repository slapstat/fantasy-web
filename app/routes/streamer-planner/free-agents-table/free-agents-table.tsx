import { memo, type Ref, useMemo } from 'react';
import type { ScoringType } from '../../../../src/app/models/projection.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  type ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
} from '../../../../src/app/models/stat-key.model';
import {
  formatGames,
  formatToi,
  type FreeAgentSort,
  type FreeAgentSortKey,
  type LineColumn,
  lineColumns,
  type LineStat,
  lineStats,
  liftStats,
  NO_RATE,
  RANKED_ORDER,
  type RankedFreeAgent,
} from '../../../../src/app/streamer-planner/planner-free-agents';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { PositionChips } from '../../../shared/position-chips/position-chips';
import { TeamLogo } from '../../../shared/team-logo/team-logo';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from '../../../shared/free-agents-table/free-agents-table.module.css';

const cx = moduleClasses(styles);

const SKATER_KEYS: ReadonlySet<string> = new Set(SKATER_SCORING_STAT_KEYS);

/** The medals for the first places, best first. */
const MEDALS = ['gold', 'silver', 'bronze'] as const;
export type Medal = (typeof MEDALS)[number];
const GOALIE_KEYS: ReadonlySet<string> = new Set(GOALIE_SCORING_STAT_KEYS);

/**
 * What a cell under the other kind's category holds: a goalie's goals do not exist, so the cell
 * says so as the editor and the other tables do, rather than sit blank like a number the model
 * left out.
 */
export const NOT_HIS = '—';

/** A player with his line in the league's categories, ready to draw. */
export interface FreeAgentRow {
  readonly row: RankedFreeAgent;
  /** His line under the table's columns, a cell a column, null where the model gave him no number. */
  readonly cells: readonly (LineStat | null)[];
  /** Per column, whether the category is the other kind's: a skater's under a goalie's, and back. */
  readonly notHis: readonly boolean[];
  /**
   * Per column, what the games a drop would add put on the number, "+0.4"; null where they add
   * nothing to it, or nothing at all.
   */
  readonly lifts: readonly (string | null)[];
}

/** No categories picked to rank by: one set for every render, so the memo below holds. */
const NO_FOCUS: ReadonlySet<ScoringStatKey> = new Set();

export interface FreeAgentsTableProps {
  readonly rows: readonly RankedFreeAgent[];
  /**
   * The players the columns are drawn for: those at the positions picked, not the page or the
   * search that came of them. Sorted by assists, paged on or searched for a name, the goalies'
   * columns stay while no goalie is on the page. The rows alone if not given.
   */
  readonly listed?: readonly RankedFreeAgent[];
  readonly scoringType: ScoringType;
  /** The categories the league scores, in the league's order. */
  readonly categories: readonly ScoringStatKey[];
  /** The categories the list is ranked by, if narrowed to some: those columns are the ones read. */
  readonly focus?: ReadonlySet<ScoringStatKey>;
  /**
   * How many places are set off as the best picks; none unless the page says. A place is the rank
   * the row shows, among every available player, so a list narrowed to some positions sets off only
   * the ones the whole list would: its own head may be fourth and sixth, and wear nothing.
   */
  readonly top?: number;
  /** The order the list is in, which the headings show. */
  readonly sort?: FreeAgentSort;
  /** A heading pressed: the page sorts by that column, or turns it round. */
  readonly onSortBy?: (key: FreeAgentSortKey) => void;
  /**
   * Whether the games only a drop opens are in the games and the score already: his figures are
   * then drawn in the game days' yellow, since each holds games he plays only with a drop, and
   * nothing is left to add beside them.
   */
  readonly dropsCounted?: boolean;
  /** The `<app-free-agents-table>` element, which the page scrolls back to (Angular's `#listTop`). */
  readonly ref?: Ref<HTMLElement>;
}

/**
 * The best available players, skaters and goalies together, best first, with the model's line for
 * the nights counted in every category the league scores, and scored by the league's own settings.
 * The skaters' categories come first and the goalies' after, set off by a rule: a column means one
 * category on every row, a faint dash on a player of the kind that does not score in it. The best few
 * of everyone available can be set off as the best picks, in the table's own columns rather than as
 * cards over it.
 * Which positions, how many rows and how many of them are set off is the page's to say, and so is
 * the order: a heading asks for it, and the page sorts the whole list before cutting it into pages.
 * Angular's `FreeAgentsTableComponent`, its computeds kept as memos so a re-sort or a new page
 * rebuilds only what they did.
 */
export const FreeAgentsTable = memo(function FreeAgentsTable({
  rows,
  listed,
  scoringType,
  categories,
  focus = NO_FOCUS,
  top = 0,
  sort = RANKED_ORDER,
  onSortBy,
  dropsCounted = false,
  ref,
}: FreeAgentsTableProps) {
  const lines = useMemo(
    () =>
      rows.map((row) => ({
        row,
        stats: lineStats(row, categories),
        lifts: liftStats(row, categories),
      })),
    [rows, categories],
  );

  const list = listed ?? rows;

  /**
   * Whether any row wears a mark beside a figure, games or a lift, or would once the games were
   * marked rather than counted: the number columns then keep room for the marks to hang in, all of
   * them at once, rather than widen one row's column. Counted, the room stays, so the tick box
   * that counts them never narrows the table under the reader's pointer.
   */
  const marked = useMemo(
    () => rows.some((row) => Math.round(row.dropGames ?? 0) > 0 || row.lifted !== undefined),
    [rows],
  );

  /** Percent rostered comes only with the admins' demo list; a league's list has no such column. */
  const hasRostered = useMemo(
    () => list.some((row) => row.player.percentRostered !== undefined),
    [list],
  );

  /** Ice time a game is a skater's number: no column of blanks over a list of goalies alone. */
  const hasSkaters = useMemo(() => list.some((row) => row.line.type === 'skater'), [list]);

  /** A column a category, named once in the heading instead of beside every number. */
  const columns = useMemo<readonly LineColumn[]>(
    () =>
      lineColumns(
        list.map((row) => lineStats(row, categories)),
        categories,
      ),
    [list, categories],
  );

  /**
   * The columns a rule is drawn before: the first category, setting the line off from the columns
   * about the player, and the first goalie category after a skater one, setting the two kinds apart.
   */
  const groupStarts = useMemo<readonly boolean[]>(() => {
    const goalieOnly = columns.map((column) => !SKATER_KEYS.has(column.key));
    return goalieOnly.map((goalie, index) => index === 0 || (goalie && !goalieOnly[index - 1]));
  }, [columns]);

  const entries = useMemo<readonly FreeAgentRow[]>(
    () =>
      lines.map(({ row, stats, lifts }) => {
        const byKey = new Map(stats.map((stat) => [stat.key, stat]));
        const liftByKey = new Map(lifts.map((stat) => [stat.key, stat.value]));
        const own = row.line.type === 'skater' ? SKATER_KEYS : GOALIE_KEYS;
        return {
          row,
          cells: columns.map((column) => byKey.get(column.key) ?? null),
          notHis: columns.map((column) => !own.has(column.key)),
          lifts: columns.map((column) => liftByKey.get(column.key) ?? null),
        };
      }),
    [lines, columns],
  );

  const scoreHeading = scoringType === 'points' ? 'Points' : 'Z-Score';
  const scoreTip =
    scoringType === 'points'
      ? 'Projected points, and per game under it'
      : 'Z-Score across your categories, and per game under it';
  const decimals = scoringType === 'points' ? 1 : 2;

  const ariaSort = (key: FreeAgentSortKey): 'ascending' | 'descending' | undefined => {
    if (sort.key !== key) {
      return undefined;
    }
    return sort.descending ? 'descending' : 'ascending';
  };

  /** Picked, while the list is ranked by some categories; null while it is ranked by all. */
  const focused = (key: ScoringStatKey): boolean | null =>
    focus.size === 0 ? null : focus.has(key);

  /** A category column's classes, the same on its heading and on each of its cells. */
  const columnClasses = (index: number) => {
    const picked = focused(columns[index].key);
    return [
      groupStarts[index] && 'stat-col--start',
      picked === true && 'stat-col--focus',
      picked === false && 'stat-col--muted',
    ];
  };

  return (
    <app-free-agents-table ref={ref}>
      <div className={cx('table-scroll')}>
        <table className={cx('free-agents-table', marked && 'free-agents-table--marked')}>
          <thead>
            <tr>
              <th scope="col" className={cx('num rank-col')}>
                #
              </th>
              <th scope="col" className={cx('player-col')} aria-sort={ariaSort('name')}>
                <button type="button" className={cx('sort')} onClick={() => onSortBy?.('name')}>
                  Player
                  {sortArrow(sort, 'name')}
                </button>
              </th>
              {/* Straight after the name, as on the team table beside it, and so that a phone shows
                  who and how good before anything has to be scrolled. */}
              <th scope="col" className={cx('num')} aria-sort={ariaSort('score')}>
                <Tooltip text={scoreTip}>
                  <button type="button" className={cx('sort')} onClick={() => onSortBy?.('score')}>
                    {sortArrow(sort, 'score')}
                    {scoreHeading}
                  </button>
                </Tooltip>
              </th>
              <th scope="col" className={cx('num')} aria-sort={ariaSort('games')}>
                <Tooltip text="Projected games">
                  <button type="button" className={cx('sort')} onClick={() => onSortBy?.('games')}>
                    {sortArrow(sort, 'games')}
                    GP
                  </button>
                </Tooltip>
              </th>
              {/* Only the admins' demo list carries it, and it is what that list is cut by: a column
                  of its own, beside the games, where it can be read down and sorted on. */}
              {hasRostered ? (
                <th scope="col" className={cx('num rostered-col')} aria-sort={ariaSort('rostered')}>
                  <Tooltip text="Share of Yahoo leagues the player is rostered in">
                    <button
                      type="button"
                      className={cx('sort')}
                      onClick={() => onSortBy?.('rostered')}
                    >
                      {sortArrow(sort, 'rostered')}% Rost.
                    </button>
                  </Tooltip>
                </th>
              ) : null}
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
              {/* What the score is made of: a column a category the league scores, named here once. */}
              {columns.map((column, index) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cx('num stat-col', ...columnClasses(index))}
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
              const medal = medalOf(row, top);
              const drop = inDrop(row, dropsCounted);
              const lift = scoreLift(row, decimals);
              const rate = perGame(row, decimals);
              const more = dropGames(row);
              return (
                <tr
                  key={row.player.playerId}
                  className={cx('player-row', medal && 'player-row--top')}
                >
                  <td className={cx('num rank-col')}>
                    <span className={cx('rank', medal && `rank--${medal}`)}>{row.rank}</span>
                    {medal ? <span className={cx('sr-only')}>, top streaming option</span> : null}
                  </td>
                  <th scope="row" className={cx('player-col')}>
                    <span className={cx('player-cell')}>
                      {/* The crest is the club's only mention in the row, so it carries the name. */}
                      <TeamLogo
                        className={cx('player-logo')}
                        team={row.player.teamAbbrev}
                        alt={row.player.teamAbbrev ?? ''}
                      />
                      <span className={cx('player-identity')}>
                        <span className={cx('player-name')}>{row.player.name}</span>
                        <span className={cx('player-meta')}>
                          <span className={cx('player-role')}>
                            <PositionChips positions={row.player.positions} />
                            {/* Waivers is his status, not a position, so it follows the chips rather
                                than standing among them. Only a claim is marked: an add is what the
                                list is a list of. After the chips, not by the name, since on a phone
                                the name line has no room for it and it took a line of its own. The
                                yellow pill Player Scout gives a claim, worded, so it needs no tooltip
                                on a phone. */}
                            {row.player.availability === 'WAIVERS' ? (
                              <span className={cx('player-status')}>
                                <Icon name="hourglass" size={14} />
                                <span>Waivers</span>
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </span>
                    </span>
                  </th>
                  <td className={cx('num score')}>
                    {/* Counted, the games only a drop opens are in the figure: it goes yellow, as
                        the game days are, the whole of it, since no part of it is his without the
                        drop. */}
                    <span className={cx('figure', drop && 'figure--drop')}>
                      {row.score.toFixed(decimals)}
                      {/* What the drop's games would put on the score, raised at its top right as
                          the games are, and in their yellow: it is theirs, and no part of the
                          figure. */}
                      {lift ? <LiftMark more={lift} /> : null}
                    </span>
                    {/* The rate a game in small type under it, so a three-game week is compared to
                        a four without a column of its own. */}
                    {rate ? <span className={cx('per-game')}>{rate}</span> : null}
                  </td>
                  <td className={cx('num')}>
                    {drop ? (
                      // Counted, they are among his games: the figure is yellow, and the tick box's
                      // help says what the yellow means, rather than a tip on every row.
                      <span className={cx('figure figure--drop games-in-drop')}>
                        {formatGames(row.games)}
                      </span>
                    ) : (
                      <span className={cx('figure')}>
                        {formatGames(row.games)}
                        {/* The games only a drop opens, yellow as on the game days and raised over
                            his own. A mark, not a control: whether they count is the list's switch
                            to say. */}
                        {more ? (
                          <Tooltip text={dropGamesTip(row)}>
                            <span
                              className={cx('drop-games')}
                              role="img"
                              tabIndex={0}
                              aria-label={dropGamesTip(row)}
                            >
                              {more}
                            </span>
                          </Tooltip>
                        ) : null}
                      </span>
                    )}
                  </td>
                  {hasRostered ? <td className={cx('num rostered-col')}>{rostered(row)}</td> : null}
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
                        ...columnClasses(index),
                        cell && isNil(cell) && 'nil',
                        entry.notHis[index] && 'not-his',
                      )}
                    >
                      {entry.notHis[index] ? (
                        <span>{NOT_HIS}</span>
                      ) : (
                        <span className={cx('figure', drop && 'figure--drop')}>
                          {cell?.value}
                          {entry.lifts[index] ? <LiftMark more={entry.lifts[index]} /> : null}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </app-free-agents-table>
  );
});

/** What the games a drop would add put on a figure, raised beside it: "+0.7". */
function LiftMark({ more }: { readonly more: string }) {
  return (
    <span className={cx('lift')} aria-label={'would add ' + more}>
      {more}
    </span>
  );
}

/** The arrow a sorted heading wears, pointing the way the list runs; nothing on any other. */
function sortArrow(sort: FreeAgentSort, key: FreeAgentSortKey) {
  if (sort.key !== key) {
    return null;
  }
  return <Icon name={sort.descending ? 'arrow-down' : 'arrow-up'} size={14} />;
}

/** The medal his place wins, if it is one of the places set off. */
function medalOf(row: RankedFreeAgent, top: number): Medal | null {
  return row.rank <= top ? (MEDALS[row.rank - 1] ?? null) : null;
}

/**
 * "+3.8": what the games a drop would add put on his score, raised beside it as on each number;
 * null where they add nothing to it, or the score has them already.
 */
function scoreLift(row: RankedFreeAgent, decimals: number): string | null {
  if (!row.lifted) {
    return null;
  }
  const more = row.lifted.score - row.score;
  if (Math.abs(more) < 0.5 / 10 ** decimals) {
    return null;
  }
  return `${more > 0 ? '+' : ''}${more.toFixed(decimals)}`;
}

/** "3.0/G", the score a game he plays, the way a streamer compares a three-game week to a four. */
function perGame(row: RankedFreeAgent, decimals: number): string {
  if (row.games <= 0) {
    return '';
  }
  return `${(row.score / row.games).toFixed(decimals)}/G`;
}

/** "+2", the games only a drop opens, beside his own in yellow as on the game days; null for none. */
function dropGames(row: RankedFreeAgent): string | null {
  const more = Math.round(row.dropGames ?? 0);
  return more > 0 ? `+${more}` : null;
}

/**
 * Whether his figures hold games only a drop opens: counted by the page, and at least one of
 * them his. The score, the games and each count are then yellow, as the game days are.
 */
function inDrop(row: RankedFreeAgent, dropsCounted: boolean): boolean {
  return dropsCounted && Math.round(row.dropGames ?? 0) > 0;
}

/** What a "+N" mark is: games beside his own, there only if a player at a position is dropped. */
function dropGamesTip(row: RankedFreeAgent): string {
  const more = Math.round(row.dropGames ?? 0);
  return `${more} additional ${gamesWord(more)} from a position drop.`;
}

function rostered(row: RankedFreeAgent): string {
  const percent = row.player.percentRostered;
  return percent === undefined ? NOT_HIS : `${percent}%`;
}

/** Ice time a game, for a skater; a goalie's is the whole game or none of it. */
function toi(row: RankedFreeAgent): string {
  const projection = row.player.projection;
  if (projection.type !== 'skater') {
    return NOT_HIS;
  }
  return formatToi(projection.stats.utility.toiPerGame);
}

/** No rate to show (a benched player's), so a dash rather than a figure. A 0.0 is a figure. */
function isNil(stat: LineStat): boolean {
  return stat.value === NO_RATE;
}

/** "game" for one, "games" for any other count. */
function gamesWord(count: number): string {
  return count === 1 ? 'game' : 'games';
}
