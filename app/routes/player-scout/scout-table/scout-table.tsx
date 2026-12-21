import { memo, useMemo } from 'react';
import type { ScoringType } from '../../../../src/app/models/projection.model';
import type { ScoringStatKey } from '../../../../src/app/models/stat-key.model';
import {
  type ChangeKey,
  changeSortKey,
  SCOUT_RANKED_ORDER,
  type ScoutLens,
  type ScoutRow,
  type ScoutSort,
  type ScoutSortKey,
  toiPerGame,
} from '../../../../src/app/player-scout/scout-ranking';
import {
  availabilityTag,
  type Delta,
  deltaStat,
  direction,
  formatIceChange,
  injuryTag,
  isNil,
  lineupTag,
  MORE_ICE_SECONDS,
  ownerTag,
  pickable,
  type ScoutEntry,
  signed,
  TOP_GAINS,
  toiNow,
} from '../../../../src/app/player-scout/scout-table/scout-table-cells';
import { tradeable } from '../../../../src/app/player-scout/trade-roster';
import {
  formatGames,
  type LineColumn,
  lineColumns,
  lineStats,
} from '../../../../src/app/streamer-planner/planner-free-agents';
import { moduleClasses } from '../../../shared/class-names';
import sharedStyles from '../../../shared/free-agents-table/free-agents-table.module.css';
import { Icon } from '../../../shared/icon/icon';
import { PositionChips } from '../../../shared/position-chips/position-chips';
import { TeamLogo } from '../../../shared/team-logo/team-logo';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from './scout-table.module.css';

// Angular's two stylesheets, in its `styleUrls` order: the free-agents table's, then its own.
const cx = moduleClasses(sharedStyles, styles);

export interface ScoutTableProps {
  readonly rows: readonly ScoutRow[];
  /**
   * The players the columns are drawn for: the kinds of player the reader asked for, not the page
   * that came of it. Sorted another way, paged on or narrowed to risers, the columns stay where
   * they were; only a filter that leaves out a kind of player takes its columns. The rows alone
   * if not given.
   */
  readonly listed?: readonly ScoutRow[];
  readonly scoringType: ScoringType;
  /** The categories the league scores, in the league's order. */
  readonly categories: readonly ScoringStatKey[];
  /** Whether each figure wears its change since the chosen day. */
  readonly compare?: boolean;
  /** What the headings sort by with a comparison on: the figures, or their changes. */
  readonly lens?: ScoutLens;
  /** What the then-lines are, for the group heading: "vs 7 Oct", "vs preseason". */
  readonly sinceLabel?: string;
  /** Whether each row says who holds the player: only a list of more than the wire needs it. */
  readonly showOwner?: boolean;
  /**
   * What the lineup gains by each available player, against the chosen drop or, with none, as if
   * a spot were free, by platform id (null for one the page could not price), or null for no
   * lineup column: no team of the user's.
   */
  readonly gains?: ReadonlyMap<string, number | null> | null;
  /** The chosen drop's surname, for the gain columns' heading. */
  readonly dropName?: string;
  /**
   * The chosen drop's own projection for the rest of the season, scored as the rows are, so each
   * pickup's can be set against it; null when he has none.
   */
  readonly dropScore?: number | null;
  /**
   * Whether players other teams hold are priced too, as a one-for-one trade for the chosen
   * drop: their figure is then in {@link gains} beside the pickups'.
   */
  readonly trading?: boolean;
  /**
   * The other side of each trade on the page: what the team holding him gains by giving him for
   * the drop, by platform id (null where it could not be priced), or null with no trade on.
   */
  readonly theirGains?: ReadonlyMap<string, number | null> | null;
  /**
   * Whether the user holds streaming spots, so the lineup's gain counts an open lineup spot at
   * what a streamer would score in it that night rather than at nothing.
   */
  readonly streaming?: boolean;
  /**
   * Whether the list is ranked position-adjusted, so the rank counts the score over each
   * position's replacement and a column after the score shows it.
   */
  readonly adjusted?: boolean;
  /** The order the list is in, which the headings show. */
  readonly sort?: ScoutSort;
  /** A heading pressed: the page sorts the whole list by that column, or turns it round. */
  readonly onSortBy?: (key: ScoutSortKey) => void;
}

