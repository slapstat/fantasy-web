import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type {
  LeagueProjectionColumn,
  LeagueProjectionContributor,
  LeagueProjectionData,
  LeagueProjectionRosterRow,
  LeagueProjectionTeamRow,
} from '../../../src/app/draft-mode/league-projection';
import type { ScoringType } from '../../../src/app/models/projection.model';
import { SKATER_SCORING_STAT_KEYS } from '../../../src/app/models/stat-key.model';
import { shortNames } from '../../../src/app/shared/short-name';
import { moduleClasses } from '../class-names';
import { HelpTip } from '../help-tip/help-tip';
import { Icon, type IconName } from '../icon/icon';
import { PositionChips } from '../position-chips/position-chips';
import { TeamLogo } from '../team-logo/team-logo';
import { Tooltip } from '../tooltip/tooltip';
import styles from './league-projection-table.module.css';

const cx = moduleClasses(styles);

type BreakdownMode = 'category' | 'position';

/**
 * What the table counts: what each player adds to his team — the games its lineups start him in,
 * nothing for a player it does not count — or what he would be worth started in every game, and
 * the team the sum of all of them.
 */
type PointsBasis = 'team' | 'all';

/** How many of a team's players an expanded category row shows before the "show all" toggle. */
const TOP_ROSTER_ROWS = 5;

/**
 * Diverging heat scale for the stat and total cells: Angular's comment says why teal and orange.
 * Inlined because the per-cell alpha is computed.
 */
const HEAT_LEADER_RGB = '13, 148, 136';
const HEAT_LAGGARD_RGB = '234, 88, 12';
const HEAT_LEADER_MAX_ALPHA = 0.3;
const HEAT_LAGGARD_MAX_ALPHA = 0.26;

const SKATER_STAT_KEYS: ReadonlySet<string> = new Set(SKATER_SCORING_STAT_KEYS);

const INJURED_RESERVE_TOOLTIP = 'On IR';
const NOT_ACTIVE_TOOLTIP = "Not active: counts only if he's among the team's best";
const NOT_COUNTED_TOOLTIP = "Not in the team's total";
/**
 * One tip for both bases, beside the switch rather than on its buttons: a tap on a button
 * switches the basis, so on a phone a per-button tooltip could never be read.
 */
const POINTS_BASIS_HELP = [
  'Team share: only games where he fits in your lineup.',
  'All games: every game he plays.',
];

export interface LeagueProjectionTableProps {
  readonly data: LeagueProjectionData;
  readonly scoringType: ScoringType;
  readonly scoreHeading: string;
  /**
   * Whether a team opens to show its players: Angular's `expandable` input, true unless told
   * otherwise. False where the numbers came back without them, and whoever passes false says why
   * on their own page.
   */
  readonly expandable?: boolean;
}

/**
 * A league's teams ranked on a projection, by category or by lineup position: Angular's
 * `<app-league-projection-table>`, whose comments say why each piece is drawn as it is. A team
 * opens into its players (or its lineup, by position), sorted on whichever column the table is.
 */
