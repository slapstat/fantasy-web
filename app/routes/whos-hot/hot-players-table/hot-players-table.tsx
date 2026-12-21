import { memo, type ReactNode, useCallback, useMemo, useState } from 'react';
import type { RosterSlots } from '../../../../src/app/api/models/roster-slots';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
} from '../../../../src/app/draft-projection/projection-defaults';
import {
  DEFAULT_DECIMAL_SETTINGS,
  type DecimalStatKey,
} from '../../../../src/app/draft-projection/projection-settings-section/model';
import type { Player } from '../../../../src/app/models/player.model';
import type {
  ActiveColumns,
  PositionFilter as PositionFilterValue,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../../../src/app/models/projection.model';
import { defaultSortDirection } from '../../../../src/app/models/sorting';
import type { ScoringStatKey, StatKey } from '../../../../src/app/models/stat-key.model';
import { decimalNumber } from '../../../../src/app/pipes/decimal-number';
import { formatToi } from '../../../../src/app/pipes/format-toi';
import { ActiveColumnRules } from '../../../../src/app/services/active-columns';
import { PositionFilterRules } from '../../../../src/app/services/position-filter';
import { ProjectionCalculation } from '../../../../src/app/services/projection-calculation';
import { StatInfo } from '../../../../src/app/services/stat-info';
import type { HotPlayer } from '../../../../src/app/services/whos-hot-splits';
import { shortNames } from '../../../../src/app/shared/short-name';
import {
  HotPlayersRanking,
  NOT_APPLICABLE,
  PLAYERS_PER_PAGE,
  type RankedPlayer,
} from '../../../../src/app/whos-hot/hot-players-table/hot-players-ranking';
import { moduleClasses } from '../../../shared/class-names';
import { useLinkedState } from '../../../shared/linked-state';
import { usePinnedTableHeader } from '../../../shared/pinned-table-header/pinned-table-header';
import { hasHeadshots, PlayerHeadshot } from '../../../shared/player-headshot/player-headshot';
import { PlayerPicker } from '../../../shared/player-picker/player-picker';
import { PositionChips } from '../../../shared/position-chips/position-chips';
import { PositionFilter } from '../../../shared/position-filter/position-filter';
import { ProjectionsTableHeader } from '../../../shared/projections-table-header/projections-table-header';
import { useTableScroll } from '../../../shared/table-scroll/table-scroll';
import { TeamFilter } from '../../../shared/team-filter/team-filter';
import { TeamLogo } from '../../../shared/team-logo/team-logo';
import { ToggleSwitch } from '../../../shared/toggle-switch/toggle-switch';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from './hot-players-table.module.css';

const cx = moduleClasses(styles);

const statInfo = new StatInfo();
const positionFilterRules = new PositionFilterRules();
const activeColumnRules = new ActiveColumnRules(positionFilterRules, statInfo);
const ranking = new HotPlayersRanking(new ProjectionCalculation(), positionFilterRules, statInfo);

export interface HotPlayersTableProps {
  readonly hotPlayers: readonly HotPlayer[];
  readonly players: readonly Player[];
  readonly activeColumns: ActiveColumns;
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly onStatWeightsChange?: (weights: Record<ScoringStatKey, number>) => void;
  readonly decimalSettings?: Record<DecimalStatKey, number>;
  readonly onDecimalSettingsChange?: (settings: Record<DecimalStatKey, number>) => void;
  readonly perGame?: boolean;
  readonly minGames?: number;
  /** Named rather than derived, so an empty leaderboard can say which season came back empty. */
  readonly seasonLabel: string;
  /**
   * The rows are not ready: still loading, or the load failed. The page's status is shown in their
   * place rather than the page dropping this component, which holds the filters and the sort — a
   * new game range is a new fetch, and rebuilding the table for it reset every one of them.
   */
  readonly rowsPending?: boolean;
  // How the synced league scores, as its sync left it. Read here, never set: the league is
  // changed by syncing another one.
  readonly scoringType: ScoringType;
  readonly leagueSize?: number;
  readonly rosterSlots?: RosterSlots;
  /** Games a goalie needs in the range to be ranked with the rest in a category league. */
  readonly minGoalieGames?: number;
  /** The league these settings were imported from. */
  readonly syncedLeagueName?: string | null;
  /** Whether to offer the switch below at all: the page decides, by environment and league. */
  readonly availableFilter?: boolean;
  /** Only the players nobody in the synced league holds. */
  readonly availableOnly?: boolean;
  readonly onAvailableOnlyChange?: (on: boolean) => void;
  /**
   * Who the synced league's teams hold, or null while the board shows everyone. Applied as a
   * filter, after the ranking: the z-scores are measured against the whole league, as they are
   * under every other filter, so a player ranks the same whether or not the rostered players
   * are shown beside him.
   */
  readonly rosteredPlayerIds?: ReadonlySet<number> | null;
  /** What Angular projects with `select="[table-toolbar-actions]"`. */
  readonly toolbarActions?: ReactNode;
  /** What Angular projects with `select="[table-status]"`. */
  readonly status?: ReactNode;
}

/**
 * The Who's hot leaderboard: measured production over a game range, ranked the way the user's
 * league scores it. Angular's `HotPlayersTableComponent`; the ranking, the sort and the filters
 * are `HotPlayersRanking`, which both apps run.
 *
 * Read-only by design. These are numbers that already happened — unlike a projection there is
 * nothing here to edit, so the table shows values rather than inputs. The league is not edited
 * here either: its scoring, size and stats all come from the synced league, which the page asks
 * for before it draws this table at all.
 */
export function HotPlayersTable({
  hotPlayers,
  players,
  activeColumns,
  statWeights: statWeightsInput,
  onStatWeightsChange,
  decimalSettings: decimalSettingsInput = DEFAULT_DECIMAL_SETTINGS,
  onDecimalSettingsChange,
  perGame = false,
  minGames = 1,
  seasonLabel,
  rowsPending = false,
  scoringType,
  leagueSize = DEFAULT_LEAGUE_SIZE,
  rosterSlots = DEFAULT_ROSTER_SLOTS,
  minGoalieGames = DEFAULT_MIN_GOALIE_GAMES,
  syncedLeagueName = null,
  availableFilter = false,
  availableOnly: availableOnlyInput = false,
  onAvailableOnlyChange,
  rosteredPlayerIds = null,
  toolbarActions,
  status,
}: HotPlayersTableProps) {
  // Angular's `model`s: the caller's value, until this table sets its own and says so.
  const [statWeights, setOwnStatWeights] = useLinkedState(
    [statWeightsInput],
    () => statWeightsInput,
  );
  const [decimalSettings, setOwnDecimalSettings] = useLinkedState(
    [decimalSettingsInput],
    () => decimalSettingsInput,
  );
  const [availableOnly, setOwnAvailableOnly] = useLinkedState(
    [availableOnlyInput],
    () => availableOnlyInput,
  );
  const setStatWeights = useCallback(
    (weights: Record<ScoringStatKey, number>) => {
      setOwnStatWeights(weights);
      onStatWeightsChange?.(weights);
    },
    [setOwnStatWeights, onStatWeightsChange],
  );
  const setDecimalSettings = useCallback(
    (settings: Record<DecimalStatKey, number>) => {
      setOwnDecimalSettings(settings);
      onDecimalSettingsChange?.(settings);
    },
    [setOwnDecimalSettings, onDecimalSettingsChange],
  );
  const toggleAvailableOnly = () => {
    setOwnAvailableOnly(!availableOnly);
    onAvailableOnlyChange?.(!availableOnly);
  };

  const [sortColumn, setSortColumn] = useState<SortColumn>('summary');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [positionFilter, setPositionFilterState] = useState<PositionFilterValue>('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  /** The players ticked in the search box's list, which the table then shows alone. */
  const [pickedPlayerIds, setPickedPlayerIds] = useState<readonly number[]>([]);

  /** What the columns are narrowed by: the position filter, or failing that the kind picked. */
  const columnFilter = useMemo(
    () => activeColumnRules.columnFilter(positionFilter, pickedPlayerIds, players),
    [positionFilter, pickedPlayerIds, players],
  );

  /**
   * The columns can leave with a pick as they can with the position filter, and take the sorted
   * column with them: the same fall back to the ranking, for the same reason. Angular's effect,
   * run as the column filter changes and before the rows are drawn.
   */
  const [sortCheckedFor, setSortCheckedFor] = useState(columnFilter);
  let shownSortColumn = sortColumn;
  let shownSortDirection = sortDirection;
  if (sortCheckedFor !== columnFilter) {
    setSortCheckedFor(columnFilter);
    if (!activeColumnRules.showsSortColumn(sortColumn, activeColumns, columnFilter)) {
      shownSortColumn = 'summary';
      shownSortDirection = defaultSortDirection('summary');
      setSortColumn(shownSortColumn);
      setSortDirection(shownSortDirection);
    }
  }

  const filteredActiveColumns = useMemo(
    () => activeColumnRules.filterAndSortActiveColumns(activeColumns, columnFilter),
    [activeColumns, columnFilter],
  );

  /**
   * Narrowing to a position can take the sorted column off the screen with it: a leaderboard of
   * left wings has no goalie columns to sort by. Rather than leave the rows in an order nothing
   * on screen explains, the sort falls back to the ranking.
   */
  const setPositionFilter = (filter: PositionFilterValue) => {
    setPositionFilterState(filter);
    if (activeColumnRules.showsSortColumn(shownSortColumn, activeColumns, filter)) {
      return;
    }
    setSortColumn('summary');
    setSortDirection(defaultSortDirection('summary'));
  };

  const onSort = (column: SortColumn) => {
    if (shownSortColumn === column) {
      setSortDirection(shownSortDirection === 'desc' ? 'asc' : 'desc');
    } else {
      setSortColumn(column);
      setSortDirection(defaultSortDirection(column));
    }
  };

  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  /** Whether the name column draws headshots at all: not while no player has a picture. */
  const showHeadshots = useMemo(() => hasHeadshots(players), [players]);
  /** The phone's short form of each name on the board, as the projection editor has it. */
  const shortNameMap = useMemo(() => shortNames(hotPlayers.map((p) => p.name)), [hotPlayers]);
  const availableTeams = useMemo(() => ranking.availableTeams(hotPlayers), [hotPlayers]);

  /**
   * Nothing came back for the whole season, as opposed to nothing surviving the filters. A season
   * that hasn't been played yet is on the dropdown, so this is a normal answer rather than a
   * failure, and telling the user to widen their range would be advice that cannot help.
   */
  const seasonNotPlayed = hotPlayers.length === 0;

  const qualifying = useMemo(
    () => ranking.qualifying(hotPlayers, perGame, minGames),
    [hotPlayers, perGame, minGames],
  );
  const scaledProjections = useMemo(
    () => ranking.scaledProjections(qualifying, perGame),
    [qualifying, perGame],
  );
  const rankedPlayers = useMemo(
    () =>
      ranking.rank(qualifying, scaledProjections, {
        statWeights,
        activeColumns,
        scoringType,
        leagueSize,
        rosterSlots,
        minGoalieGames,
      }),
    [
      qualifying,
      scaledProjections,
      statWeights,
      activeColumns,
      scoringType,
      leagueSize,
      rosterSlots,
      minGoalieGames,
    ],
  );
  const sortedPlayers = useMemo(
    () => ranking.sort(rankedPlayers, shownSortColumn, shownSortDirection, scoringType),
    [rankedPlayers, shownSortColumn, shownSortDirection, scoringType],
  );
  const availablePlayers = useMemo(
    () => ranking.available(sortedPlayers, rosteredPlayerIds),
    [sortedPlayers, rosteredPlayerIds],
  );
  const filteredPlayers = useMemo(
    () =>
      ranking.filter(availablePlayers, {
        position: positionFilter,
        team: teamFilter,
        term: searchTerm,
        picked: pickedPlayerIds,
        players: playerMap,
      }),
    [availablePlayers, positionFilter, teamFilter, searchTerm, pickedPlayerIds, playerMap],
  );
  const matchingCount = filteredPlayers.length;
  /** Everyone on the leaderboard, which is who the search box offers to tick. */
  const pickablePlayers = useMemo(() => ranking.pickable(availablePlayers), [availablePlayers]);

  // Angular's `linkedSignal`: back to the first page whenever what the rows are drawn from moves.
  const [visibleCount, setVisibleCount] = useLinkedState(
    [
      searchTerm,
      pickedPlayerIds,
      positionFilter,
      teamFilter,
      shownSortColumn,
      shownSortDirection,
      perGame,
      rosteredPlayerIds,
    ],
    () => PLAYERS_PER_PAGE,
  );
  const visiblePlayers = useMemo(
    () => filteredPlayers.slice(0, visibleCount),
    [filteredPlayers, visibleCount],
  );
  const hasMore = visibleCount < matchingCount;

  /** How every row reads its cells: the same for each row, and for every order they come in. */
  const rowView = useMemo<RowView>(
    () => ({
      utility: [...filteredActiveColumns.utility].map((key) => ({
        key,
        className: cx(`col-${key} stat-cell`),
        decimals: ranking.decimalsFor(key, decimalSettings, perGame),
        toi: ranking.isToi(key),
      })),
      scoring: [...filteredActiveColumns.scoring].map((key) => ({
        key,
        className: cx('stat-cell'),
        decimals: ranking.decimalsFor(key, decimalSettings, perGame),
        toi: false,
      })),
      scoringType,
      showHeadshots,
    }),
    [filteredActiveColumns, decimalSettings, perGame, scoringType, showHeadshots],
  );

  // Angular's `appPinnedTableHeader` and `appTableScroll`, on the one wrapper.
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  usePinnedTableHeader(wrapper);
  useTableScroll(wrapper, 'Leaderboard');

  return (
    <app-hot-players-table className={styles['host']}>
      <section className={cx('table-section')} aria-label="Leaderboard">
        <div className={cx('table-header')}>
          <div className={cx('table-controls')}>
            {/* The league the board is scored by. Its scoring, size and stats come from the sync
                and nowhere else, so this is the league's name and the way back into the sync
                dialog. */}
            <div className={cx('league-controls')}>{toolbarActions}</div>

            <div className={cx('filter-controls')}>
              <PlayerPicker
                className={cx('search-control')}
                inputId="hot-player-search"
                showLabel={true}
                players={pickablePlayers}
                term={searchTerm}
                onTermChange={setSearchTerm}
                picked={pickedPlayerIds}
                onPickedChange={setPickedPlayerIds}
              />
              <PositionFilter value={positionFilter} onValueChange={setPositionFilter} />
              {availableTeams.length ? (
                <TeamFilter
                  teams={availableTeams}
                  value={teamFilter}
                  onValueChange={setTeamFilter}
                />
              ) : null}
              {/* Offered once a league is synced, since only a league says who is taken. */}
              {availableFilter ? (
                <Tooltip text={'Hide players on a roster in ' + String(syncedLeagueName)}>
                  <div className={cx('available-only')}>
                    <ToggleSwitch
                      ariaLabel="Available players only"
                      on={availableOnly}
                      onToggled={toggleAvailableOnly}
                    />
                    <span className={cx('available-only-label')} aria-hidden="true">
                      Available only
                    </span>
                  </div>
                </Tooltip>
              ) : null}
            </div>
          </div>
        </div>

        {/* While the rows are loading, or failed to, the page's status stands in for them. The
            toolbar above stays, and so does this component, because it holds the filters. */}
        {rowsPending ? (
          status
        ) : (
          <>
            {!seasonNotPlayed ? (
              <div className="table-scroll">
                <div className={cx('table-wrapper')} ref={setWrapper}>
                  <table>
                    <ProjectionsTableHeader
                      activeColumns={filteredActiveColumns}
                      scoringType={scoringType}
                      statWeights={statWeights}
                      onStatWeightsChange={setStatWeights}
                      decimalSettings={decimalSettings}
                      onDecimalSettingsChange={setDecimalSettings}
                      lockedBy={syncedLeagueName}
                      sortColumn={shownSortColumn}
                      sortDirection={shownSortDirection}
                      gamesPlayedScope="the selected game range"
                      onSort={onSort}
                    />
                    <tbody>
                      {visiblePlayers.map((ranked, index) => (
                        <HotRow
                          key={ranked.projection.playerId}
                          ranked={ranked}
                          rank={index + 1}
                          player={playerMap.get(ranked.projection.playerId)}
                          shortName={shortNameMap.get(ranked.hot.name) ?? null}
                          view={rowView}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {seasonNotPlayed ? (
              <p className={cx('table-empty')}>
                No games have been played in the {seasonLabel} season yet.
              </p>
            ) : (
              <BoardFooter
                shown={visiblePlayers.length}
                matching={matchingCount}
                hasMore={hasMore}
                onShowMore={() => setVisibleCount(visibleCount + PLAYERS_PER_PAGE)}
              />
            )}
          </>
        )}
      </section>
    </app-hot-players-table>
  );
}

interface BoardFooterProps {
  readonly shown: number;
  readonly matching: number;
  readonly hasMore: boolean;
  readonly onShowMore: () => void;
}

/** Under a board that has been played: how many rows show, or that the filters left none. */
function BoardFooter({ shown, matching, hasMore, onShowMore }: BoardFooterProps) {
  if (matching === 0) {
    return (
      <p className={cx('table-empty')}>
        No players match. Try a wider range, a lower minimum, or another filter.
      </p>
    );
  }
  return (
    <div className={cx('table-footer')}>
      <span className={cx('result-count')}>
        Showing {shown} of {matching}
      </span>
      {hasMore ? (
        <button type="button" className="btn btn-primary" onClick={onShowMore}>
          Show more
        </button>
      ) : null}
    </div>
  );
}

/** A utility stat that applies: time on ice as a clock, anything else as Angular's `number`. */
function utilityValue(ranked: RankedPlayer, col: StatColumnView): string | null {
  const value = ranking.statValue(ranked, col.key);
  return col.toi ? formatToi(value) : decimalNumber(value, col.decimals);
}

/** One stat column, as each row draws it. */
interface StatColumnView {
  readonly key: StatKey;
  readonly className: string;
  /** The `digitsInfo` Angular's `number` pipe is given for the column. */
  readonly decimals: string;
  /** Time on ice, which reads as a clock rather than a count. */
  readonly toi: boolean;
}

/** What every row is drawn with: one object while the columns and the scoring stay put. */
interface RowView {
  readonly utility: readonly StatColumnView[];
  readonly scoring: readonly StatColumnView[];
  readonly scoringType: ScoringType;
  readonly showHeadshots: boolean;
}

interface HotRowProps {
  readonly ranked: RankedPlayer;
  readonly rank: number;
  readonly player: Player | undefined;
  readonly shortName: string | null;
  readonly view: RowView;
}

/**
 * A leaderboard row. A new sort renumbers the rows but changes nothing else in them, so the cells
 * are their own memoised part and only the rank is drawn again, as Angular moves a row's view and
 * leaves its pure pipes' answers be.
 */
const HotRow = memo(function HotRow({ ranked, rank, player, shortName, view }: HotRowProps) {
  return (
    <tr className={cx('hot-row', !ranked.qualified && 'hot-row--unqualified')}>
      <td className={cx('col-rank')}>{rank}</td>
      <HotRowCells ranked={ranked} player={player} shortName={shortName} view={view} />
    </tr>
  );
});

type HotRowCellsProps = Omit<HotRowProps, 'rank'>;

const HotRowCells = memo(function HotRowCells({
  ranked,
  player,
  shortName,
  view,
}: HotRowCellsProps) {
  const name = ranked.hot.name;
  return (
    <>
      <td className={cx('col-name player-name')}>
        <div className={cx('player-name-content')}>
          {/* The crest leads the row, as the Streamer Planner's does, so the eye reads club then
              name on one line. It is the club's only mention in the row, so it carries the name. */}
          {ranked.hot.teamAbbrev ? (
            <TeamLogo
              className={cx('player-team')}
              team={ranked.hot.teamAbbrev}
              alt={ranked.hot.teamAbbrev}
            />
          ) : null}
          {view.showHeadshots ? (
            <PlayerHeadshot className={cx('player-headshot')} src={player?.headshot} name={name} />
          ) : null}
          {/* Laid out as the projection editor's name cell is: see player-row.html. */}
          <div className="player-identity">
            <span
              className={
                shortName ? 'player-name-text player-name-text--short' : 'player-name-text'
              }
            >
              <span className="player-name-full">{name}</span>
              {shortName ? (
                <span className="player-name-short" aria-hidden="true">
                  {shortName}
                </span>
              ) : null}
            </span>
            <div className="player-meta">
              <PositionChips positions={ranking.positions(ranked, player)} />
              {!ranked.qualified ? (
                <Tooltip text="Below the league's goalie minimum, so ranked last">
                  <span className={cx('below-min-games')}>Below league minimum</span>
                </Tooltip>
              ) : null}
            </div>
          </div>
        </div>
      </td>
      {view.utility.map((col) => (
        <td key={col.key} className={col.className}>
          {ranking.isApplicable(ranked, col.key, player) ? (
            utilityValue(ranked, col)
          ) : (
            <span className={cx('stat-placeholder')}>{NOT_APPLICABLE}</span>
          )}
        </td>
      ))}
      {view.scoring.map((col) => (
        <td key={col.key} className={col.className}>
          {ranking.isApplicable(ranked, col.key, player) ? (
            decimalNumber(ranking.statValue(ranked, col.key), col.decimals)
          ) : (
            <span className={cx('stat-placeholder')}>{NOT_APPLICABLE}</span>
          )}
        </td>
      ))}
      <td className={cx('fan-pts-col')}>
        {decimalNumber(ranking.summaryValue(ranked, view.scoringType), '1.0-2')}
      </td>
    </>
  );
});
