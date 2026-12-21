import {
  hashKey,
  type QueryKey,
  skipToken,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { EspnSync } from '../../../src/app/api/models/espn-sync';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import type { SplitSeason } from '../../../src/app/api/models/split-season';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_SCORING_COLUMNS,
  DEFAULT_STAT_WEIGHTS,
  DEFAULT_UTILITY_COLUMNS,
  FULL_SEASON_GAMES,
} from '../../../src/app/draft-projection/projection-defaults';
import type { Player } from '../../../src/app/models/player.model';
import type { ActiveColumns, ScoringType } from '../../../src/app/models/projection.model';
import type { ScoringStatKey, SkaterUtilityStatKey } from '../../../src/app/models/stat-key.model';
import { WhosHotSettingsStorage } from '../../../src/app/services/whos-hot-settings';
import {
  type GameSpan,
  type HotPlayer,
  type RosterLeague,
  withPlayersYetToPlay,
} from '../../../src/app/services/whos-hot-splits';
import {
  BEFORE_FIRST_GAME,
  FIRST_GAME,
  FREE_PRESET,
  gamesIn,
  lastGamesRange,
  type SeasonSpan,
  seasonSpanRange,
} from '../../../src/app/whos-hot/game-range-selector/game-range';
import { SEASONS, seasonLabelOf } from '../../../src/app/whos-hot/season.model';
import { entitlements, features } from '../../app-services';
import { returnedTo } from '../../leagues/connect-return';
import { getPlayers } from '../../projections/projection-api';
import { authGuard, whosHotEnabledGuard } from '../../session/guards';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Icon } from '../../shared/icon/icon';
import { LeagueImportButton } from '../../shared/league-import-button/league-import-button';
import {
  type DisconnectCause,
  type EspnSyncResult,
  LeagueSync,
  type YahooSyncResult,
} from '../../shared/league-sync/league-sync';
import { LeagueSyncDialog } from '../../shared/league-sync/league-sync-dialog';
import { routerUrl } from '../../shared/link/router-href';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import { useValue } from '../../store';
import type { Route } from './+types/whos-hot';
import { GameRangeSelector } from './game-range-selector/game-range-selector';
import { HotPlayersTable } from './hot-players-table/hot-players-table';
import { rosteredPlayerIds, splitSeasons, splits, whosHotKeys } from './whos-hot-api';
import styles from './whos-hot.module.css';

const cx = moduleClasses(styles);

/**
 * Angular's route guards for `/whos-hot`, in its order (`whosHotEnabledGuard`, then `authGuard`),
 * before the page's chunk loads (`session/guards.ts`).
 */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  whosHotEnabledGuard();
  return authGuard(request);
}

/**
 * How long the game range has to hold still before it is worth a request. Long enough that a
 * drag resolves to a single fetch, short enough that letting go feels immediate.
 */
const SPAN_SETTLE_MS = 250;

const settingsStore = new WhosHotSettingsStorage();

/** What a resource Angular's page made gives while it has nothing: its `defaultValue`. */
const NO_PLAYERS: Player[] = [];
const NO_HOT_PLAYERS: HotPlayer[] = [];

function isSameSpan(a: GameSpan | undefined, b: GameSpan | undefined): boolean {
  return (
    a?.season === b?.season &&
    a?.fromGame === b?.fromGame &&
    a?.toGame === b?.toGame &&
    a?.lastGames === b?.lastGames
  );
}

/** The four signals Angular's page keeps the game range in. */
interface Range {
  readonly lastGames: number | null;
  readonly seasonSpan: SeasonSpan | null;
  readonly fromGame: number;
  readonly toGame: number;
}

/** What each of Angular's range effects read the last time it ran, so it runs again on a change. */
interface Watched {
  readonly entitlement?: readonly [settled: boolean, premium: boolean];
  readonly progress?: SplitSeason | null;
  readonly lastGamesOn?: readonly [lastGames: number | null, latest: number | null];
  readonly seasonSpanOn?: readonly [seasonSpan: SeasonSpan | null, length: number | null];
  /** Angular's `rangeCheckedFor`: the season the range was last checked against. */
  readonly checkedFor?: number;
}