export function LeagueProjectionTable({
  data,
  scoringType,
  scoreHeading,
  expandable = true,
}: LeagueProjectionTableProps) {
  const [mode, setModeState] = useState<BreakdownMode>('category');
  const [pointsBasis, setPointsBasis] = useState<PointsBasis>('team');
  const [sortKey, setSortKey] = useState('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  /** Teams are expanded independently — any number of them can be open at once. */
  const [expandedTeamIds, setExpandedTeamIds] = useState<ReadonlySet<string>>(new Set());
  /** Which of those teams have their full roster revealed, per team. */
  const [showAllTeamIds, setShowAllTeamIds] = useState<ReadonlySet<string>>(new Set());
  /** The scroll box, once drawn: there is none while the league has no teams. */
  const [scrollWrap, setScrollWrap] = useState<HTMLDivElement | null>(null);
  /** True while more columns lie off the right edge: casts the pinned score column's shadow. */
  const [canScrollRight, setCanScrollRight] = useState(false);

  // Recompute the edge whenever the box or the table inside it changes size, as Angular's effect
  // does: a window resize, a team opened, another breakdown, new data, the web font arriving.
  useEffect(() => {
    if (!scrollWrap || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(() => setCanScrollRight(scrollsRight(scrollWrap)));
    observer.observe(scrollWrap);
    if (scrollWrap.firstElementChild) {
      observer.observe(scrollWrap.firstElementChild);
    }
    return () => observer.disconnect();
  }, [scrollWrap]);

  const columns = mode === 'category' ? data.categoryColumns : data.positionColumns;

  /**
   * The first goalie stat after the skaters', which a rule is drawn in front of. Null where the
   * league counts only one kind, and in the position breakdown.
   */
  let groupStartKey: string | null = null;
  if (mode === 'category') {
    const keys = columns.map((column) => column.key);
    const firstGoalie = keys.findIndex((key) => !SKATER_STAT_KEYS.has(key));
    groupStartKey = firstGoalie > 0 ? keys[firstGoalie] : null;
  }

  /** Whether the rows came with the players' clubs, and so whether a crest leads each name. */
  const showsClubs = data.teams.some((team) => team.roster.some((player) => !!player.team));

  /** The category breakdown expands a team into one row per player; the position one does not. */
  const showsRosterRows = mode === 'category';

  /** Whether the table can switch to every game's worth (Angular's comment says where). */
  const offersPointsBasis =
    showsRosterRows && data.teams.every((team) => team.fullTotal !== undefined);

  /** The basis the numbers are on: the switch's, where the table offers it. */
  const basis: PointsBasis = offersPointsBasis ? pointsBasis : 'team';

  /** A team's cell for a column key, or its total for 'total', on the basis shown. */
  function teamValue(team: LeagueProjectionTeamRow, key: string): number {
    if (basis === 'all') {
      return key === 'total' ? team.fullTotal! : (team.fullValues?.[key] ?? 0);
    }
    return key === 'total' ? team.total : team.values[key];
  }

  /** A player row's score, on the basis shown. */
  function playerTotal(player: LeagueProjectionRosterRow): number {
    return basis === 'all' ? (player.fullValue ?? player.total) : player.total;
  }

  /** Whether a player row adds nothing on the basis shown, so reads "—" and sits last. */
  function countsForNothing(player: LeagueProjectionRosterRow): boolean {
    return player.counted === false && basis === 'team';
  }

  /** A player row's score as the table prints it. */
  function formatPlayerTotal(player: LeagueProjectionRosterRow): string {
    return countsForNothing(player) ? '—' : formatTotal(playerTotal(player));
  }

  function contributionsOf(player: LeagueProjectionRosterRow): Record<string, number | null> {
    return basis === 'all'
      ? (player.fullContributions ?? player.contributions)
      : player.contributions;
  }

  /** Each team's best contribution per column, which is the one figure a player row stresses. */
  const teamBests = new Map<string, Record<string, number>>();
  for (const team of data.teams) {
    const best: Record<string, number> = {};
    for (const player of team.roster) {
      for (const [key, contribution] of Object.entries(contributionsOf(player))) {
        if (contribution !== null && (best[key] === undefined || contribution > best[key])) {
          best[key] = contribution;
        }
      }
    }
    teamBests.set(team.teamId, best);
  }

  const ranges = new Map<string, { min: number; max: number }>();
  for (const key of [...columns.map((column) => column.key), 'total']) {
    const values = data.teams.map((team) => teamValue(team, key));
    if (values.length > 0) {
      ranges.set(key, { min: Math.min(...values), max: Math.max(...values) });
    }
  }

  const descending = sortDir === 'desc';
  const sortedTeams = [...data.teams].sort((first, second) =>
    descending
      ? teamValue(second, sortKey) - teamValue(first, sortKey)
      : teamValue(first, sortKey) - teamValue(second, sortKey),
  );

  /**
   * What the lineup row needs to know about a team's players besides the slot each fills: his
   * club, and his name short enough for a slot's column, both looked up by name in the team's own
   * roster (Angular's `lineupDetails`).
   */
  const lineupDetails = useMemo(() => {
    const details = new Map<
      string,
      { clubs: Map<string, string | null>; short: Map<string, string> }
    >();
    for (const team of data.teams) {
      const names = Object.values(team.positionPlayers).flatMap((players) =>
        players.map((player) => player.name),
      );
      details.set(team.teamId, {
        clubs: new Map(team.roster.map((row) => [row.name, row.team ?? null])),
        short: shortNames(names),
      });
    }
    return details;
  }, [data]);

  function isExpanded(teamId: string): boolean {
    return expandedTeamIds.has(teamId);
  }

  function isShowingAll(teamId: string): boolean {
    return showAllTeamIds.has(teamId);
  }

  /** Whether this team has more players than an expanded row shows before "show all". */
  function hasHiddenPlayers(team: LeagueProjectionTeamRow): boolean {
    return showsRosterRows && team.roster.length > TOP_ROSTER_ROWS;
  }

  /**
   * The player rows shown under an expanded team, ordered by whichever column the table is sorted
   * on, and capped until the team's own "show all" is toggled.
   */
  function rosterRows(team: LeagueProjectionTeamRow): LeagueProjectionRosterRow[] {
    const sorted = sortRoster(team.roster);
    return isShowingAll(team.teamId) ? sorted : sorted.slice(0, TOP_ROSTER_ROWS);
  }

  function sortRoster(roster: readonly LeagueProjectionRosterRow[]): LeagueProjectionRosterRow[] {
    // Rank on the same basis the team rows sort on: overall value for the total column, and the
    // direction-adjusted contribution for a category column.
    const rankOf = (row: LeagueProjectionRosterRow) =>
      sortKey === 'total' ? playerTotal(row) : contributionsOf(row)[sortKey];
    return [...roster].sort((first, second) => {
      // Whoever the team does not count sits under everyone it does, whatever the column.
      const firstIdle = countsForNothing(first);
      if (firstIdle !== countsForNothing(second)) {
        return firstIdle ? 1 : -1;
      }
      const firstRank = rankOf(first);
      const secondRank = rankOf(second);
      // Players the sorted stat doesn't apply to (a goalie has no goals) sink to the bottom.
      if (firstRank === null && secondRank === null) {
        return 0;
      }
      if (firstRank === null) {
        return 1;
      }
      if (secondRank === null) {
        return -1;
      }
      return descending ? secondRank - firstRank : firstRank - secondRank;
    });
  }

  /** Whether nobody on the team gives it more in this column than this player. */
  function isTeamBest(
    team: LeagueProjectionTeamRow,
    player: LeagueProjectionRosterRow,
    key: string,
  ): boolean {
    const contribution = contributionsOf(player)[key];
    return (
      contribution !== null &&
      team.roster.length > 1 &&
      contribution === teamBests.get(team.teamId)?.[key]
    );
  }

  /** The club of a player in the team's lineup, for the crest beside his name. */
  function clubOf(team: LeagueProjectionTeamRow, name: string): string | null {
    return lineupDetails.get(team.teamId)?.clubs.get(name) ?? null;
  }

  /** A lineup player's name as his slot's column has room for it. */
  function slotName(team: LeagueProjectionTeamRow, name: string): string {
    return lineupDetails.get(team.teamId)?.short.get(name) ?? name;
  }

  /** Players listed under a position column when its team is expanded. */
  function cellPlayers(
    team: LeagueProjectionTeamRow,
    column: LeagueProjectionColumn,
  ): LeagueProjectionContributor[] {
    return team.positionPlayers[column.key] ?? [];
  }

  function toggleExpand(teamId: string): void {
    if (!expandable) {
      return;
    }
    const expanded = new Set(expandedTeamIds);
    if (!expanded.delete(teamId)) {
      expanded.add(teamId);
    }
    setExpandedTeamIds(expanded);
    // A collapsed team forgets it was showing its full roster, so re-expanding starts capped again.
    setShowingAll(teamId, false);
  }

  function toggleShowAll(teamId: string): void {
    setShowingAll(teamId, !isShowingAll(teamId));
  }

  function setShowingAll(teamId: string, showAll: boolean): void {
    const showingAll = new Set(showAllTeamIds);
    if (showAll) {
      showingAll.add(teamId);
    } else {
      showingAll.delete(teamId);
    }
    setShowAllTeamIds(showingAll);
  }

  function setMode(next: BreakdownMode): void {
    setModeState(next);
    setShowAllTeamIds(new Set());
    const nextColumns = next === 'category' ? data.categoryColumns : data.positionColumns;
    if (sortKey !== 'total' && !nextColumns.some((column) => column.key === sortKey)) {
      setSortKey('total');
      setSortDir('desc');
    }
  }

  function sortBy(key: string): void {
    if (sortKey === key) {
      setSortDir(descending ? 'asc' : 'desc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  function sortIndicator(key: string): IconName | null {
    if (sortKey !== key) {
      return null;
    }
    return descending ? 'arrow-down' : 'arrow-up';
  }

  function shade(key: string, value: number | null | undefined): string {
    if (value === null || value === undefined) {
      return 'transparent';
    }
    const range = ranges.get(key);
    if (!range || range.max === range.min) {
      return 'transparent';
    }
    const intensity = (value - range.min) / (range.max - range.min);
    if (intensity >= 0.5) {
      const alpha = (intensity - 0.5) * 2 * HEAT_LEADER_MAX_ALPHA;
      return `rgba(${HEAT_LEADER_RGB}, ${alpha.toFixed(3)})`;
    }
    const alpha = (0.5 - intensity) * 2 * HEAT_LAGGARD_MAX_ALPHA;
    return `rgba(${HEAT_LAGGARD_RGB}, ${alpha.toFixed(3)})`;
  }

  function formatTotal(value: number): string {
    return scoringType === 'points' ? value.toFixed(1) : value.toFixed(2);
  }

  function sortArrow(key: string) {
    const icon = sortIndicator(key);
    return <span className={cx('sort-arrow')}>{icon && <Icon name={icon} size={14} />}</span>;
  }

  if (data.teams.length === 0) {
    return (
      <app-league-projection-table>
        <p className={cx('lp-empty')}>No teams yet.</p>
      </app-league-projection-table>
    );
  }

  return (
    <app-league-projection-table>
      <div className={cx('lp-toolbar')}>
        <div className={cx('lp-switches')}>
          <div className={cx('lp-modes')} role="tablist" aria-label="Breakdown">
            <button
              type="button"
              role="tab"
              className={cx('lp-mode', mode === 'category' && 'active')}
              aria-selected={mode === 'category'}
              onClick={() => setMode('category')}
            >
              By category
            </button>
            <button
              type="button"
              role="tab"
              className={cx('lp-mode', mode === 'position' && 'active')}
              aria-selected={mode === 'position'}
              onClick={() => setMode('position')}
            >
              By position
            </button>
          </div>
          {offersPointsBasis && (
            <div className={cx('lp-basis')}>
              <div className={cx('lp-modes')} role="tablist" aria-label="Points basis">
                <button
                  type="button"
                  role="tab"
                  className={cx('lp-mode', pointsBasis === 'team' && 'active')}
                  aria-selected={pointsBasis === 'team'}
                  onClick={() => setPointsBasis('team')}
                >
                  Team share
                </button>
                <button
                  type="button"
                  role="tab"
                  className={cx('lp-mode', pointsBasis === 'all' && 'active')}
                  aria-selected={pointsBasis === 'all'}
                  onClick={() => setPointsBasis('all')}
                >
                  All games
                </button>
              </div>
              <HelpTip label="What Team share and All games count" text={POINTS_BASIS_HELP} />
            </div>
          )}
        </div>
      </div>

      <div
        ref={setScrollWrap}
        className={cx('lp-wrap', canScrollRight && 'has-more')}
        onScroll={(event) => setCanScrollRight(scrollsRight(event.currentTarget))}
      >
        <table className={cx('lp-table')}>
          <thead>
            <tr>
              <th className={cx('col-rank')}>#</th>
              <th className={cx('col-team')}>Team</th>
              {columns.map((column) => (
                <Tooltip key={column.key} text={column.tooltip}>
                  <th
                    className={cx(
                      'sortable',
                      sortKey === column.key && 'sorted',
                      column.key === groupStartKey && 'group-start',
                    )}
                    onClick={() => sortBy(column.key)}
                  >
                    {column.label}
                    {sortArrow(column.key)}
                    {column.weight !== null && (
                      <span className={cx('lp-weight')}>{`×${formatWeight(column.weight)}`}</span>
                    )}
                  </th>
                </Tooltip>
              ))}
              <th
                className={cx('col-total sortable', sortKey === 'total' && 'sorted')}
                onClick={() => sortBy('total')}
              >
                {scoreHeading}
                {sortArrow('total')}
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedTeams.map((team, i) => {
              const expanded = isExpanded(team.teamId);
              const rows = expanded && showsRosterRows ? rosterRows(team) : [];
              const hidden = hasHiddenPlayers(team);
              return (
                <Fragment key={team.teamId}>
                  <tr
                    className={cx(
                      'lp-row',
                      team.mine && 'mine',
                      !expandable && 'static',
                      expanded && 'expanded',
                    )}
                    aria-expanded={expandable ? expanded : undefined}
                    onClick={() => toggleExpand(team.teamId)}
                  >
                    <td className={cx('col-rank')}>
                      {expandable && (
                        <span
                          className={cx('lp-chevron', expanded && 'expanded')}
                          aria-hidden="true"
                        >
                          <Icon name="chevron-right" size={14} />
                        </span>
                      )}
                      {/* Angular's interpolation keeps the space between the chevron and the rank. */}
                      {` ${i + 1} `}
                    </td>
                    <td className={cx('col-team')}>
                      <div className={cx('lp-team-head')}>
                        <span className={cx('lp-team-name')}>{team.name}</span>
                        {team.mine && <span className={cx('you-badge')}>You</span>}
                      </div>
                    </td>
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        className={cx(
                          'lp-num',
                          sortKey === column.key && 'sorted',
                          column.key === groupStartKey && 'group-start',
                        )}
                      >
                        <span
                          className={cx('lp-heat')}
                          style={
                            {
                              '--heat': shade(column.key, teamValue(team, column.key)),
                            } as CSSProperties
                          }
                        >
                          {format(teamValue(team, column.key), column.decimals)}
                        </span>
                      </td>
                    ))}
                    <td className={cx('col-total', sortKey === 'total' && 'sorted')}>
                      <span
                        className={cx('lp-heat')}
                        style={
                          { '--heat': shade('total', teamValue(team, 'total')) } as CSSProperties
                        }
                      >
                        {formatTotal(teamValue(team, 'total'))}
                      </span>
                    </td>
                  </tr>

                  {expanded && !showsRosterRows && (
                    // The lineup, one row under the team: who fills each slot, under the slot's
                    // own column. The same block an open team is in the category breakdown.
                    <tr className={cx('lp-player-row lp-lineup-row group-end')}>
                      <td className={cx('col-rank')}></td>
                      <td className={cx('col-team')}></td>
                      {columns.map((column) => {
                        const players = cellPlayers(team, column);
                        return (
                          <td
                            key={column.key}
                            className={cx('lp-slot', sortKey === column.key && 'sorted')}
                          >
                            <ul className={cx('lp-slot-players')}>
                              {players.length > 0 ? (
                                players.map((player, index) => (
                                  <li key={player.name + index}>
                                    {showsClubs && (
                                      <TeamLogo
                                        className={cx('lp-slot-logo')}
                                        team={clubOf(team, player.name)}
                                        alt={clubOf(team, player.name) ?? ''}
                                      />
                                    )}
                                    <span className={cx('lp-slot-name')}>
                                      {slotName(team, player.name)}
                                    </span>
                                    <span className={cx('lp-slot-value')}>
                                      {format(player.value, column.rawDecimals)}
                                    </span>
                                  </li>
                                ))
                              ) : (
                                <li className={cx('lp-slot-empty')}>—</li>
                              )}
                            </ul>
                          </td>
                        );
                      })}
                      <td className={cx('col-total', sortKey === 'total' && 'sorted')}></td>
                    </tr>
                  )}

                  {rows.map((player, index) => (
                    <tr
                      key={player.name + index}
                      className={cx(
                        'lp-player-row',
                        index === rows.length - 1 && !hidden && 'group-end',
                        player.counted === false && 'not-counted',
                      )}
                    >
                      <td className={cx('col-rank')}></td>
                      <td className={cx('col-team')}>
                        <div className={cx('lp-player')}>
                          {showsClubs && (
                            <TeamLogo
                              className={cx('lp-player-logo')}
                              team={player.team}
                              alt={player.team ?? ''}
                            />
                          )}
                          <Tooltip text={player.counted === false ? NOT_COUNTED_TOOLTIP : null}>
                            <span className={cx('lp-player-name')}>{player.name}</span>
                          </Tooltip>
                          {!!player.positions?.length && (
                            <PositionChips
                              className={cx('lp-player-pos')}
                              positions={player.positions}
                            />
                          )}
                          {player.reserveSlot && (
                            <Tooltip
                              text={
                                player.reserveSlot === 'NA'
                                  ? NOT_ACTIVE_TOOLTIP
                                  : INJURED_RESERVE_TOOLTIP
                              }
                            >
                              <span
                                className={cx(
                                  'lp-reserve-badge',
                                  player.reserveSlot === 'NA' && 'na',
                                )}
                              >
                                {player.reserveSlot === 'NA' ? 'NA' : 'IR'}
                              </span>
                            </Tooltip>
                          )}
                        </div>
                      </td>
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          className={cx(
                            'lp-num',
                            sortKey === column.key && 'sorted',
                            column.key === groupStartKey && 'group-start',
                            isTeamBest(team, player, column.key) && 'best',
                            player.values[column.key] === null && 'not-his',
                          )}
                        >
                          {format(player.values[column.key], column.rawDecimals)}
                        </td>
                      ))}
                      <td className={cx('col-total', sortKey === 'total' && 'sorted')}>
                        <span className={cx('lp-player-total')}>{formatPlayerTotal(player)}</span>
                      </td>
                    </tr>
                  ))}

                  {expanded && showsRosterRows && hidden && (
                    // A cell under every column, empty: the columns' own lines (the sorted one's
                    // wash, the score's divider) run through this row as through any other.
                    <tr className={cx('lp-player-row lp-showall-row group-end')}>
                      <td className={cx('col-rank')}></td>
                      <td className={cx('col-team')}>
                        <button
                          type="button"
                          className={cx('lp-showall', isShowingAll(team.teamId) && 'open')}
                          onClick={() => toggleShowAll(team.teamId)}
                        >
                          <Icon name="chevron-down" size={14} />
                          {isShowingAll(team.teamId) ? ' Show top 5 ' : ' Show all '}
                        </button>
                      </td>
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          className={cx(
                            sortKey === column.key && 'sorted',
                            column.key === groupStartKey && 'group-start',
                          )}
                        ></td>
                      ))}
                      <td className={cx('col-total', sortKey === 'total' && 'sorted')}></td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </app-league-projection-table>
  );
}

/** Whether more of the table lies off the box's right edge (Angular's `updateScrollEdge`). */
function scrollsRight(wrap: HTMLElement): boolean {
  const maxScrollLeft = wrap.scrollWidth - wrap.clientWidth;
  return maxScrollLeft > 1 && wrap.scrollLeft < maxScrollLeft - 1;
}

/** The points-per-unit multiplier under a points-league column header (3, 0.5, -1, …). */
function formatWeight(weight: number): string {
  return parseFloat(weight.toFixed(2)).toString();
}

function format(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined) {
    return '—';
  }
  return decimals > 0 ? value.toFixed(decimals) : Math.round(value).toString();
}