/**
 * Every player on the page in one list, skaters and goalies: the planner's free-agent table, the
 * score, games, ice time and each category the league scores, and, with a comparison switched on,
 * each figure wearing its change since the chosen day underneath, the place gained or lost under
 * the rank; with a full roster, what the lineup gains by each pickup against the drop the page
 * has chosen, one figure a row. The order is the page's to say: a heading asks for it, and the
 * page sorts the whole list before cutting it into pages. Angular's `ScoutTableComponent`; what
 * its cells write is `scout-table-cells.ts`, which both apps run.
 *
 * Memoised, and each row with it: the page draws again on every filter press, and a row whose
 * player, figures and the table's settings are unchanged is not drawn again.
 */
export const ScoutTable = memo(function ScoutTable({
  rows,
  listed,
  scoringType,
  categories,
  compare = false,
  lens = 'value',
  sinceLabel = 'vs preseason',
  showOwner = false,
  gains = null,
  dropName = '',
  dropScore = null,
  trading = false,
  theirGains = null,
  streaming = false,
  adjusted = false,
  sort = SCOUT_RANKED_ORDER,
  onSortBy,
}: ScoutTableProps) {
  /** Whether the table has the lineup column: the pickups priced for the user's lineup. */
  const gaining = gains !== null;

  /**
   * Whether the gains are set against a chosen drop. Without one the lineup column is what each
   * pickup adds in an open roster spot, and the note of his projection less the drop's has
   * nothing to be.
   */
  const against = dropName !== '';

  /**
   * The three pickups the lineup gains the most by, among every one the page priced: the wash
   * goes with the figure, not the row, so a page of the list whose best gain is fourth shows none.
   * A gain of nothing or less decides nothing, and wears none.
   */
  const topGains = useMemo<ReadonlySet<string>>(() => {
    if (!gains) {
      return new Set();
    }
    return new Set(
      [...gains]
        .filter((entry): entry is [string, number] => entry[1] !== null && entry[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, TOP_GAINS)
        .map(([playerId]) => playerId),
    );
  }, [gains]);

  const list = listed ?? rows;

  /** Whether any skater is listed: only a skater has ice time to show. */
  const anySkater = useMemo(() => list.some((row) => row.line.type === 'skater'), [list]);

  const columns = useMemo<readonly LineColumn[]>(
    () =>
      lineColumns(
        list.map((row) => lineStats(row, categories)),
        categories,
      ),
    [list, categories],
  );

  /** Whether the list has anyone to pick up: only then is another team's player the one to recede. */
  const anyPickable = useMemo(() => rows.some((row) => pickable(row)), [rows]);

  const rankTip = rankTipFor(adjusted, compare);

  const scoreHeading = scoringType === 'points' ? 'Points' : 'Z-Score';

  const adjustedTip = `${scoreHeading} over the best unstarted player at his position`;

  const scoreTip =
    scoringType === 'points'
      ? 'Projected points for the rest of the season.'
      : 'Projected Z-Score for the rest of the season. Zero is the last player a league this size would roster.';

  /** Whether the headings sort by each figure's change: the page's switch, with a comparison on. */
  const changeLens = compare && lens === 'change';

  /**
   * The key a figure's heading sorts under: the figure's own, or, through the change lens, its
   * change's: the score's is `delta`, the rank's `rise`, every other's `change:<figure>`.
   */
  const keyOf = (figure: ChangeKey | 'score' | 'rank'): ScoutSortKey => {
    if (!changeLens) {
      return figure;
    }
    switch (figure) {
      case 'score':
        return 'delta';
      case 'rank':
        return 'rise';
      default:
        return changeSortKey(figure);
    }
  };

  /** Which way a column is sorted, for its heading; null for a column the list is not sorted by. */
  const ariaSort = (key: ScoutSortKey | null): 'ascending' | 'descending' | null => {
    if (key === null || sort.key !== key) {
      return null;
    }
    return sort.descending ? 'descending' : 'ascending';
  };

  /** The arrow beside the heading the list is sorted by, the way it runs; none on any other. */
  const arrow = (key: ScoutSortKey | null): 'arrow-down' | 'arrow-up' | null => {
    const sorted = ariaSort(key);
    if (sorted === null) {
      return null;
    }
    return sorted === 'descending' ? 'arrow-down' : 'arrow-up';
  };

  /** A heading's tooltip through the change lens: "Sort by the change in goals vs 7 Oct". */
  const changeTip = (what: string): string => `Sort by the change in ${what} ${sinceLabel}`;

  /** The rank's heading: the rank itself, or through the change lens the places gained since the day. */
  const rankSortTip = changeLens ? `Sort by places gained ${sinceLabel}` : rankTip;

  /** What the lineup column stands for, in its heading's tooltip. */
  const gainHow = trading
    ? `picking him up, or trading for him, and giving ${dropName}`
    : `picking him up and dropping ${dropName}`;
  const gainWhat = against
    ? `What your lineup gains over the rest of the season by ${gainHow}: only the nights he would start count`
    : "What he would add to your lineup over the rest of the season with a roster spot free for him: only the nights he would start count, the same measure as a drop's cost";
  const gainTip = streaming
    ? `${gainWhat}, an open lineup spot at what a streamer would score`
    : gainWhat;

  const digits = scoreDigits(scoringType);

  /** What the note under a lineup figure stands for, in its tooltip. */
  const scoreGainWhat = scoringType === 'points' ? 'projected points' : 'projected Z-Score';
  const dropScoreText = dropScore === null ? '' : ` (${dropScore.toFixed(digits)})`;
  const scoreGainTip = `His ${scoreGainWhat} for the rest of the season less ${dropName}'s${dropScoreText}, every game counted, whether or not your lineup has room for him`;

  const view = useMemo<RowView>(
    () => ({
      categories,
      columns,
      compare,
      digits,
      showOwner,
      gaining,
      against,
      trading,
      dropName,
      dropScore,
      scoreGainTip,
      adjusted,
      anySkater,
    }),
    [
      categories,
      columns,
      compare,
      digits,
      showOwner,
      gaining,
      against,
      trading,
      dropName,
      dropScore,
      scoreGainTip,
      adjusted,
      anySkater,
    ],
  );

  const sortBy = (key: ScoutSortKey) => onSortBy?.(key);

  const rankArrow = arrow(keyOf('rank'));
  const nameArrow = arrow('name');
  const scoreArrow = arrow(keyOf('score'));
  const adjustedArrow = arrow('adjusted');
  const gamesArrow = arrow(keyOf('games'));
  const toiArrow = arrow(keyOf('toi'));

  return (
    <app-scout-table>
      <div className={cx('table-scroll')}>
        <table
          className={cx(
            'free-agents-table scout-table',
            compare && 'scout-table--compare',
            changeLens && 'scout-table--lens-change',
          )}
        >
          <thead>
            {/* One heading row, and each heading one control. With a comparison on, the page's
                Sort by switch says whether a heading sorts by its figure or by the figure's change
                since the chosen day; a second control under every heading did that for a while,
                and its bare up-and-down arrow read as "this column sorts" rather than "its
                change". A row of group names stood above this one once, and left a blank block
                over the frozen player column on every screen. */}
            <tr>
              <th
                scope="col"
                className={cx('num rank-col')}
                aria-sort={ariaSort(keyOf('rank')) ?? undefined}
              >
                <Tooltip text={rankSortTip}>
                  <button
                    type="button"
                    className={cx('sort')}
                    onClick={() => sortBy(keyOf('rank'))}
                  >
                    {rankArrow && <Icon name={rankArrow} size={14} />}
                    {' # '}
                  </button>
                </Tooltip>
              </th>
              <th
                scope="col"
                className={cx('player-col')}
                aria-sort={ariaSort('name') ?? undefined}
              >
                <button type="button" className={cx('sort')} onClick={() => sortBy('name')}>
                  {' Player '}
                  {nameArrow && <Icon name={nameArrow} size={14} />}
                </button>
              </th>
              <th
                scope="col"
                className={cx('num score-col', compare && 'stat-col--start')}
                aria-sort={ariaSort(keyOf('score')) ?? undefined}
              >
                <Tooltip text={changeLens ? changeTip(scoreHeading) : scoreTip}>
                  <button
                    type="button"
                    className={cx('sort')}
                    onClick={() => sortBy(keyOf('score'))}
                  >
                    {scoreArrow && <Icon name={scoreArrow} size={14} />}
                    {` ${scoreHeading} `}
                  </button>
                </Tooltip>
              </th>
              {adjusted && (
                <th
                  scope="col"
                  className={cx('num adjusted-col')}
                  aria-sort={ariaSort('adjusted') ?? undefined}
                >
                  <Tooltip text={adjustedTip}>
                    <button type="button" className={cx('sort')} onClick={() => sortBy('adjusted')}>
                      {adjustedArrow && <Icon name={adjustedArrow} size={14} />}
                      {' Adjusted '}
                    </button>
                  </Tooltip>
                </th>
              )}
              <th
                scope="col"
                className={cx('num')}
                aria-sort={ariaSort(keyOf('games')) ?? undefined}
              >
                <Tooltip text={changeLens ? changeTip('games left') : 'Projected games left'}>
                  <button
                    type="button"
                    className={cx('sort')}
                    onClick={() => sortBy(keyOf('games'))}
                  >
                    {gamesArrow && <Icon name={gamesArrow} size={14} />}
                    {' GP '}
                  </button>
                </Tooltip>
              </th>
              {anySkater && (
                <th
                  scope="col"
                  className={cx('num toi-col')}
                  aria-sort={ariaSort(keyOf('toi')) ?? undefined}
                >
                  <Tooltip
                    text={changeLens ? changeTip('ice time') : 'Projected ice time per game'}
                  >
                    <button
                      type="button"
                      className={cx('sort')}
                      onClick={() => sortBy(keyOf('toi'))}
                    >
                      {toiArrow && <Icon name={toiArrow} size={14} />}
                      {' TOI '}
                    </button>
                  </Tooltip>
                </th>
              )}
              {columns.map((column) => {
                const columnArrow = arrow(keyOf(column.key));
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={cx('num stat-col')}
                    aria-sort={ariaSort(keyOf(column.key)) ?? undefined}
                  >
                    <Tooltip text={changeLens ? changeTip(column.name) : column.name}>
                      <button
                        type="button"
                        className={cx('sort')}
                        onClick={() => sortBy(keyOf(column.key))}
                      >
                        {columnArrow && <Icon name={columnArrow} size={14} />}
                        {` ${column.label} `}
                      </button>
                    </Tooltip>
                  </th>
                );
              })}
              {gaining && (
                // The lineup gain: against the drop once one is chosen, and before that, with a
                // roster spot open, what he adds in it. One line like every other heading: whom
                // it is set against is said once, by the drop chip on the line above the list.
                <th
                  scope="col"
                  className={cx('num gain-col stat-col--start')}
                  aria-sort={ariaSort('gain') ?? undefined}
                >
                  <Tooltip text={gainTip}>
                    <button type="button" className={cx('sort')} onClick={() => sortBy('gain')}>
                      {sort.key === 'gain' && (
                        <Icon name={sort.descending ? 'arrow-down' : 'arrow-up'} size={14} />
                      )}
                      {' Lineup gain '}
                    </button>
                  </Tooltip>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const owner = row.scout.owner;
              const playerId = row.player.playerId;
              return (
                <ScoutTableRow
                  key={playerId}
                  row={row}
                  view={view}
                  gain={gains?.get(playerId) ?? null}
                  theirGain={theirGains?.get(playerId) ?? null}
                  topGain={topGains.has(playerId)}
                  dimmed={owner !== null && !owner.mine && anyPickable}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </app-scout-table>
  );
});

/** What the rank's heading stands for, as the list is ranked and whether it compares. */
function rankTipFor(adjusted: boolean, compare: boolean): string {
  if (adjusted) {
    return compare
      ? 'Adjusted rank, and places moved since the chosen day'
      : 'Position-adjusted rank among every player in the league';
  }
  return compare
    ? 'League rank, and places moved since the chosen day'
    : 'Rank among every player in the league';
}

/** What the rank of a row stands for, with a comparison on; empty, so no tooltip, without one. */
function riseTipOf(row: ScoutRow, compare: boolean): string {
  if (!compare) {
    return '';
  }
  if (row.thenRank === null) {
    return 'No projection on the chosen day';
  }
  return `Ranked ${row.thenRank} of these players on the chosen day, ${row.rank} today`;
}

/** The decimals a score is written to: a point a tenth, a z-score a hundredth. */
function scoreDigits(scoringType: ScoringType): number {
  return scoringType === 'points' ? 1 : 2;
}

/**
 * "+12.4" for an upgrade, "-3.1" for none, "0.0" for neither, each with the way it points so the
 * figure wears green or red like the changes beside it; null where the page could not price him.
 */
function gainFigure(gain: number | null, digits: number): Delta | null {
  if (gain === null) {
    return null;
  }
  const text = gain.toFixed(digits);
  if (Number(text) === 0) {
    return { text: (0).toFixed(digits), dir: 'flat' };
  }
  return { text: gain > 0 ? `+${text}` : text, dir: gain > 0 ? 'up' : 'down' };
}

/** A change under its figure, as every column writes it. */
function DeltaLine({ delta }: { readonly delta: Delta }) {
  return <span className={cx('delta', 'delta--' + delta.dir)}>{delta.text}</span>;
}

/** What every row is drawn with: one object while the table's settings and columns stay put. */
interface RowView {
  readonly categories: readonly ScoringStatKey[];
  readonly columns: readonly LineColumn[];
  readonly compare: boolean;
  /** The decimals a score is written to. */
  readonly digits: number;
  readonly showOwner: boolean;
  readonly gaining: boolean;
  readonly against: boolean;
  readonly trading: boolean;
  readonly dropName: string;
  readonly dropScore: number | null;
  readonly scoreGainTip: string;
  readonly adjusted: boolean;
  readonly anySkater: boolean;
}

interface ScoutTableRowProps {
  readonly row: ScoutRow;
  readonly view: RowView;
  /** What the lineup gains by him, as the page priced it; null where it could not, or did not. */
  readonly gain: number | null;
  /** What his team's lineup gains by the trade; null where it could not be priced. */
  readonly theirGain: number | null;
  /** Whether his gain is one of the three biggest the page priced. */
  readonly topGain: boolean;
  /** Whether the row steps back in tone: another team's player on a list with pickups. */
  readonly dimmed: boolean;
}

/**
 * A player's row. Its line in the league's categories and their changes (Angular's `lines` and
 * `entries`) are worked out here, once per player and settings, so a row the page keeps through a
 * new sort or filter is neither worked out nor drawn again.
 */
const ScoutTableRow = memo(function ScoutTableRow({
  row,
  view,
  gain: gainValue,
  theirGain: theirGainValue,
  topGain,
  dimmed,
}: ScoutTableRowProps) {
  const { compare, digits, dropName, dropScore } = view;

  const stats = useMemo(() => lineStats(row, view.categories), [row, view.categories]);

  const cells = useMemo<ScoutEntry['cells']>(() => {
    const byKey = new Map(stats.map((stat) => [stat.key, stat]));
    return view.columns.map((column) => {
      const stat = byKey.get(column.key) ?? null;
      return { stat, delta: stat && compare ? deltaStat(row, column.key) : null };
    });
  }, [row, stats, view.columns, compare]);

  // "+19" for places gained, "-4" for places lost, under the rank; null without a then-line.
  const rise = !compare || row.rise === null ? null : signed(row.rise, 0);
  const riseTip = riseTipOf(row, compare);

  // The change in score since the day; null without a then-line or a comparison.
  const deltaScore = !compare || row.delta === null ? null : signed(row.delta, digits);

  // "+120.4": his score over his position's replacement, signed; blank where it is not measured.
  // The replacement player himself is nought. This is a figure, not a change, so it keeps the
  // score's own precision ("0.00") rather than the bare "0" an unmoved change wears.
  const adjustedScore = (() => {
    if (row.adjusted === null) {
      return '';
    }
    const signedScore = signed(row.adjusted, digits);
    return signedScore.dir === 'flat' ? (0).toFixed(digits) : signedScore.text;
  })();

  const deltaGames =
    !compare || !row.then ? null : signed(row.games - Math.round(row.then.stats.utility.gp), 0);

  const deltaToi = (() => {
    const now = toiPerGame(row.line);
    const then = toiPerGame(row.then);
    if (!compare || now === undefined || then === undefined) {
      return null;
    }
    const change = now - then;
    return { text: formatIceChange(change), dir: direction(change, MORE_ICE_SECONDS) };
  })();

  // Whether the row is a trade the lineup column prices: another team's player, a drop chosen.
  const isTrade = view.trading && view.against && tradeable(row);
  // Whether the lineup column has a figure for the row: a pickup, or a trade.
  const priced = pickable(row) || isTrade;
  const gain = gainFigure(gainValue, digits);
  // "+8.2" / "-12.3": what his team's lineup gains by the trade, signed as the user's gain is but
  // left grey under it, since green there would read as good for the user.
  const theirGain = gainFigure(theirGainValue, digits);
  const theirGainTip = `What ${row.scout.owner?.teamName ?? 'His team'}'s lineup gains over the rest of the season by trading him for ${dropName}: only the nights each would start count`;
  // His projection less the drop's, the same "+138.7" a gain is written as: what he would score
  // that the drop would not, before the lineup decides how much of it gets to play.
  const scoreGain = gainFigure(dropScore === null ? null : row.score - dropScore, digits);

  const tag = availabilityTag(row);
  // Who holds him, where the row says so and wears no claim: Angular's `@else if` arms.
  const shownOwner = !tag && view.showOwner ? row.scout.owner : null;
  const injury = injuryTag(row);
  const listedAs = lineupTag(row);

  return (
    <tr className={cx('player-row', dimmed && 'player-row--held')}>
      <Tooltip text={riseTip}>
        <td className={cx('num rank-col')}>
          <span className={cx('figure-now')}>{row.rank}</span>
          {rise && <DeltaLine delta={rise} />}
        </td>
      </Tooltip>
      <th scope="row" className={cx('player-col')}>
        <span className={cx('player-cell')}>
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
              </span>
              {/* What the row is to the reader: one he can pick up, his own, or another team's.
                  Free or taken is said once, by the ink: another team's player steps back a tone
                  with the team's name beside him as plain text, and a free agent keeps full ink
                  and wears nothing. A green "FA" pill on every free row was a third way of saying
                  what those two already said, and the loudest thing in the table. A claim still
                  says so, in words with the hourglass, because a claim is a wait and not a
                  pickup; it is ink, not a fill. His own team is the filled pill the league
                  table's You badge wears, with a figure in front of the name so the mark is not
                  colour alone. */}
              {tag && (
                <span className={cx('scout-tag scout-tag--waivers')}>
                  <Icon name="hourglass" size={14} />
                  <span className={cx('scout-tag-name')}>{tag}</span>
                </span>
              )}
              {shownOwner?.mine && (
                <span className={cx('scout-tag scout-tag--owner scout-tag--mine')}>
                  <Icon name="user" size={14} />
                  <span className={cx('sr-only')}>Your team: </span>
                  <span className={cx('scout-tag-name')}>{ownerTag(row)}</span>
                </span>
              )}
              {shownOwner && !shownOwner.mine && (
                <span className={cx('scout-tag scout-tag--owner scout-tag--held')}>
                  {ownerTag(row)}
                </span>
              )}
              {injury && (
                <span
                  className={cx(
                    'scout-tag scout-tag--injury',
                    injury.out && 'scout-tag--injury-out',
                  )}
                >
                  {injury.label}
                </span>
              )}
              {listedAs && <span className={cx('scout-tag scout-tag--lineup')}>{listedAs}</span>}
              {compare && row.rising && (
                <span className={cx('scout-tag scout-tag--rising')}>Rising</span>
              )}
              {compare && !row.rising && row.then === null && (
                <Tooltip text="No projection on the chosen day">
                  <span className={cx('scout-tag')}>New</span>
                </Tooltip>
              )}
            </span>
            {/* On a phone the gain column is off the screen, so the gain rides in the frozen
                player cell instead; the stylesheet shows one or the other. */}
            {view.gaining && priced && (
              <span className={cx('player-gains')}>
                <span className={cx('player-gain', topGain && 'player-gain--top')}>
                  <span className={cx('player-gain-label')}>Lineup gain</span>
                  {/* Angular's `&ngsp;`: one space between the label and the figure. */}{' '}
                  {gain ? (
                    <span className={cx('gain', 'gain--' + gain.dir)}>{gain.text}</span>
                  ) : (
                    <span className={cx('gain-unknown')}>?</span>
                  )}
                </span>
                {isTrade && (
                  <Tooltip text={theirGainTip}>
                    <span className={cx('player-gain player-gain--note')}>
                      {`Them ${theirGain?.text ?? '?'}`}
                    </span>
                  </Tooltip>
                )}
                {!isTrade && scoreGain && (
                  <span className={cx('player-gain player-gain--note')}>
                    {`${scoreGain.text} all games`}
                  </span>
                )}
              </span>
            )}
          </span>
        </span>
      </th>
      <td className={cx('num score-col', compare && 'stat-col--start')}>
        <span className={cx('score')}>{row.score.toFixed(digits)}</span>
        {deltaScore && <DeltaLine delta={deltaScore} />}
      </td>
      {view.adjusted && (
        // His position's rank under the figure, where a change sits under the others: the rank
        // he is measured at, which is why a defenceman can stand over a winger.
        <td className={cx('num adjusted-col')}>
          <span className={cx('figure-now')}>{adjustedScore}</span>
          {row.positionRank && <span className={cx('delta delta--note')}>{row.positionRank}</span>}
        </td>
      )}
      <td className={cx('num')}>
        <span className={cx('figure-now')}>{formatGames(row.games)}</span>
        {deltaGames && <DeltaLine delta={deltaGames} />}
      </td>
      {view.anySkater && (
        <td className={cx('num toi-col')}>
          <span className={cx('figure-now')}>{toiNow(row)}</span>
          {deltaToi && <DeltaLine delta={deltaToi} />}
        </td>
      )}
      {cells.map((cell, index) => (
        <td key={index} className={cx('num stat-col', cell.stat && isNil(cell.stat) && 'nil')}>
          <span className={cx('figure-now')}>{cell.stat?.value}</span>
          {cell.delta && <DeltaLine delta={cell.delta} />}
        </td>
      ))}
      {view.gaining && (
        // The lineup's figure, and under it, small and grey as a note under any figure, his
        // projection less the drop's: the plain difference the lineup's room then cuts.
        <td className={cx('num gain-col stat-col--start', topGain && 'gain-col--top')}>
          {priced && (
            <>
              {gain ? (
                <span className={cx('figure-now gain', 'gain--' + gain.dir)}>{gain.text}</span>
              ) : (
                <span className={cx('figure-now gain-unknown')}>?</span>
              )}
              {/* A trade has two sides: under the user's figure, the other team's, so a swap
                  both lineups gain by, the one likely to be accepted, reads at a glance. */}
              {isTrade && (
                <Tooltip text={theirGainTip}>
                  <span className={cx('delta delta--note')}>
                    {`Them ${theirGain?.text ?? '?'}`}
                  </span>
                </Tooltip>
              )}
              {!isTrade && scoreGain && (
                <Tooltip text={view.scoreGainTip}>
                  <span className={cx('delta delta--note')}>{`${scoreGain.text} all games`}</span>
                </Tooltip>
              )}
            </>
          )}
        </td>
      )}
    </tr>
  );
});