interface RangeState {
  readonly range: Range;
  readonly watched: Watched;
}

/** What the range effects read that the range does not hold. */
interface RangeInputs {
  readonly entitlementSettled: boolean;
  readonly premium: boolean;
  readonly progress: SplitSeason | undefined;
  readonly latestGame: number | null;
  readonly scheduleLength: number | null;
}

function changed(before: readonly unknown[] | undefined, now: readonly unknown[]): boolean {
  return before === undefined || before.some((value, index) => !Object.is(value, now[index]));
}

/** The last 5, with the season pill let go: the rail follows it from the effects below. */
function fallBackToFreeRange(range: Range): Range {
  return { ...range, seasonSpan: null, lastGames: FREE_PRESET.lastGames };
}

/**
 * The first game an explicit range or a season pill asks about, in a season of this length.
 * Worked out here rather than read off the rail, which may not have been redrawn for this
 * season yet: a pill is drawn against it, and a range past its end is pulled back inside.
 */
function rangeStartIn(range: Range, scheduleLength: number): number {
  const from = range.seasonSpan
    ? seasonSpanRange(range.seasonSpan, scheduleLength).from
    : Math.min(range.fromGame, scheduleLength);
  return Math.max(FIRST_GAME, from);
}

/**
 * Angular's five range effects, run in its order, each when what it read last time has changed,
 * until none has anything left to do: its effects run before the page's template is checked, so
 * this runs while rendering and nothing is ever drawn from a range they were about to change.
 * Returns `state` itself when nothing changed. Each effect's comment in Angular's page says why
 * it exists; they are repeated here only in short.
 */
function followRangeEffects(state: RangeState, inputs: RangeInputs): RangeState {
  let { range, watched } = state;
  for (let pass = 0; pass < 10; pass++) {
    const before = { range, watched };

    // A range outlives the subscription that bought it: put a lapsed account back on the free one.
    const entitlement = [inputs.entitlementSettled, inputs.premium] as const;
    if (changed(watched.entitlement, entitlement)) {
      watched = { ...watched, entitlement };
      if (inputs.entitlementSettled && !inputs.premium) {
        range = fallBackToFreeRange(range);
      }
    }

    // Game numbers only mean a stretch of the season they were picked in: checked when the season
    // under the range changes, never as the range moves within one.
    const progress = inputs.progress ?? null;
    if (watched.progress === undefined || !Object.is(watched.progress, progress)) {
      watched = { ...watched, progress };
      if (progress) {
        if (
          progress.gamesPlayed > 0 &&
          range.lastGames === null &&
          rangeStartIn(range, progress.scheduleGames) > progress.gamesPlayed
        ) {
          range = fallBackToFreeRange(range);
        }
        watched = { ...watched, checkedFor: progress.season };
      }
    }

    // "The last N" falls back from the latest game the season has reached.
    const lastGamesOn = [range.lastGames, inputs.latestGame] as const;
    if (changed(watched.lastGamesOn, lastGamesOn)) {
      watched = { ...watched, lastGamesOn };
      if (range.lastGames !== null && inputs.latestGame !== null) {
        const { from, to } = lastGamesRange(inputs.latestGame, range.lastGames);
        range = { ...range, fromGame: from, toGame: to };
      }
    }

    // A season pill is drawn against the season shown.
    const seasonSpanOn = [range.seasonSpan, inputs.scheduleLength] as const;
    if (changed(watched.seasonSpanOn, seasonSpanOn)) {
      watched = { ...watched, seasonSpanOn };
      if (range.seasonSpan !== null && inputs.scheduleLength !== null) {
        const { from, to } = seasonSpanRange(range.seasonSpan, inputs.scheduleLength);
        range = { ...range, fromGame: from, toGame: to };
      }
    }

    // A range kept from an 84-game season must not point past the end of an 82-game one.
    const length = inputs.scheduleLength;
    if (length !== null) {
      if (range.toGame > length) {
        range = { ...range, toGame: length };
      }
      if (range.fromGame > length) {
        range = { ...range, fromGame: length };
      }
    }

    if (before.range === range && before.watched === watched) {
      break;
    }
  }
  return range === state.range && watched === state.watched ? state : { range, watched };
}

/**
 * A query's error as Angular's resource reports one: kept while a retry of the same request is
 * under way, as `reload()` keeps the failed answer until the new one lands, where TanStack clears
 * it the moment a query with no data starts fetching again. Gone with an answer, or once something
 * else is asked for, as a resource's is when its params change.
 */
function useHeldError(query: UseQueryResult<unknown>, queryKey: QueryKey): unknown {
  const hash = hashKey(queryKey);
  const [held, setHeld] = useState<{ readonly hash: string; readonly error: unknown } | null>(null);
  if (query.error) {
    if (held?.hash !== hash || held.error !== query.error) {
      setHeld({ hash, error: query.error });
    }
    return query.error;
  }
  if (!query.isFetching) {
    if (held) {
      setHeld(null);
    }
    return null;
  }
  return held?.hash === hash ? held.error : null;
}

/**
 * Angular's `settledSpan`: the first span the page can ask about is taken the moment it appears,
 * and each one after it only once it has held still for {@link SPAN_SETTLE_MS}, compared by
 * value, so a drag spends one request on the range it lands on and none at all when it ends where
 * it began. Its comment in Angular's page says why.
 */
function useSettledSpan(span: GameSpan | undefined): GameSpan | undefined {
  const [settled, setSettled] = useState<{ readonly span: GameSpan | undefined }>({
    span: undefined,
  });
  const [tookFirst, setTookFirst] = useState(false);
  if (!tookFirst && span !== undefined) {
    setTookFirst(true);
    setSettled({ span });
  }
  const key = span === undefined ? undefined : JSON.stringify(span);
  const latest = useRef(span);
  useLayoutEffect(() => {
    latest.current = span;
  });
  useEffect(() => {
    if (!tookFirst) {
      return undefined;
    }
    const timer = setTimeout(() => {
      const next = latest.current;
      setSettled((now) => (isSameSpan(now.span, next) ? now : { span: next }));
    }, SPAN_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [key, tookFirst]);
  return settled.span;
}

/**
 * Who's hot (`/whos-hot`): Angular's `WhosHotComponent`, whose comment says what the page is —
 * which players actually produced best over a stretch of the schedule, ranked the way the user's
 * league scores them — and why nothing is drawn until a league is synced.
 */
export default function WhosHot() {
  const location = useLocation();
  const [stored] = useState(() => settingsStore.load());
  const entitlement = useValue(entitlements.snapshot);
  const availableFilterServed = useValue(features.snapshot).flags.whosHotAvailableFilter;

  /** Angular's `seasonsResource`: every season the server can measure, read on each visit. */
  const seasonsQuery = useQuery({
    queryKey: whosHotKeys.seasons,
    queryFn: ({ signal }) => splitSeasons(signal),
    gcTime: 0,
  });

  /** The season the visitor picked, or null to follow the server. */
  const [chosenSeason, setChosenSeason] = useState<number | null>(stored?.season ?? null);
  const seasonList = seasonsQuery.data;
  const season: number | undefined =
    chosenSeason ?? (seasonList ? (seasonList.defaultSeason ?? SEASONS[0].startYear) : undefined);
  const seasonLabel = season === undefined ? '' : seasonLabelOf(season);
  const seasonProgress = seasonList?.seasons.find((listed) => listed.season === season);
  /** The selected season's own length, once the server has said what it is. */
  const scheduleLength = seasonProgress?.scheduleGames ?? null;
  /** The furthest any team has got in the selected season; see Angular's `latestGame`. */
  const latestGame = seasonProgress
    ? seasonProgress.gamesPlayed || seasonProgress.scheduleGames
    : null;

  const [rangeState, setRangeState] = useState<RangeState>(() => ({
    range: {
      lastGames: stored ? (stored.lastGames ?? null) : FREE_PRESET.lastGames,
      seasonSpan: stored?.seasonSpan ?? null,
      fromGame: stored?.fromGame ?? 1,
      toGame: stored?.toGame ?? 1,
    },
    watched: {},
  }));
  const loadState = entitlement.loadState;
  const followed = followRangeEffects(rangeState, {
    entitlementSettled: loadState === 'loaded' || loadState === 'error',
    premium: entitlement.premium,
    progress: seasonProgress,
    latestGame,
    scheduleLength,
  });
  if (followed !== rangeState) {
    setRangeState(followed);
  }
  const { lastGames, seasonSpan, fromGame, toGame } = followed.range;
  const rangeCheckedFor = followed.watched.checkedFor;
  // A model set to the value it holds tells no one, in Angular: nor does this re-render.
  const setRange = (change: Partial<Range>) =>
    setRangeState((now) =>
      (Object.keys(change) as (keyof Range)[]).every((key) =>
        Object.is(now.range[key], change[key]),
      )
        ? now
        : { ...now, range: { ...now.range, ...change } },
    );

  const [perGame, setPerGame] = useState(stored?.perGame ?? false);
  const [minGames, setMinGames] = useState(stored?.minGames ?? 1);

  /**
   * The minimum the leaderboard is actually filtered by: the one typed, held to the range it is
   * applied to. Angular's `appliedMinGames` says why the box keeps showing the one typed.
   */
  const appliedMinGames = Math.min(minGames, Math.max(1, gamesIn(fromGame, toGame)));

  /** Whether the board also lists the players the range has no game for; see Angular's page. */
  const includesPlayersYetToPlay =
    fromGame === BEFORE_FIRST_GAME && (seasonProgress?.gamesPlayed ?? 0) > 0;

  const [scoringType, setScoringType] = useState<ScoringType>(stored?.scoringType ?? 'points');
  const [statWeights, setStatWeights] = useState<Record<ScoringStatKey, number>>(
    stored?.statWeights ?? DEFAULT_STAT_WEIGHTS,
  );
  const [activeScoringColumns, setActiveScoringColumns] = useState(
    () => new Set<ScoringStatKey>(stored?.activeScoringColumns ?? DEFAULT_SCORING_COLUMNS),
  );
  const [activeUtilityColumns, setActiveUtilityColumns] = useState(
    () => new Set<SkaterUtilityStatKey>(stored?.activeUtilityColumns ?? DEFAULT_UTILITY_COLUMNS),
  );
  const [leagueSize, setLeagueSize] = useState(stored?.leagueSize ?? DEFAULT_LEAGUE_SIZE);
  const [rosterSlots, setRosterSlots] = useState<RosterSlots>(
    stored?.rosterSlots ?? DEFAULT_ROSTER_SLOTS,
  );
  const [yahooSync, setYahooSync] = useState<YahooSync | null>(stored?.yahooSync ?? null);
  const [espnSync, setEspnSync] = useState<EspnSync | null>(stored?.espnSync ?? null);
  /** Kept past an import from elsewhere, so returning to ESPN doesn't ask for the id again. */
  const [lastEspnLeagueId, setLastEspnLeagueId] = useState<string | null>(
    stored?.lastEspnLeagueId ?? null,
  );
  /**
   * The import dialog, open from the start when this page is where a Yahoo connect started in it
   * comes back to: the consent reloads the page, and the dialog is where the user was left.
   */
  const [backFromYahoo] = useState(() =>
    returnedTo(
      routerUrl(new URL(location.pathname + location.search, 'http://router.url'), location.hash),
    ),
  );
  const [showSyncDialog, setShowSyncDialog] = useState(backFromYahoo);

  /** The league these settings came from, whichever platform it was. */
  const syncedLeagueName = yahooSync?.leagueName ?? espnSync?.leagueName ?? null;

  /** The synced league as the rostered-players endpoint names it, whichever platform it is on. */
  const rosterLeague = useMemo<RosterLeague | null>(() => {
    if (yahooSync) {
      return { platform: 'YAHOO', leagueId: yahooSync.leagueKey };
    }
    return espnSync ? { platform: 'ESPN', leagueId: espnSync.leagueId } : null;
  }, [yahooSync, espnSync]);

  /** Only the players nobody in the synced league holds; see `canShowAvailableOnly`. */
  const [availableOnly, setAvailableOnly] = useState(stored?.availableOnly ?? false);

  /**
   * Whether the board offers to hide the league's rostered players: where this environment serves
   * it, and once there is a league to ask.
   */
  const canShowAvailableOnly = availableFilterServed && rosterLeague !== null;
  const filtersAvailable = canShowAvailableOnly && availableOnly;

  /**
   * Angular's `rosteredResource`: who the league's teams hold, asked only while the switch is on,
   * and asked again on each sync, as Angular's resource is handed a new league each time one lands.
   */
  const rosteredLeague = filtersAvailable ? rosterLeague : null;
  const rosteredKey = whosHotKeys.rostered(
    rosteredLeague,
    yahooSync?.syncedAt ?? espnSync?.syncedAt ?? null,
  );
  const rosteredQuery = useQuery({
    queryKey: rosteredKey,
    queryFn: rosteredLeague ? ({ signal }) => rosteredPlayerIds(rosteredLeague, signal) : skipToken,
    gcTime: 0,
  });

  /** The players to leave off the board, or null while it shows everyone. */
  const rosteredIds =
    filtersAvailable && rosteredQuery.data !== undefined ? rosteredQuery.data : null;

  /** The goalie minimum a category league ranks by, as a share of the range; see Angular's page. */
  const minGoalieGames = Math.ceil(
    (DEFAULT_MIN_GOALIE_GAMES / FULL_SEASON_GAMES) * Math.max(1, gamesIn(fromGame, toGame)),
  );

  /** Whether this account may pick its own range, which Premium buys. */
  const canPickRange = entitlement.premium;

  const activeColumns = useMemo<ActiveColumns>(
    () => ({ scoring: activeScoringColumns, utility: activeUtilityColumns }),
    [activeScoringColumns, activeUtilityColumns],
  );

  /**
   * Nothing to ask until the season, and its length, are known, and the range has been checked
   * against it. The server only measures games, so a range reaching back before the first one
   * asks from the first; the players it has no game for are the page's to add.
   */
  const span = useMemo<GameSpan | undefined>(() => {
    if (
      season === undefined ||
      scheduleLength === null ||
      rangeCheckedFor !== season ||
      syncedLeagueName === null
    ) {
      return undefined;
    }
    return lastGames !== null
      ? { season, lastGames }
      : { season, fromGame: Math.max(FIRST_GAME, fromGame), toGame };
  }, [season, scheduleLength, rangeCheckedFor, syncedLeagueName, lastGames, fromGame, toGame]);
  const settledSpan = useSettledSpan(span);

  /** Angular's `playersResource`: the pool, read on each visit. */
  const playersQuery = useQuery({
    queryKey: whosHotKeys.players,
    queryFn: () => getPlayers(),
    gcTime: 0,
  });

  /** Angular's `splitsResource`: the settled span's measured lines, nothing while there is none. */
  const splitsKey = whosHotKeys.splits(settledSpan);
  const splitsQuery = useQuery({
    queryKey: splitsKey,
    queryFn: settledSpan ? ({ signal }) => splits(settledSpan, signal) : skipToken,
    gcTime: 0,
  });

  const players = playersQuery.data ?? NO_PLAYERS;
  const measured = splitsQuery.data ?? NO_HOT_PLAYERS;
  const hotPlayers = useMemo(
    () => (includesPlayersYetToPlay ? withPlayersYetToPlay(measured, players) : measured),
    [includesPlayersYetToPlay, measured, players],
  );
  // An Angular resource is loading again while it reloads, as a query is fetching.
  const isLoading =
    seasonsQuery.isFetching ||
    playersQuery.isFetching ||
    splitsQuery.isFetching ||
    rosteredQuery.isFetching;
  const seasonsError = useHeldError(seasonsQuery, whosHotKeys.seasons);
  const playersError = useHeldError(playersQuery, whosHotKeys.players);
  const splitsError = useHeldError(splitsQuery, splitsKey);
  const rosteredError = useHeldError(rosteredQuery, rosteredKey);
  const loadFailure: unknown = seasonsError ?? playersError ?? splitsError ?? rosteredError;
  const hasError = !!loadFailure;

  const retry = () => {
    if (seasonsError) {
      void seasonsQuery.refetch();
    }
    if (playersError) {
      void playersQuery.refetch();
    }
    if (splitsError) {
      void splitsQuery.refetch();
    }
    if (rosteredError) {
      void rosteredQuery.refetch();
    }
  };

  // Angular's last effect: everything the page keeps, saved to this browser on every change.
  useEffect(() => {
    settingsStore.save({
      season: chosenSeason,
      fromGame,
      toGame,
      lastGames,
      seasonSpan,
      perGame,
      minGames,
      scoringType,
      statWeights,
      activeScoringColumns,
      activeUtilityColumns,
      leagueSize,
      rosterSlots,
      yahooSync,
      espnSync,
      lastEspnLeagueId,
      availableOnly,
    });
  }, [
    chosenSeason,
    fromGame,
    toGame,
    lastGames,
    seasonSpan,
    perGame,
    minGames,
    scoringType,
    statWeights,
    activeScoringColumns,
    activeUtilityColumns,
    leagueSize,
    rosterSlots,
    yahooSync,
    espnSync,
    lastEspnLeagueId,
    availableOnly,
  ]);

  /**
   * Angular's `[selected]` on each option: the season shown is the one selected, written when it
   * changes. Until a season is known no option is, so the first stays shown.
   */
  const seasonSelect = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => {
    const select = seasonSelect.current;
    if (!select) {
      return;
    }
    for (const option of select.options) {
      option.selected = String(season) === option.value;
    }
  }, [season]);

  /** Only a season that is actually on offer: `Number('')` is 0, which is finite and is not one. */
  const onSeasonChange = (value: string) => {
    const startYear = Number(value);
    if (SEASONS.some((listed) => listed.startYear === startYear)) {
      setChosenSeason(startYear);
    }
  };

  const applyLeagueSettings = (settings: LeagueProjectionSettingsResponse) => {
    setScoringType(settings.scoringType);
    setActiveScoringColumns(new Set(settings.activeScoringColumns as ScoringStatKey[]));
    setActiveUtilityColumns(new Set(settings.activeUtilityColumns as SkaterUtilityStatKey[]));
    if (settings.leagueSize != null) {
      setLeagueSize(settings.leagueSize);
    }
    setRosterSlots(settings.rosterSlots);
    if (settings.statWeights) {
      setStatWeights(settings.statWeights as Record<ScoringStatKey, number>);
    }
  };

  /**
   * A sync that had nothing to report is finished the moment it lands, so the dialog gets out of
   * the way; one that could not map every stat keeps it open, the only place that list is shown.
   */
  const closeSyncDialogUnlessThereIsMoreToSay = (unsupportedStats: string[]) => {
    if (!unsupportedStats.length) {
      setShowSyncDialog(false);
    }
  };

  const applyYahooSettings = (result: YahooSyncResult) => {
    applyLeagueSettings(result.settings);
    setYahooSync({
      leagueName: result.leagueName,
      leagueKey: result.leagueKey,
      syncedAt: new Date().toISOString(),
    });
    // These settings are Yahoo's now, so an ESPN stamp would mislabel them.
    setEspnSync(null);
    closeSyncDialogUnlessThereIsMoreToSay(result.settings.unsupportedStats);
  };

  const applyEspnSettings = (result: EspnSyncResult) => {
    applyLeagueSettings(result.settings);
    setEspnSync({
      // ESPN names the league in its settings response; the user only ever typed the id.
      leagueName: result.leagueName ?? result.leagueId,
      leagueId: result.leagueId,
      syncedAt: new Date().toISOString(),
    });
    setLastEspnLeagueId(result.leagueId);
    // These settings are ESPN's now, so a Yahoo stamp would mislabel them.
    setYahooSync(null);
    closeSyncDialogUnlessThereIsMoreToSay(result.settings.unsupportedStats);
  };

  /**
   * Disconnect league: the page goes back to asking for one. The ESPN league's id stays, so the
   * next import starts from it.
   */
  const disconnectLeague = (cause: DisconnectCause = 'button') => {
    setYahooSync(null);
    setEspnSync(null);
    // A switch to the other platform lets go of the league to sync one there: the dialog stays.
    if (cause === 'button') {
      setShowSyncDialog(false);
    }
  };

  return (
    <app-whos-hot>
      <div className={cx('whos-hot')}>
        <div className={cx('page-header')}>
          <h1>Who&apos;s Hot</h1>

          {/* Beside the title rather than down in the range bar: the season frames every number
              on the page, not just the stretch of games picked below it (Angular's template). */}
          <div className={cx('season-field')}>
            <label className={cx('season-label')} htmlFor="whos-hot-season">
              Season
            </label>
            <select
              ref={seasonSelect}
              id="whos-hot-season"
              className={cx('season-select')}
              onChange={(event) => onSeasonChange(event.currentTarget.value)}
            >
              {SEASONS.map((option) => (
                <option key={option.startYear} value={option.startYear}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* One card, not two: choosing the games, choosing how they are scored and reading the
            result are three steps of the same question (Angular's template says more). */}
        <div className={cx('leaderboard-card')}>
          {/* Nothing to rank by until there is a league, so the card asks for one first. */}
          {!syncedLeagueName ? (
            <div className={cx('league-prompt')}>
              <Icon name="link" size={48} className={cx('league-prompt-icon')} />
              <p className={cx('league-prompt-title')}>Sync your league</p>
              <button
                type="button"
                className={cx('btn btn-primary')}
                onClick={() => setShowSyncDialog(true)}
              >
                Sync league
              </button>
            </div>
          ) : (
            <>
              {/* Drawn once the season's own length is known: 82 games in 2025-26, 84 in 2026-27. */}
              {scheduleLength ? (
                <GameRangeSelector
                  scheduleLength={scheduleLength}
                  latestGame={latestGame ?? scheduleLength}
                  locked={!canPickRange}
                  fromGame={fromGame}
                  onFromGameChange={(game) => setRange({ fromGame: game })}
                  toGame={toGame}
                  onToGameChange={(game) => setRange({ toGame: game })}
                  lastGames={lastGames}
                  onLastGamesChange={(count) => setRange({ lastGames: count })}
                  seasonSpan={seasonSpan}
                  onSeasonSpanChange={(chosen) => setRange({ seasonSpan: chosen })}
                  perGame={perGame}
                  onPerGameChange={setPerGame}
                  minGames={minGames}
                  onMinGamesChange={setMinGames}
                />
              ) : null}

              <HotPlayersTable
                rowsPending={isLoading || hasError}
                hotPlayers={hotPlayers}
                players={players}
                seasonLabel={seasonLabel}
                activeColumns={activeColumns}
                scoringType={scoringType}
                statWeights={statWeights}
                onStatWeightsChange={setStatWeights}
                leagueSize={leagueSize}
                rosterSlots={rosterSlots}
                minGoalieGames={minGoalieGames}
                syncedLeagueName={syncedLeagueName}
                perGame={perGame}
                minGames={appliedMinGames}
                availableFilter={canShowAvailableOnly}
                availableOnly={availableOnly}
                onAvailableOnlyChange={setAvailableOnly}
                rosteredPlayerIds={rosteredIds}
                toolbarActions={
                  // The league the board is scored by, and the way to re-sync, change or
                  // disconnect it.
                  <LeagueImportButton
                    hostAttribute="table-toolbar-actions"
                    yahooSync={yahooSync}
                    espnSync={espnSync}
                    onPressed={() => setShowSyncDialog(true)}
                  />
                }
                status={
                  // In place of the rows, not the table: a new range is a new fetch, and the
                  // table holds the filters and the sort (Angular's template says more).
                  <div table-status="">
                    {hasError ? (
                      <ErrorState
                        title="Couldn't load the leaderboard"
                        error={loadFailure}
                        onRetry={retry}
                      />
                    ) : (
                      <LoadingIndicator />
                    )}
                  </div>
                }
              />
            </>
          )}
        </div>

        {showSyncDialog ? (
          <LeagueSyncDialog onClosed={() => setShowSyncDialog(false)}>
            <LeagueSync
              lastSync={yahooSync}
              openOnYahoo={backFromYahoo}
              lastEspnLeagueId={lastEspnLeagueId}
              lastEspnSyncedAt={espnSync?.syncedAt ?? null}
              lastEspnLeagueName={espnSync?.leagueName ?? null}
              onYahooSynced={applyYahooSettings}
              onEspnSynced={applyEspnSettings}
              onDisconnected={disconnectLeague}
            />
          </LeagueSyncDialog>
        ) : null}
      </div>
    </app-whos-hot>
  );
}
