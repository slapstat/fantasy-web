import { skipToken, useQuery, type UseQueryResult } from '@tanstack/react-query';
import {
  type ChangeEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PlannerWeek } from '../../../src/app/api/models/planner-week';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_SCORING_COLUMNS,
  DEFAULT_STAT_WEIGHTS,
  DEFAULT_UTILITY_COLUMNS,
} from '../../../src/app/draft-projection/projection-defaults';
import { isAllSkaters } from '../../../src/app/models/position.model';
import type { Projection, ScoredProjection } from '../../../src/app/models/projection.model';
import type { ScoringStatKey, SkaterUtilityStatKey } from '../../../src/app/models/stat-key.model';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionRanking, type RankingInput } from '../../../src/app/services/projection-ranking';
import type { FreeAgentWeek } from '../../../src/app/services/streamer-planner-free-agents';
import type { LeagueSettings } from '../../../src/app/shared/league-settings/league-settings';
import {
  addShares,
  categoryColumn,
  dropShare,
  filterByName,
  filterByPositions,
  FREE_AGENT_POSITIONS,
  type FreeAgentPosition,
  type FreeAgentSort,
  type FreeAgentSortKey,
  isRankedOrder,
  type LineColumn,
  nextSort,
  nightsShare,
  NO_LINE,
  PLANNER_POSITIONS,
  projectedStarts,
  RANKED_ORDER,
  type RankedFreeAgent,
  roomShare,
  scaledProjection,
  sortFreeAgents,
  startsProjection,
  teamsByKey as teamsByKeyOf,
  TOP_OPTIONS,
  WEEK_DECIMALS,
  wholeGamesShare,
} from '../../../src/app/streamer-planner/planner-free-agents';
import {
  focusableCategories,
  readFocus,
  scoresIn,
  writeFocus,
} from '../../../src/app/streamer-planner/planner-focus';
import {
  type DropRoom,
  dropRooms,
  dropRoomTip,
  fitsDrop,
  type LineupPosition,
  type NightRoom,
  nightRooms,
  roomLabel,
  roomRuns,
} from '../../../src/app/streamer-planner/planner-lineup';
import {
  isPageSize,
  PAGE_SIZES,
  readPageSize,
  writePageSize,
} from '../../../src/app/streamer-planner/planner-page-size-core';
import {
  lineupStarts,
  LOWEST_FIRST,
  nextRosterSort,
  rosterPlayers as rosterPlayersOf,
  type RosterRow,
  rosterRows,
  type RosterSort,
  type RosterSortKey,
  sortRoster,
} from '../../../src/app/streamer-planner/planner-roster';
import {
  addDays,
  clampStretch,
  dayName,
  earliestStart as earliestStartOf,
  formatDay,
  hockeyNight,
  isIsoDate,
  latestEnd as latestEndOf,
  leadingDays as leadingDatesOf,
  PLANNER_PRESETS,
  type PlannerDay,
  plannerDays,
  type PlannerPreset,
  presetStretch,
  rateTeams,
  sameStretch,
  type Stretch,
  weekdayName,
  weekOf,
} from '../../../src/app/streamer-planner/planner-schedule';
import { session } from '../../app-services';
import { buildFlags } from '../../features/build-flags';
import type { ChosenLeague } from '../../leagues/league-choice';
import { leagueChoice } from '../../leagues/league-choice';
import { authGuard } from '../../session/guards';
import { moduleClasses } from '../../shared/class-names';
import { useHeldError } from '../player-scout/held-error';
import { ErrorState } from '../../shared/error-state/error-state';
import { HelpTip } from '../../shared/help-tip/help-tip';
import { Icon } from '../../shared/icon/icon';
import { LeagueField } from '../../shared/league-field/league-field';
import { LeagueSettingsControls } from '../../shared/league-settings-controls/league-settings-controls';
import { useLinkedState } from '../../shared/linked-state';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import type { Platform } from '../../shared/platform-tabs/platform-tabs';
import { usePlannerLayout } from '../../shared/planner-layout';
import { StatWeightsEditor } from '../../shared/stat-weights-editor/stat-weights-editor';
import { Tooltip, type TooltipHandle } from '../../shared/tooltip/tooltip';
import { YahooMark } from '../../shared/yahoo-mark/yahoo-mark';
import { useYahooLeaguePicker, YahooLeaguePickerProvider } from '../../shared/yahoo-league-picker';
import { useValue } from '../../store';
import type { Route } from './+types/streamer-planner';
import { FreeAgentsTable } from './free-agents-table/free-agents-table';
import { RosterTable } from './roster-table/roster-table';
import {
  type PlannerLeague,
  plannerFreeAgents,
  plannerKeys,
  plannerLeagueSettings,
  plannerMyTeam,
  plannerPoolFreeAgents,
  plannerTeams,
  plannerWeeks,
} from './streamer-planner-api';
// In Angular's `styleUrls` order, which is the order the build writes them in.
import styles from './streamer-planner.module.css';
import daysStyles from './streamer-planner-days.module.css';
import { TeamSchedules } from './team-schedules/team-schedules';

// The page's two stylesheets, in Angular's `styleUrls` order.
const cx = moduleClasses(styles, daysStyles);

/** Angular's guard for `/streamer-planner`: signed in, before the page is drawn. */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return authGuard(request);
}

/** A day before the stretch: its date, and its games once they have been asked for. */
export interface LeadingDay {
  readonly date: string;
  readonly games?: number;
}

/** The three tables, shown one at a time. */
export type PlannerView = 'free-agents' | 'roster' | 'schedules';

/** Where the admins' demo opens: about the share of Yahoo leagues a streamer is found under. */
export const DEMO_MAX_ROSTERED = 50;

/** The league the demo scores by until an admin changes it: the app's defaults, nothing imported. */
export function defaultDemoLeague(): LeagueSettings {
  return {
    scoringType: 'points',
    statWeights: { ...DEFAULT_STAT_WEIGHTS },
    activeScoringColumns: new Set<ScoringStatKey>(DEFAULT_SCORING_COLUMNS),
    activeUtilityColumns: new Set<SkaterUtilityStatKey>(DEFAULT_UTILITY_COLUMNS),
    leagueSize: DEFAULT_LEAGUE_SIZE,
    rosterSlots: DEFAULT_ROSTER_SLOTS,
    minGoalieGames: DEFAULT_MIN_GOALIE_GAMES,
    yahooSync: null,
    espnSync: null,
    lastEspnLeagueId: null,
  };
}

/** A preset with the stretch it names today, for the reader to pick by name. */
export interface PresetOption {
  readonly key: PlannerPreset;
  readonly label: string;
  readonly stretch: Stretch;
}

/**
 * The free agents ranked, and what is needed to score a drop's games for a row once it is shown:
 * each line the list was scored on, in the order scored, and the lines with those games played.
 */
interface RankedWeek {
  readonly rows: RankedFreeAgent[];
  readonly lines: ReadonlyMap<string, Projection>;
  readonly liftedLines: ReadonlyMap<string, Projection>;
  readonly input: Omit<RankingInput, 'projections'>;
  /** The lifts scored so far, kept for the ranking they were scored against. */
  readonly liftedScores: Map<string, number>;
}

/** Why the free agents card has no league to read yet. */
type LeaguePrompt = 'checking' | 'connect' | 'no-leagues' | 'pick-yahoo' | 'enter-espn';

/** The league's scoring the list is ranked by. */
interface Scoring {
  readonly scoringType: LeagueSettings['scoringType'];
  readonly statWeights: Record<ScoringStatKey, number>;
  readonly activeScoringColumns: ReadonlySet<ScoringStatKey>;
}

/** One of a day's open-position runs, as its cell draws it. */
interface DayRun {
  readonly drop: boolean;
  readonly positions: readonly LineupPosition[];
  readonly label: string;
  readonly tip: string | null;
}

/** Angular's `ProjectionRankingService`, which holds nothing between calls. */
const ranking = new ProjectionRanking(new ProjectionCalculation());

/** What a resource Angular's page made gives while it has nothing: no weeks, no teams. */
const NO_WEEKS: readonly PlannerWeek[] = [];
const NO_DAYS: readonly PlannerDay[] = [];

/**
 * A points league's categories to rank by: none, and the same none each time, as Angular's
 * computed, which reads only the scoring type there, never hands on a new one. A new one would
 * turn the list back to its first page whenever a demo's points change.
 */
const NO_FOCUS_OPTIONS: readonly LineColumn[] = [];

/** A slider's value as a whole percent, or null for anything that is not one. */
function wholePercent(value: string): number | null {
  const number = Number(value);
  return value.trim() !== '' && Number.isFinite(number)
    ? Math.min(100, Math.max(0, Math.round(number)))
    : null;
}

function keepOffered(
  picked: ReadonlySet<ScoringStatKey>,
  offered: readonly LineColumn[],
): ReadonlySet<ScoringStatKey> {
  const keys = new Set(offered.map((option) => option.key));
  return new Set([...picked].filter((key) => keys.has(key)));
}

function toggled(picked: ReadonlySet<ScoringStatKey>, key: ScoringStatKey): Set<ScoringStatKey> {
  const next = new Set(picked);
  if (!next.delete(key)) {
    next.add(key);
  }
  return next;
}

/**
 * A resource's value as Angular's `hasValue()` reads it: the answer for what is asked now, none
 * while it is still coming or after it failed.
 */
function valueOf<T>(query: UseQueryResult<T>): T | undefined {
  return query.status === 'success' ? query.data : undefined;
}

/** What Angular's `freeAgentsResource` is asked for: a league's free agents, the demo's pool, or nothing. */
function freeAgentsAskedFor(
  stretch: Stretch | undefined,
  demo: boolean,
  maxRostered: number,
  league: PlannerLeague | null,
): { readonly league: PlannerLeague | null; readonly maxRostered: number | null } | null {
  if (!stretch) {
    return null;
  }
  if (demo) {
    return { league: null, maxRostered };
  }
  return league ? { league, maxRostered: null } : null;
}

/** What the page can say about the user's own team; Angular's `myTeamStatus`. */
function myTeamStatusOf(
  league: PlannerLeague | null,
  error: unknown,
  loading: boolean,
  found: boolean | undefined,
): 'off' | 'loading' | 'error' | 'not-found' | 'ready' {
  if (!league) {
    return 'off';
  }
  if (error) {
    return 'error';
  }
  if (loading) {
    return 'loading';
  }
  return found ? 'ready' : 'not-found';
}

/** The league, as the remembered focus and drops are filed under. */
function leagueKeyOf(demo: boolean, league: PlannerLeague | null): string | null {
  if (demo) {
    return 'DEMO';
  }
  return league ? `${league.platform}:${league.leagueId}` : null;
}

/** "Oct" and "12" apart, so a phone's narrower cell can show the number alone. */
function dayMonth(day: PlannerDay): string {
  return formatDay(day.date).split(' ')[0];
}

function dayOfMonth(day: PlannerDay): string {
  return formatDay(day.date).split(' ')[1];
}

/**
 * Angular's `[value]="x"` on a field drawn after the page itself (`useBoundValue` says why it is
 * not React's `value`): the field is written as it appears, and again whenever `x` changes, and
 * left alone in between. With `onCommit`, Angular's `(change)` too, which React's `onChange` is
 * not: React's is the browser's `input`, sent on every keystroke in a date field and every step of
 * a slider, where Angular's waits for the field to be committed (docs/REACT-MIGRATION.md, "Native
 * listeners where React's differ"). Give the returned ref to an uncontrolled field.
 */
function useBoundField<E extends HTMLInputElement | HTMLSelectElement>(
  value: string,
  onCommit?: (field: E) => void,
): (field: E | null) => (() => void) | undefined {
  const field = useRef<E | null>(null);
  const latest = useRef(value);
  const commit = useRef(onCommit);
  useLayoutEffect(() => {
    commit.current = onCommit;
  });
  useLayoutEffect(() => {
    latest.current = value;
    if (field.current) {
      field.current.value = value;
    }
  }, [value]);
  return useCallback((element: E | null) => {
    field.current = element;
    if (!element) {
      return undefined;
    }
    element.value = latest.current;
    const listener = () => commit.current?.(element);
    element.addEventListener('change', listener);
    return () => {
      element.removeEventListener('change', listener);
      field.current = null;
    };
  }, []);
}

/**
 * The streamer planner (`/streamer-planner`): Angular's `StreamerPlannerComponent`, whose comment
 * says what the page is — every NHL team ranked by how good its schedule is over the nights ahead,
 * and the best players a league has available for them — and why each piece sits where it does.
 * The Yahoo league picker is the page's own, as Angular's `providers: [YahooLeaguePicker]` makes it.
 */
export default function StreamerPlannerRoute() {
  return (
    <YahooLeaguePickerProvider>
      <StreamerPlanner />
    </YahooLeaguePickerProvider>
  );
}

function StreamerPlanner() {
  const picker = useYahooLeaguePicker();
  /** Read once, when the page opens: the nights are counted from this day. */
  const [today] = useState(() => hockeyNight());
  /** Phone or desktop: each keeps its own page size. */
  const layout = usePlannerLayout();

  // At once rather than with the league field, which waits for the schedule: the remembered
  // league's free agents are asked for as soon as the account is known to be connected.
  const { start: startPicker } = picker;
  useEffect(() => startPicker(), [startPicker]);

  // --- The nights -------------------------------------------------------------------------------

  /** Angular's `weeksResource`: the season's weeks, read on each visit. */
  const weeksQuery = useQuery({
    queryKey: plannerKeys.weeks,
    queryFn: () => plannerWeeks(),
    gcTime: 0,
  });
  const weeks = valueOf(weeksQuery)?.weeks ?? NO_WEEKS;

  /** The stretch the reader asked for, or null for the rest of this week. */
  const [chosen, setChosen] = useState<Stretch | null>(null);

  // A new object whenever the weeks or the choice do, as Angular's `computed` makes one: a
  // stretch picked again, even of the same nights, is a new one, and everything that follows it
  // starts again (see "Quirks kept for parity").
  const stretch = useMemo<Stretch | undefined>(() => {
    const wanted = chosen ?? presetStretch('this-week', weeks, today);
    return wanted ? clampStretch(wanted, weeks, today) : undefined;
  }, [chosen, weeks, today]);
  /** Which stretch this is, counted: what Angular's resources start again on. */
  const [stretchAsked] = useLinkedState<number>([stretch], (previous) =>
    previous ? previous.value + 1 : 0,
  );

  /** The presets the season still has a stretch for. */
  const presets = useMemo<readonly PresetOption[]>(
    () =>
      PLANNER_PRESETS.flatMap((preset) => {
        const presetStretchNow = presetStretch(preset.key, weeks, today);
        return presetStretchNow ? [{ ...preset, stretch: presetStretchNow }] : [];
      }),
    [weeks, today],
  );

  /** The preset the stretch on screen is, if it is one. */
  const activePreset = presets.find((preset) => sameStretch(preset.stretch, stretch))?.key ?? null;

  const earliestStart = earliestStartOf(weeks, today);
  const latestEnd = latestEndOf(weeks, stretch?.start ?? today);
  const seasonEnd = weeks[weeks.length - 1]?.end ?? '';

  const applyPreset = (key: PlannerPreset) => {
    const preset = presets.find((candidate) => candidate.key === key);
    if (preset) {
      setChosen(preset.stretch);
    }
  };

  /** The first night, typed or picked; the last follows it if it has to. */
  const setStart = (input: HTMLInputElement) => {
    let shown = stretch;
    if (isIsoDate(input.value) && stretch) {
      const next = { start: input.value, end: stretch.end };
      setChosen(next);
      shown = clampStretch(next, weeks, today);
    }
    // Written back, since a clamped date leaves the box showing what was typed.
    input.value = shown?.start ?? '';
  };

  const setEnd = (input: HTMLInputElement) => {
    let shown = stretch;
    if (isIsoDate(input.value) && stretch) {
      const next = { start: stretch.start, end: input.value };
      setChosen(next);
      shown = clampStretch(next, weeks, today);
    }
    input.value = shown?.end ?? '';
  };

  // --- The teams and the nights -----------------------------------------------------------------

  /** Angular's `teamsResource`: every club's schedule over the stretch. */
  const teamsQuery = useQuery({
    queryKey: [...plannerKeys.teams(stretch), stretchAsked],
    queryFn: stretch ? () => plannerTeams(stretch) : skipToken,
    gcTime: 0,
  });
  const strength = valueOf(teamsQuery);

  /** Every date of the stretch, in order, including one without a game. */
  const days = useMemo(() => (strength ? plannerDays(strength) : NO_DAYS), [strength]);

  /** The nights the reader has left out. A new stretch starts with every night counted. */
  const [excluded, setExcluded] = useLinkedState<ReadonlySet<string>>(
    [stretch],
    () => new Set<string>(),
  );

  /** The nights with games that are counted. */
  const counted = useMemo<ReadonlySet<string>>(
    () =>
      new Set(
        days.filter((day) => day.games > 0 && !excluded.has(day.date)).map((day) => day.date),
      ),
    [days, excluded],
  );

  const everyNightCounted = excluded.size === 0;

  const isCounted = (day: PlannerDay) => !excluded.has(day.date);

  const toggleDay = (day: PlannerDay) => {
    const next = new Set(excluded);
    if (next.has(day.date)) {
      next.delete(day.date);
    } else {
      next.add(day.date);
    }
    setExcluded(next);
  };

  /**
   * A click anywhere in a night's cell counts it in or out, except on the tick box itself, whose
   * own change event already did; a dark night has nothing to count. The parts that open an
   * explanation stop the click before it gets here.
   */
  const toggleDayFromCell = (day: PlannerDay, event: MouseEvent) => {
    if (day.games === 0 || (event.target as Element).closest('.day-tick')) {
      return;
    }
    toggleDay(day);
  };

  /** The teams over the nights counted, best first. */
  const teamRows = useMemo(
    () => rateTeams(strength?.teams ?? [], counted, everyNightCounted),
    [strength, counted, everyNightCounted],
  );

  const noSchedule = valueOf(weeksQuery) !== undefined && weeks.length === 0;

  // An Angular resource is loading again while it reloads, as a query is fetching.
  const loadingSchedule = weeksQuery.isFetching || teamsQuery.isFetching;
  const weeksError = useHeldError(weeksQuery, plannerKeys.weeks);
  const teamsError = useHeldError(teamsQuery, [...plannerKeys.teams(stretch), stretchAsked]);
  const loadFailure: unknown = weeksError ?? teamsError;

  const retry = () => {
    if (weeksError) {
      void weeksQuery.refetch();
    }
    if (teamsError) {
      void teamsQuery.refetch();
    }
  };

  // --- The admins' demo -------------------------------------------------------------------------

  /** Only the admins configured on the server see the demo; Premium does not open it. */
  const isAdmin = useValue(session.snapshot).admin;

  const [demoPicked, setDemoPicked] = useState(false);

  /**
   * The demo: no league is read at all, and the free agents are every player Yahoo rosters in at
   * most the share below of its leagues, ranked by the app's default scoring.
   */
  const demo = isAdmin && demoPicked;

  /** The highest Yahoo percent rostered the demo lists: the slider's value once it is let go. */
  const [maxRostered, setMaxRosteredState] = useState(DEMO_MAX_ROSTERED);

  /** The slider's value while it is being dragged, so the label follows the thumb; null at rest. */
  const [dragged, setDragged] = useState<number | null>(null);

  /** The percent the slider's label reads: the thumb while dragging, else the threshold in force. */
  const rosteredShown = dragged ?? maxRostered;

  const dragMaxRostered = (event: ChangeEvent<HTMLInputElement>) => {
    setDragged(wholePercent(event.target.value));
  };

  /** Let go: one request for the new threshold, not one for every pixel the thumb crossed. */
  const setMaxRostered = (slider: HTMLInputElement) => {
    const percent = wholePercent(slider.value);
    setDragged(null);
    if (percent !== null) {
      setMaxRosteredState(percent);
    }
  };

  /**
   * The league the demo scores by. There is none to read settings from, so an admin sets them
   * here, with the controls a board's toolbar uses.
   */
  const [demoLeague, setDemoLeague] = useState<LeagueSettings>(defaultDemoLeague);

  const setDemoWeights = (statWeights: Record<ScoringStatKey, number>) => {
    setDemoLeague((league) => ({ ...league, statWeights }));
  };

  // --- The league and its free agents -----------------------------------------------------------

  /** Whether ESPN leagues are offered at all, and the league last chosen, read once. */
  const [opening] = useState(() => {
    const espnOffered = buildFlags.espnLeaguesEnabled;
    const remembered = leagueChoice.league.get();
    const onEspn = espnOffered && remembered?.platform === 'ESPN';
    const platform: Platform = onEspn ? 'espn' : 'yahoo';
    return { platform, espnLeague: onEspn ? remembered : null };
  });

  /** Which platform's league the free agents come from: last time's, else Yahoo. */
  const [platform, setPlatform] = useState<Platform>(opening.platform);

  /** The ESPN league ESPN last accepted for the card, kept while the reader looks at Yahoo's. */
  const [espnLeague, setEspnLeague] = useState<ChosenLeague | null>(opening.espnLeague);

  /**
   * The league the free agents are read from: the tab's. Told apart by platform and id alone, as
   * every read keys it, so the name arriving with the Yahoo list does not read the league again.
   */
  const selectedKey = picker.selectedKey;
  const league = useMemo<PlannerLeague | null>(() => {
    if (demo) {
      return null;
    }
    if (platform === 'espn') {
      return espnLeague ? { platform: espnLeague.platform, leagueId: espnLeague.leagueId } : null;
    }
    return selectedKey ? { platform: 'YAHOO', leagueId: selectedKey } : null;
  }, [demo, platform, espnLeague, selectedKey]);

  /**
   * Why there is no league to read free agents from, while there is none: the account is still
   * being asked about, is not connected to Yahoo, lists no league, or has one yet to be picked;
   * or the ESPN card is waiting for an id. Nothing here has gone wrong, and the card says so.
   */
  const leaguePrompt = ((): LeaguePrompt => {
    if (platform === 'espn') {
      return 'enter-espn';
    }
    switch (picker.connected) {
      case null:
        return 'checking';
      case false:
        return 'connect';
      default:
        if (picker.loadingLeagues) {
          return 'checking';
        }
        return picker.leagues.length === 0 ? 'no-leagues' : 'pick-yahoo';
    }
  })();

  const connectingYahoo = picker.connecting;

  /**
   * The table on screen. The free agents are what the page is for, so it always opens on them,
   * with no league picked too, where their card asks for one. Once the reader picks a table it
   * stays, whatever happens to the league.
   */
  const [view, setView] = useState<PlannerView>('free-agents');

  /** The positions the free agents are narrowed to. None is every position, as the page opens. */
  const [positions, setPositions] = useState<ReadonlySet<FreeAgentPosition>>(() => new Set());

  /** One more position, or one fewer: any number can be on at once. */
  const togglePosition = (position: FreeAgentPosition) => {
    const next = new Set(positions);
    if (next.has(position)) {
      next.delete(position);
    } else {
      next.add(position);
    }
    setPositions(next);
  };

  const clearPositions = () => setPositions(new Set());

  /** Every skater position picked, and nothing else: what the "All skaters" shortcut shows. */
  const allSkaters = isAllSkaters([...positions]);

  /** Picks the four skater positions at once; pressed again, goes back to everyone. */
  const toggleAllSkaters = () =>
    setPositions(allSkaters ? new Set() : new Set<FreeAgentPosition>(PLANNER_POSITIONS));

  /** Angular's `settingsResource`: the league's own scoring, size and roster. */
  const settingsKey = plannerKeys.settings(league);
  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: league ? () => plannerLeagueSettings(league) : skipToken,
    gcTime: 0,
  });
  const settings = valueOf(settingsQuery);

  /** Angular's `freeAgentsResource`: the league's free agents, or the demo's pool. */
  const freeAgentsAsked = freeAgentsAskedFor(stretch, demo, maxRostered, league);
  const freeAgentsKey = [
    ...plannerKeys.freeAgents(
      freeAgentsAsked?.league ?? null,
      freeAgentsAsked?.maxRostered ?? null,
      freeAgentsAsked ? stretch : undefined,
    ),
    stretchAsked,
  ];
  const freeAgentsQuery = useQuery({
    queryKey: freeAgentsKey,
    queryFn:
      freeAgentsAsked && stretch
        ? (): Promise<FreeAgentWeek> =>
            freeAgentsAsked.league
              ? plannerFreeAgents(freeAgentsAsked.league, stretch)
              : plannerPoolFreeAgents(stretch, freeAgentsAsked.maxRostered ?? DEMO_MAX_ROSTERED)
        : skipToken,
    gcTime: 0,
  });
  const freeAgentWeek = valueOf(freeAgentsQuery);

  // --- The user's own team ----------------------------------------------------------------------

  /**
   * Angular's `myTeamResource`: the user's own team in the league, with each player's line over
   * the stretch. The nights it has room on follow from it, the league's lineup slots and the club
   * schedules already on the page; the lines are what the roster table scores.
   */
  const myTeamKey = [...plannerKeys.myTeam(league, stretch), stretchAsked];
  const myTeamQuery = useQuery({
    queryKey: myTeamKey,
    queryFn: league && stretch ? () => plannerMyTeam(league, stretch) : skipToken,
    gcTime: 0,
  });
  const myTeam = valueOf(myTeamQuery);

  const freeAgentsError = useHeldError(freeAgentsQuery, freeAgentsKey);
  const settingsError = useHeldError(settingsQuery, settingsKey);
  const myTeamError = useHeldError(myTeamQuery, myTeamKey);

  const loadingFreeAgents =
    freeAgentsQuery.isFetching ||
    settingsQuery.isFetching ||
    // The ranking follows the user's own team when there is one: held until it is in, so the
    // list is not drawn on every night and then redrawn on his.
    myTeamQuery.isFetching;
  const freeAgentsFailure: unknown = freeAgentsError ?? settingsError;

  /** The league's own scoring, or the app's defaults until its settings land; the demo's its own. */
  const scoring = useMemo<Scoring>(() => {
    if (demo) {
      return {
        scoringType: demoLeague.scoringType,
        statWeights: demoLeague.statWeights,
        activeScoringColumns: demoLeague.activeScoringColumns,
      };
    }
    return {
      scoringType: settings?.scoringType ?? 'points',
      statWeights: {
        ...DEFAULT_STAT_WEIGHTS,
        ...((settings?.statWeights ?? {}) as Record<ScoringStatKey, number>),
      },
      // The columns the league actually scores, as its own settings report them. Falling back to
      // the app's defaults would price categories this league does not play.
      activeScoringColumns: new Set(
        (settings?.activeScoringColumns as ScoringStatKey[] | undefined) ?? DEFAULT_SCORING_COLUMNS,
      ),
    };
  }, [demo, demoLeague, settings]);

  const scoringType = scoring.scoringType;

  /** The categories the league scores, in the order its settings list them. */
  const categories = useMemo<readonly ScoringStatKey[]>(
    () => [...scoring.activeScoringColumns],
    [scoring],
  );

  const teamsByKey = useMemo(() => teamsByKeyOf(strength?.teams ?? []), [strength]);

  /**
   * What the page can say about the user's own team: nothing where it is not read, and otherwise
   * whether it is still coming, failed, is not in this league, or is in hand.
   */
  const myTeamStatus = myTeamStatusOf(
    league,
    myTeamError,
    myTeamQuery.isFetching || settingsQuery.isFetching,
    myTeam?.found,
  );

  /** Each game day's room in the user's lineup, or null while there is no team to place. */
  const rooms = useMemo<ReadonlyMap<string, NightRoom> | null>(() => {
    if (myTeamStatus !== 'ready' || !myTeam || !settings?.rosterSlots) {
      return null;
    }
    const dates = days.filter((day) => day.games > 0).map((day) => day.date);
    return nightRooms(myTeam.players, settings.rosterSlots, teamsByKey, dates);
  }, [myTeamStatus, myTeam, settings, days, teamsByKey]);

  /** Whether the free agents are scored only on the nights the user's lineup has room for them. */
  const [fitMyTeam, setFitMyTeam] = useState(true);

  /** The rooms the ranking follows: none when the reader asks for every counted night. */
  const rankingRooms = fitMyTeam ? rooms : null;

  /**
   * Whether the games only a drop makes room for are counted too; Angular's `countDrops` says
   * what that does to the list.
   */
  const [countDrops, setCountDrops] = useState(false);

  const room = (day: PlannerDay): NightRoom | undefined =>
    day.games > 0 ? rooms?.get(day.date) : undefined;

  const retryMyTeam = () => {
    void myTeamQuery.refetch();
  };

  /** The league, as the remembered focus and drops are filed under. */
  const leagueKey = leagueKeyOf(demo, league);

  // --- What a drop would open ----------------------------------------------------------------

  /**
   * Each game day's positions open only once one of the user's players is gone, for each kind of
   * player he could drop. Told apart from the night's own room, since it holds only with that drop.
   */
  const dropRoomsByDate = useMemo<ReadonlyMap<string, DropRoom> | null>(() => {
    if (!rooms || !myTeam || !settings?.rosterSlots) {
      return null;
    }
    return dropRooms(myTeam.players, settings.rosterSlots, teamsByKey, rooms);
  }, [rooms, myTeam, settings, teamsByKey]);

  /** What a drop would open on a game day; nothing where no drop opens anything. */
  const dropRoom = (day: PlannerDay): DropRoom | undefined =>
    day.games > 0 ? dropRoomsByDate?.get(day.date) : undefined;

  /**
   * The day's open positions as its cell shows them: in lineup order, each run green when the
   * lineup has room as it stands and yellow when only a drop opens it. Angular's `roomRuns` says
   * why a run is drawn a chip a position, and why only a yellow one has a tip.
   */
  const dayRuns = (day: PlannerDay): DayRun[] => {
    const opened = dropRoom(day);
    return roomRuns(room(day), opened).map((run) => ({
      drop: run.drop,
      positions: run.positions,
      label: run.positions.join(', '),
      tip: run.drop ? dropRoomTip(opened!, run.positions) : null,
    }));
  };

  /** Whether any day on screen has room as the lineup stands, so the line under them says what green means. */
  const hasOpenRoom = days.some((day) => (room(day)?.fits.size ?? 0) > 0);

  /**
   * Whether a drop opens anything on a night that is counted. Without one, counting a drop's games
   * would change nothing in the list, so the box that does it is not offered. Hidden, not reset.
   */
  const dropOpensCountedNight = days.some(
    (day) => counted.has(day.date) && dropRoom(day) !== undefined,
  );

  /** Whether any day on screen has room only through a drop, so the line under them says what yellow means. */
  const hasDropRoom = days.some((day) => dropRoom(day) !== undefined);

  /**
   * Counted, and only while the ranking follows the room and a counted night has something a drop
   * opens: without either there is nothing to open.
   */
  const dropsCounted = fitMyTeam && dropOpensCountedNight && countDrops;

  // --- The categories the list is ranked by ----------------------------------------------------

  /**
   * The categories a streamer can rank the list by: a category league's own, or only one kind's
   * while the positions picked show only that kind. A points league has none.
   */
  const focusOptions = useMemo<readonly LineColumn[]>(
    () =>
      scoringType === 'category'
        ? focusableCategories(categories, positions).map(categoryColumn)
        : NO_FOCUS_OPTIONS,
    [scoringType, categories, positions],
  );

  /** The categories picked, as remembered for the league until this week is over. */
  const [focusPicked, setFocusPicked] = useLinkedState<ReadonlySet<ScoringStatKey>>(
    [leagueKey],
    () => new Set(leagueKey ? readFocus(leagueKey, today) : []),
  );

  /**
   * The categories the list is ranked by. None is the league's whole set, which is how the page
   * opens. A category not offered is dropped rather than ranked by; picking the positions back
   * brings it back.
   */
  const focus = useMemo(() => keepOffered(focusPicked, focusOptions), [focusPicked, focusOptions]);

  const setFocus = (next: ReadonlySet<ScoringStatKey>) => {
    setFocusPicked(next);
    const week = weekOf(weeks, today);
    // Without the season's weeks there is no end to hold it to: it holds for this visit only.
    if (leagueKey && week) {
      writeFocus(leagueKey, next, week.end, today);
    }
  };

  const toggleFocus = (key: ScoringStatKey) => setFocus(toggled(focus, key));
  const clearFocus = () => setFocus(new Set());

  /** What the engine scores a week's line by: the league's scoring, over the categories picked. */
  const rankingInput = useCallback(
    (focused: ReadonlySet<ScoringStatKey>): Omit<RankingInput, 'projections'> => ({
      scoringType: scoring.scoringType,
      statWeights: scoring.statWeights,
      activeScoringColumns:
        focused.size > 0 ? new Set(focused) : (scoring.activeScoringColumns as Set<ScoringStatKey>),
      leagueSize: DEFAULT_LEAGUE_SIZE,
      rosterSlots: DEFAULT_ROSTER_SLOTS,
      // A goalie streamed for a week has nothing like a season's starts behind him, and the
      // minimum is there to keep a backup off a season table. Applied here it would disqualify
      // every goalie on the page.
      minGoalieGames: 0,
      decimalSettings: WEEK_DECIMALS,
      // Nought is a week with nothing in it, not the pool's average week: Angular's comment says
      // what measuring from the average did.
      zScoreOrigin: 'empty',
    }),
    [scoring],
  );

  const scoreOf = useMemo<(entry: ScoredProjection) => number>(
    () =>
      scoring.scoringType === 'points'
        ? (entry) => entry.score.fantasyPoints
        : (entry) => entry.score.zScore,
    [scoring],
  );

  /**
   * Every available player with a projection, best first by the league's scoring. With categories
   * picked, only the kinds that score in them, ranked by those alone. Angular's `rankedBy` says how
   * each line is shared over the nights, and what a drop's games are.
   */
  const rankedWeek = useMemo<RankedWeek>(() => {
    const week = freeAgentWeek ?? null;
    const input = rankingInput(focus);
    if (!week) {
      return { rows: [], lines: new Map(), liftedLines: new Map(), input, liftedScores: new Map() };
    }
    const teams = teamsByKey;
    const rooms = rankingRooms;
    // A goalie starts only on a night the lineup has a G seat for him, and every goalie fits the
    // same nights, so the crease is split over those alone.
    const goalieNights = rooms
      ? new Set([...counted].filter((date) => rooms.get(date)?.fits.has('G')))
      : counted;
    const starts = projectedStarts(week.creases, goalieNights, everyNightCounted && !rooms);
    // What a drop would add, shown beside the games and never scored: each would replace the
    // dropped player's game.
    const dropped = rooms ? dropRoomsByDate : null;
    const counting = dropped !== null && countDrops;
    const dropStarts = dropped
      ? projectedStarts(
          week.creases,
          new Set(
            [...counted].filter(
              (date) =>
                goalieNights.has(date) || fitsDrop(['G'], rooms!.get(date), dropped.get(date)),
            ),
          ),
          false,
        )
      : null;
    const games = new Map<string, number>();
    const dropGames = new Map<string, number>();
    const lines = new Map<string, Projection>();
    // His line with the drop's games played too, for the one who asks what they would give him.
    const liftedLines = new Map<string, Projection>();
    const byPlayerId = new Map(week.players.map((player) => [player.projection.playerId, player]));
    const players = week.players.filter((player) => scoresIn(player.projection.type, focus));
    const projections = players.map((player) => {
      // Each night kept holds its own worth's share of his line, stat by stat.
      const share = rooms
        ? roomShare(player, teams, counted, rooms)
        : nightsShare(player, teams, counted, everyNightCounted);
      const opened = dropped ? dropShare(player, teams, counted, rooms!, dropped) : NO_LINE;
      let played = player.expectedGames * share.games;
      let line: Projection;
      let more = player.expectedGames * opened.games;
      if (player.projection.type !== 'goalie') {
        // A skater plays a game or does not, so his games are whole too: rounded, as the list
        // writes them, and his line moved with them.
        const whole = Math.round(played);
        line = scaledProjection(player.projection, wholeGamesShare(share, player.expectedGames));
        more = Math.round(played + more) - whole;
        played = whole;
      } else {
        // A game is one goalie's, so a goalie's are whole: the crease's split of the nights, or
        // for one in no crease his own expectation, rounded.
        played = starts.get(player.playerId) ?? Math.round(played);
        line = startsProjection(player.projection, player.expectedGames, played, share);
        more = Math.max(
          0,
          (dropStarts?.get(player.playerId) ?? Math.round(played + more)) - played,
        );
      }
      if (dropped) {
        dropGames.set(player.playerId, more);
        if (more > 0) {
          const both = addShares(share, opened);
          const lifted =
            player.projection.type === 'goalie'
              ? startsProjection(player.projection, player.expectedGames, played + more, both)
              : scaledProjection(player.projection, wholeGamesShare(both, player.expectedGames));
          // Counted, the lifted line is his line: there is nothing left for a drop to add.
          if (counting) {
            played += more;
            line = lifted;
          } else {
            liftedLines.set(player.playerId, lifted);
          }
        }
      }
      games.set(player.playerId, played);
      lines.set(player.playerId, line);
      return line;
    });
    const scored = ranking.rankOverall({ ...input, projections });
    const ranked: RankedFreeAgent[] = [];
    for (const [index, entry] of scored.entries()) {
      const player = byPlayerId.get(entry.projection.playerId);
      if (player) {
        ranked.push({
          player,
          line: lines.get(player.playerId) ?? player.projection,
          score: scoreOf(entry),
          rank: index + 1,
          games: games.get(player.playerId) ?? player.expectedGames,
          dropGames: dropGames.get(player.playerId),
        });
      }
    }
    return { rows: ranked, lines, liftedLines, input, liftedScores: new Map() };
  }, [
    freeAgentWeek,
    rankingInput,
    focus,
    teamsByKey,
    rankingRooms,
    counted,
    everyNightCounted,
    dropRoomsByDate,
    countDrops,
    scoreOf,
  ]);

  /** The best pickups, by the categories picked: what the list reads. */
  const ranked = rankedWeek.rows;

  // --- The user's own players, lowest first -----------------------------------------------------

  /**
   * Some lines scored in one pool with the free agents' lines on screen, in the order given. A
   * category league scores a line against the pool it is ranked in; a points league's score is
   * the line's own whoever else is listed.
   */
  const scoreInPool = useCallback(
    (lines: readonly Projection[]): number[] => {
      const pool = ranked.map((row) => row.line);
      const scored = new Map<number, number>();
      for (const entry of ranking.rankOverall({
        ...rankingInput(focus),
        projections: [...pool, ...lines],
      })) {
        scored.set(entry.projection.playerId, scoreOf(entry));
      }
      return lines.map((line) => scored.get(line.playerId) ?? 0);
    },
    [ranked, rankingInput, focus, scoreOf],
  );

  /** The user's players the model has a line for, of the kinds that score in the categories picked. */
  const rosterPlayers = useMemo(
    () => (myTeam ? rosterPlayersOf(myTeam).filter((player) => scoresIn(player.type, focus)) : []),
    [myTeam, focus],
  );

  /**
   * What a game of each of the user's players is worth: his line over the whole stretch scored
   * in the pool, a game at a time.
   */
  const rosterShown = myTeamStatus === 'ready' && !!myTeam && !!settings?.rosterSlots;
  const gameValues = useMemo<ReadonlyMap<string, number>>(() => {
    // Scored only for a roster there is to show, as Angular's computed is only once the roster
    // reads it: a pool ranked for nobody is a second ranking on every change.
    if (!rosterShown) {
      return new Map();
    }
    const scores = scoreInPool(rosterPlayers.map((player) => player.projection));
    return new Map(
      rosterPlayers.map((player, index) => [
        player.playerId,
        player.expectedGames > 0 ? scores[index] / player.expectedGames : 0,
      ]),
    );
  }, [rosterShown, rosterPlayers, scoreInPool]);

  /** The counted game days, in order: the nights the lineup is set on. */
  const countedDays = useMemo(() => days.filter((day) => counted.has(day.date)), [days, counted]);

  /**
   * The roster table's night columns: the counted game days and every night without a game, so
   * the week reads as a week. A game night the reader unticked stays out.
   */
  const rosterDays = useMemo(
    () => days.filter((day) => day.games === 0 || counted.has(day.date)),
    [days, counted],
  );

  /**
   * The user's players over the nights counted, the one who gives the least first: each with
   * the games he would start with the best lineup set each night ({@link rosterRows}).
   */
  const roster = useMemo<readonly RosterRow[]>(() => {
    if (myTeamStatus !== 'ready' || !myTeam || !settings?.rosterSlots) {
      return [];
    }
    const value = (playerId: string) => gameValues.get(playerId) ?? 0;
    const dates = countedDays.map((day) => day.date);
    const starts = lineupStarts(myTeam.players, settings.rosterSlots, teamsByKey, dates, value);
    return rosterRows(
      rosterPlayers,
      starts,
      teamsByKey,
      counted,
      rosterDays.map((day) => day.date),
      scoreInPool,
      value,
    );
  }, [
    myTeamStatus,
    myTeam,
    settings,
    gameValues,
    countedDays,
    teamsByKey,
    rosterPlayers,
    counted,
    rosterDays,
    scoreInPool,
  ]);

  /** The user's players the model has no line for: left out of the roster, and said so. */
  const unprojected = useMemo(() => {
    if (!myTeam) {
      return 0;
    }
    const lined = new Set(myTeam.lines.map((line) => line.playerId));
    return myTeam.players.filter((player) => !lined.has(player.playerId)).length;
  }, [myTeam]);

  /** The column the roster was last sorted by; it opens with the player who gives the least first. */
  const [rosterSortPicked, setRosterSortPicked] = useState<RosterSort>(LOWEST_FIRST);

  /** The roster's order on screen: the one picked, while its column is still in the table. */
  const rosterSort =
    ['name', 'score', 'games', 'clubGames', 'toi'].includes(rosterSortPicked.key) ||
    categories.includes(rosterSortPicked.key as ScoringStatKey)
      ? rosterSortPicked
      : LOWEST_FIRST;

  const sortRosterBy = useCallback(
    (key: RosterSortKey) => setRosterSortPicked(nextRosterSort(rosterSort, key)),
    [rosterSort],
  );

  const sortedRoster = useMemo(() => sortRoster(roster, rosterSort), [roster, rosterSort]);

  /** The text the free agents are searched by name for; empty is everyone, as the page opens. */
  const [search, setSearch] = useState('');

  /**
   * The players at the positions picked: the kinds of player the reader asked about, which the
   * table draws its columns for. A search only picks among them.
   */
  const atPositions = useMemo(() => filterByPositions(ranked, positions), [ranked, positions]);

  const filtered = useMemo(() => filterByName(atPositions, search), [atPositions, search]);

  // --- The order of the list --------------------------------------------------------------------

  /** The column the list was last sorted by; it opens ranked, best first by the score. */
  const [sortPicked, setSortPicked] = useState<FreeAgentSort>(RANKED_ORDER);

  /**
   * The order on screen: the one picked, while its column is still in the table. A category the
   * league picked next does not score falls back to the ranked order rather than sorting by blanks.
   */
  const sort =
    ['name', 'score', 'games', 'toi', 'rostered'].includes(sortPicked.key) ||
    categories.includes(sortPicked.key as ScoringStatKey)
      ? sortPicked
      : RANKED_ORDER;

  /** Sorts the whole list by a column, best first; the same column again turns it round. */
  const sortBy = useCallback((key: FreeAgentSortKey) => setSortPicked(nextSort(sort, key)), [sort]);

  /** The list in the order asked for, before it is cut into pages. */
  const sorted = useMemo(() => sortFreeAgents(filtered, sort), [filtered, sort]);

  /** Why the list on screen has nobody in it, though the league has players available. */
  const emptyText = (() => {
    const searched = search.trim();
    if (searched) {
      return positions.size > 0
        ? `No available player at these positions matches "${searched}".`
        : `No available player matches "${searched}".`;
    }
    return positions.size > 0
      ? 'No available player at these positions has a projection.'
      : 'No available player has a projection in these categories.';
  })();

  // --- The pages of the list --------------------------------------------------------------------

  /** Players to a page: the reader's choice for this layout, or its default. */
  const [pageSize, setPageSizeState] = useLinkedState<number>([layout], () => readPageSize(layout));

  /**
   * The page asked for, counted from 0. Other positions, another search, other categories or
   * another order are another list, so it opens on its first page again.
   */
  const [page, setPage] = useLinkedState<number>([positions, search, focus, sort], () => 0);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));

  /** The page on screen: the one asked for, or the last one if the list has since grown shorter. */
  const currentPage = Math.min(page, pageCount - 1);

  const firstShown = currentPage * pageSize;

  /**
   * The rows on screen, each with what a drop's games would put on his score, where they add any.
   * Scored only for the rows on screen, and each lifted line in place of its own: Angular's
   * `withLifts` says why, and why a category league scores them one at a time.
   */
  const visible = useMemo<RankedFreeAgent[]>(() => {
    const rows = sorted.slice(firstShown, firstShown + pageSize);
    const { lines, liftedLines, input, liftedScores } = rankedWeek;
    const unscored = rows
      .map((row) => row.player.playerId)
      .filter((id) => liftedLines.has(id) && !liftedScores.has(id));
    const runs = input.scoringType === 'points' ? [unscored] : unscored.map((id) => [id]);
    for (const ids of runs) {
      if (ids.length === 0) {
        continue;
      }
      const owners = new Map(ids.map((id) => [liftedLines.get(id)!, id]));
      const swapped = new Map(ids.map((id) => [id, liftedLines.get(id)!]));
      const lifted = ranking.rankOverall({
        ...input,
        projections: [...lines].map(([id, line]) => swapped.get(id) ?? line),
      });
      for (const entry of lifted) {
        const owner = owners.get(entry.projection);
        if (owner !== undefined) {
          liftedScores.set(owner, scoreOf(entry));
        }
      }
    }
    return rows.map((row) => {
      const line = liftedLines.get(row.player.playerId);
      return line
        ? { ...row, lifted: { line, score: liftedScores.get(row.player.playerId) ?? 0 } }
        : row;
    });
  }, [sorted, firstShown, pageSize, rankedWeek, scoreOf]);

  /**
   * How many places are set off as the best picks; sorted by another column, the head of the list
   * is not the best picks, so nothing is set off.
   */
  const topRows = isRankedOrder(sort) ? TOP_OPTIONS : 0;

  /** "26–50 of 212": the places on screen, of the whole list. */
  const rangeText = (() => {
    const total = filtered.length;
    const first = firstShown + 1;
    const last = firstShown + visible.length;
    return first === last ? `${first} of ${total}` : `${first}–${last} of ${total}`;
  })();

  /** The table's top, brought back into view when a page is turned from below it. */
  const listTop = useRef<HTMLElement>(null);

  const goToPage = (target: number) => {
    const next = Math.max(0, Math.min(target, pageCount - 1));
    if (next === currentPage) {
      return;
    }
    setPage(next);
    const top = listTop.current;
    if (top && top.getBoundingClientRect().top < 0) {
      top.scrollIntoView?.({ block: 'start' });
    }
  };

  /**
   * Another page size, kept for this layout until changed. The list turns to the page holding the
   * first player that was on screen, so the reader does not lose their place.
   */
  const setPageSize = (event: ChangeEvent<HTMLSelectElement>) => {
    const size = Number(event.target.value);
    if (!isPageSize(size)) {
      return;
    }
    setPageSizeState(size);
    setPage(Math.floor(firstShown / size));
    writePageSize(layout, size);
  };

  const noFreeAgents =
    (!!league || demo) &&
    !loadingFreeAgents &&
    !freeAgentsFailure &&
    freeAgentWeek !== undefined &&
    freeAgentWeek.players.length === 0;

  const retryFreeAgents = () => {
    if (settingsError) {
      void settingsQuery.refetch();
    }
    if (freeAgentsError) {
      void freeAgentsQuery.refetch();
    }
  };

  // --- The days before the stretch --------------------------------------------------------------

  /** The dates of the week before the stretch starts, asked for only to say how many games they held. */
  const leadingStretch = useMemo<Stretch | undefined>(() => {
    const start = stretch?.start;
    const dates = start ? leadingDatesOf(start) : [];
    return start && dates.length > 0 ? { start: dates[0], end: addDays(start, -1) } : undefined;
  }, [stretch]);

  /** Angular's `leadingResource`: the club schedules over those days. */
  const leadingQuery = useQuery({
    queryKey: [...plannerKeys.teams(leadingStretch), 'leading', stretchAsked],
    queryFn: leadingStretch ? () => plannerTeams(leadingStretch) : skipToken,
    gcTime: 0,
  });
  const leading = valueOf(leadingQuery);

  /**
   * The days of the week already behind the stretch, drawn faint so its first row reads as a week,
   * with the games they held. The count is left off until it has come, and stays off if it cannot.
   */
  const leadingDays = useMemo<readonly LeadingDay[]>(() => {
    const start = stretch?.start;
    if (!start || days.length === 0) {
      return [];
    }
    const nights = leading
      ? new Map(plannerDays(leading).map((day) => [day.date, day.games]))
      : undefined;
    return leadingDatesOf(start).map((date) => ({ date, games: nights?.get(date) }));
  }, [stretch, days, leading]);

  /** The free agents card under its tools, as Angular's `@if` chain draws it. */
  const freeAgentsBody = (): ReactNode => {
    if (!league && !demo) {
      // No league is no fault: the card says what to do, not what went wrong.
      return (
        <FreeAgentsPrompt
          prompt={leaguePrompt}
          connecting={connectingYahoo}
          onConnect={picker.connect}
        />
      );
    }
    if (freeAgentsFailure) {
      return (
        <ErrorState
          title="Couldn't load free agents"
          error={freeAgentsFailure}
          onRetry={retryFreeAgents}
        />
      );
    }
    if (loadingFreeAgents) {
      return <LoadingIndicator />;
    }
    if (noFreeAgents) {
      return (
        <p className={cx('empty')}>
          {demo
            ? `No player at or under ${maxRostered}% rostered has a projection.`
            : 'No available player has a projection for these nights.'}
        </p>
      );
    }
    if (filtered.length === 0) {
      return <p className={cx('empty')}>{emptyText}</p>;
    }
    return (
      <>
        <FreeAgentsTable
          ref={listTop}
          rows={visible}
          listed={atPositions}
          scoringType={scoringType}
          categories={categories}
          focus={focus}
          top={topRows}
          sort={sort}
          dropsCounted={dropsCounted}
          onSortBy={sortBy}
        />
        {/* A page at a time: most visits never leave the first, so the card stays the
            height of one page and the next is a press away. The page size is kept per
            layout. */}
        <div className={cx('list-foot')}>
          <span className={cx('list-count')} aria-live="polite">
            {rangeText}
          </span>
          <span className={cx('list-actions')}>
            {filtered.length > PAGE_SIZES[0] && (
              <label className={cx('page-size')}>
                <span>Per page</span>
                <PageSizeSelect pageSize={pageSize} onChange={setPageSize} />
              </label>
            )}
            {pageCount > 1 && (
              <nav className={cx('pager')} aria-label="Pages of free agents">
                <Tooltip text="Previous page">
                  <button
                    type="button"
                    className={cx('btn btn-secondary btn-sm pager-button')}
                    aria-label="Previous page"
                    disabled={currentPage === 0}
                    onClick={() => goToPage(currentPage - 1)}
                  >
                    <Icon name="arrow-left" size={16} />
                  </button>
                </Tooltip>
                <span className={cx('pager-label')}>
                  Page {currentPage + 1} of {pageCount}
                </span>
                <Tooltip text="Next page">
                  <button
                    type="button"
                    className={cx('btn btn-secondary btn-sm pager-button')}
                    aria-label="Next page"
                    disabled={currentPage === pageCount - 1}
                    onClick={() => goToPage(currentPage + 1)}
                  >
                    <Icon name="arrow-right" size={16} />
                  </button>
                </Tooltip>
              </nav>
            )}
          </span>
        </div>
      </>
    );
  };

  /** The roster card under its title, as Angular's `@if` and `@switch` draw it. */
  const rosterBody = (): ReactNode => {
    if (demo) {
      return (
        <p className={cx('prompt')}>Demo mode reads no league, so there is no roster to show.</p>
      );
    }
    if (!league) {
      return <RosterPrompt prompt={leaguePrompt} />;
    }
    switch (myTeamStatus) {
      case 'loading':
        return <LoadingIndicator />;
      case 'error':
        return (
          <ErrorState title="Couldn't load your team" error={myTeamError} onRetry={retryMyTeam} />
        );
      case 'not-found':
        return <p className={cx('empty')}>Your team isn&apos;t in this league.</p>;
      case 'ready':
        if (loadingFreeAgents) {
          return <LoadingIndicator />;
        }
        if (roster.length === 0) {
          return (
            <p className={cx('empty')}>
              None of your players has a projection for these game days.
            </p>
          );
        }
        return (
          <>
            <RosterTable
              rows={sortedRoster}
              nights={rosterDays}
              scoringType={scoringType}
              categories={categories}
              sort={rosterSort}
              onSortBy={sortRosterBy}
            />
            {unprojected > 0 && (
              <p className={cx('roster-note')}>
                {unprojected} of your players without a projection left out.
              </p>
            )}
          </>
        );
      default:
        return null;
    }
  };

  /** Everything under the title: the schedule's failure, its absence, or the page. */
  const pageBody = (): ReactNode => {
    if (loadFailure) {
      return (
        <div className={cx('card')}>
          <ErrorState title="Couldn't load the schedule" error={loadFailure} onRetry={retry} />
        </div>
      );
    }
    if (noSchedule) {
      return (
        <div className={cx('card')}>
          <p className={cx('empty')}>
            The NHL hasn&apos;t published this season&apos;s schedule yet.
          </p>
        </div>
      );
    }
    return (
      <>
        {/* The page's one setting, with the league beside it. No button: what the nights point
            at is what is on screen. A night is picked by name or by date, and any night can be
            left out. */}
        <section
          className={cx('card nights', platform === 'espn' && !demo && 'nights--beside')}
          aria-label="Game days and league"
        >
          <div className={cx('settings')}>
            <div className={cx('range')} role="group" aria-labelledby="planner-nights-label">
              <div className={cx('range-head')}>
                <span id="planner-nights-label" className={cx('group-label')}>
                  Game days
                </span>
              </div>
              <div className={cx('range-controls')}>
                <div className={cx('pills')}>
                  {presets.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      className={cx('pill', activePreset === preset.key && 'pill--active')}
                      aria-pressed={activePreset === preset.key}
                      onClick={() => applyPreset(preset.key)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <StretchDates
                  earliestStart={earliestStart}
                  seasonEnd={seasonEnd}
                  latestEnd={latestEnd}
                  stretch={stretch}
                  onStart={setStart}
                  onEnd={setEnd}
                />
              </div>
            </div>
            {!demo && (
              <LeagueField
                className={cx('league')}
                platform={platform}
                onPlatformChange={setPlatform}
                espnLeague={espnLeague}
                onEspnLeagueChange={setEspnLeague}
              />
            )}
          </div>

          {loadingSchedule ? (
            <LoadingIndicator />
          ) : (
            <>
              {/* One cell a night, each row a Monday-to-Sunday week, so a stretch across two
                  weeks reads as two weeks. The tick box sits in the cell's first line, level
                  with every other. */}
              <div className={cx('day-strip')} role="group" aria-label="Game days to count">
                {leadingDays.map((day) => (
                  <span key={day.date} className={cx('day day--past')} aria-hidden="true">
                    <span className={cx('day-head')}>
                      <span className={cx('day-name')}>{weekdayName(day.date)}</span>
                      <span className={cx('day-date')}>{formatDay(day.date)}</span>
                    </span>
                    {day.games !== undefined && (
                      <span className={cx('day-body')}>
                        <DayGames games={day.games} />
                      </span>
                    )}
                  </span>
                ))}
                {/* The whole cell counts a night in or out, the tick box being too small a
                    target for a thumb. Only what opens an explanation (a drop position, the
                    Off mark) is exempt: a tap there opens the tip instead, the phone having no
                    hover. */}
                {days.map((day) => {
                  const dayRoom = room(day);
                  const opened = dropRoom(day);
                  const runs = dayRoom || opened ? dayRuns(day) : [];
                  return (
                    // The keyboard counts a night with its tick box; the cell is a bigger
                    // target for a pointer, as in Angular's template.
                    <div
                      key={day.date}
                      className={cx(
                        'day',
                        day.offNight && 'day--off-night',
                        !isCounted(day) && 'day--out',
                        day.games === 0 && 'day--dark',
                      )}
                      onClick={(event) => toggleDayFromCell(day, event)}
                    >
                      <span className={cx('day-head')}>
                        <span className={cx('day-name')}>{dayName(day)}</span>
                        <span className={cx('day-date')}>
                          <span className={cx('day-month')}>{`${dayMonth(day)} `}</span>
                          {dayOfMonth(day)}
                        </span>
                        {/* The tick is a round mark drawn by the cell; the box itself is a
                            real checkbox laid over it, unseen, so the keyboard and a screen
                            reader still get one. */}
                        <label className={cx('day-tick')}>
                          <input
                            type="checkbox"
                            checked={isCounted(day)}
                            disabled={day.games === 0}
                            onChange={() => toggleDay(day)}
                          />
                          <Icon name="check" size={14} />
                          <span className={cx('sr-only')}>
                            Count {dayName(day)} {dayOfMonth(day)}
                          </span>
                        </label>
                      </span>
                      <span className={cx('day-body')}>
                        <DayGames games={day.games} />
                        {day.offNight && <OffMark />}
                      </span>
                      {(dayRoom || opened) && (
                        <span className={cx('day-rooms')}>
                          {/* No seat left that night, and no drop opens one: the chip already
                              says the lineup has no seat as it stands. */}
                          {dayRoom && runs.length === 0 && (
                            <span className={cx('day-room day-room--full')}>
                              {roomLabel(dayRoom)}
                            </span>
                          )}
                          {/* The open positions in lineup order, whatever opens them, one run
                              one object: green where the lineup has room as it stands, yellow
                              where only a drop opens it, its tip saying who would have to go. */}
                          {runs.map((run, index) =>
                            run.tip ? (
                              <DropRun key={index} run={run} tip={run.tip} />
                            ) : (
                              <span key={index} className={cx('day-room day-room--open')}>
                                <RoomChips positions={run.positions} />
                              </span>
                            ),
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              {(hasOpenRoom || hasDropRoom) && (
                <p className={cx('range-legends')}>
                  {hasOpenRoom && (
                    <span className={cx('range-legend range-legend--open')}>
                      <span className={cx('legend-swatch')} aria-hidden="true"></span>
                      Available in your roster
                    </span>
                  )}
                  {hasDropRoom && (
                    <span className={cx('range-legend range-legend--drop')}>
                      <span className={cx('legend-swatch')} aria-hidden="true"></span>
                      Open if you drop a player
                    </span>
                  )}
                </p>
              )}
              {/* The user's own team, where this environment reads it: the cells above say
                  which nights it has room on. The switch that ranks the free agents by them is
                  on their own card. */}
              {myTeamStatus === 'not-found' && (
                <p className={cx('my-team my-team--note')}>Your team isn&apos;t in this league.</p>
              )}
              {myTeamStatus === 'error' && (
                <p className={cx('my-team my-team--note')}>
                  Couldn&apos;t load your team in this league.{' '}
                  <button
                    type="button"
                    className={cx('btn btn-secondary btn-sm')}
                    onClick={retryMyTeam}
                  >
                    Try again
                  </button>
                </p>
              )}
            </>
          )}
        </section>

        {/* One table at a time, each the page's full width: the free agents' columns are the
            league's categories, which half a page cut off. The switch is the page's, so it is
            drawn filled. */}
        <div className={cx('views')} role="group" aria-label="Table to show">
          <button
            type="button"
            className={cx('view')}
            aria-pressed={view === 'free-agents'}
            onClick={() => setView('free-agents')}
          >
            <Icon name="user-plus" size={16} />
            Free Agents
          </button>
          <button
            type="button"
            className={cx('view')}
            aria-pressed={view === 'roster'}
            onClick={() => setView('roster')}
          >
            <Icon name="user-minus" size={16} />
            My Roster
          </button>
          <button
            type="button"
            className={cx('view')}
            aria-pressed={view === 'schedules'}
            onClick={() => setView('schedules')}
          >
            <Icon name="table" size={16} />
            Team Schedules
          </button>
        </div>

        {/* Hidden, not removed: the table out of sight keeps its page, its sort and its open
            team. */}
        <section
          className={cx('card free-agents')}
          aria-labelledby="planner-free-agents-title"
          hidden={view !== 'free-agents'}
        >
          <div className={cx('card-head')}>
            <h2 id="planner-free-agents-title" className={cx('card-title')}>
              <Icon name="user-plus" />
              Top Free Agents
            </h2>
            {/* Scored only on the nights the user's lineup has room for them, unless unticked. */}
            {myTeamStatus === 'ready' && (
              <div className={cx('fit-toggles')}>
                <label className={cx('fit-toggle')}>
                  <input
                    type="checkbox"
                    checked={fitMyTeam}
                    onChange={() => setFitMyTeam(!fitMyTeam)}
                  />
                  Fit to my roster
                  <HelpTip
                    label="About fitting to my roster"
                    text="Only count games where you have room in your lineup."
                  />
                </label>
                {/* The games only a drop opens, counted for everyone at once rather than a row
                    at a time, so the order and the figures always say the same thing. Offered
                    only when a counted night has something a drop opens. */}
                {fitMyTeam && dropOpensCountedNight && (
                  <label className={cx('fit-toggle fit-toggle--drops')}>
                    <input
                      type="checkbox"
                      checked={countDrops}
                      onChange={() => setCountDrops(!countDrops)}
                    />
                    Include games a drop would open
                  </label>
                )}
              </div>
            )}
          </div>
          {/* The demo has no league to take its scoring or its players from, so both are set
              here: the threshold the pool is cut at, and the league the list is ranked by. On
              a wide screen the points per stat stand beside the two, not under them. */}
          {demo && (
            <div className={cx('demo-controls')}>
              <div className={cx('demo-settings')}>
                <div
                  className={cx('demo-threshold')}
                  role="group"
                  aria-labelledby="planner-rostered-label"
                >
                  <span id="planner-rostered-label" className={cx('group-label')}>
                    Max % rostered in Yahoo:{' '}
                    <span className={cx('demo-threshold-value')}>{rosteredShown}%</span>
                  </span>
                  <DemoSlider
                    maxRostered={maxRostered}
                    onDrag={dragMaxRostered}
                    onLetGo={setMaxRostered}
                  />
                </div>
                <div
                  className={cx('demo-league')}
                  role="group"
                  aria-labelledby="planner-demo-league-label"
                >
                  <span id="planner-demo-league-label" className={cx('group-label')}>
                    Scoring
                  </span>
                  <LeagueSettingsControls
                    settings={demoLeague}
                    sizing={false}
                    importing={false}
                    onSettingsChange={setDemoLeague}
                  />
                </div>
              </div>
              {demoLeague.scoringType === 'points' && (
                <div className={cx('demo-weights')} role="group" aria-label="Points per stat">
                  <StatWeightsEditor
                    statWeights={demoLeague.statWeights}
                    activeScoringColumns={demoLeague.activeScoringColumns}
                    sideBySide
                    onStatWeightsChange={setDemoWeights}
                  />
                </div>
              )}
            </div>
          )}
          {/* Skaters and goalies are one list, narrowed by any number of positions at once.
              "All" is the list with none picked, and the way back to it; "All skaters" picks
              the four skater positions in one press. The search beside them narrows the same
              list to a name. */}
          <div className={cx('list-tools')}>
            <div className={cx('pills positions')} role="group" aria-label="Positions to show">
              <button
                type="button"
                className={cx('pill', positions.size === 0 && 'pill--active')}
                aria-pressed={positions.size === 0}
                onClick={clearPositions}
              >
                All
              </button>
              <button
                type="button"
                className={cx('pill', allSkaters && 'pill--active')}
                aria-pressed={allSkaters}
                onClick={toggleAllSkaters}
              >
                All skaters
              </button>
              {FREE_AGENT_POSITIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={cx('pill', positions.has(option) && 'pill--active')}
                  aria-pressed={positions.has(option)}
                  onClick={() => togglePosition(option)}
                >
                  {option}
                </button>
              ))}
            </div>
            <SearchField search={search} onSearch={setSearch} />
          </div>
          {/* A category matchup is mostly settled before the week is out: the add worth making
              is the one that swings the categories still open. Picking them ranks the players
              who score in them by those alone; none picked is the league's whole set. */}
          {(league || demo) && focusOptions.length > 0 && (
            <div className={cx('focus')} role="group" aria-labelledby="planner-focus-label">
              <span id="planner-focus-label" className={cx('group-label')}>
                Rank by
              </span>
              <div className={cx('pills')}>
                <button
                  type="button"
                  className={cx('pill', focus.size === 0 && 'pill--active')}
                  aria-pressed={focus.size === 0}
                  onClick={clearFocus}
                >
                  All categories
                </button>
                {focusOptions.map((option) => (
                  <Tooltip key={option.key} text={option.name}>
                    <button
                      type="button"
                      className={cx('pill', focus.has(option.key) && 'pill--active')}
                      aria-pressed={focus.has(option.key)}
                      aria-label={option.name}
                      onClick={() => toggleFocus(option.key)}
                    >
                      {option.label}
                    </button>
                  </Tooltip>
                ))}
              </div>
            </div>
          )}
          {freeAgentsBody()}
        </section>

        {/* The user's own players over the same nights, the one who gives the least first: the
            other half of a streamer's question, who to drop. Scored as the free agents are,
            and with the games each would start once the best lineup is set each night. */}
        <section
          className={cx('card roster')}
          aria-labelledby="planner-roster-title"
          hidden={view !== 'roster'}
        >
          <div className={cx('card-head')}>
            <h2 id="planner-roster-title" className={cx('card-title')}>
              <Icon name="user-minus" />
              Lowest Contributors
            </h2>
          </div>
          {rosterBody()}
        </section>

        <section
          className={cx('card teams')}
          aria-labelledby="planner-teams-title"
          hidden={view !== 'schedules'}
        >
          <div className={cx('card-head')}>
            <h2 id="planner-teams-title" className={cx('card-title')}>
              <Icon name="table" />
              Team Schedules
              <HelpTip
                label="How teams are ranked"
                text="Ranked by off-nights, home games and opponent strength."
              />
            </h2>
          </div>
          {loadingSchedule ? <LoadingIndicator /> : <TeamSchedules rows={teamRows} />}
        </section>
      </>
    );
  };

  return (
    <app-streamer-planner>
      <div className={cx('streamer-planner')}>
        <header className={cx('hero')}>
          <h1>Streamer Planner</h1>
          {/* Admins only: the page without a league, for showing the best streamers anywhere. */}
          {isAdmin && (
            <label className={cx('fit-toggle demo-toggle')}>
              <input type="checkbox" checked={demo} onChange={() => setDemoPicked(!demoPicked)} />
              Demo Mode
            </label>
          )}
        </header>

        {pageBody()}
      </div>
    </app-streamer-planner>
  );
}

/** The From and To fields, each `[value]`-bound to the stretch, as Angular's are. */
function StretchDates({
  earliestStart,
  seasonEnd,
  latestEnd,
  stretch,
  onStart,
  onEnd,
}: {
  readonly earliestStart: string;
  readonly seasonEnd: string;
  readonly latestEnd: string;
  readonly stretch: Stretch | undefined;
  readonly onStart: (field: HTMLInputElement) => void;
  readonly onEnd: (field: HTMLInputElement) => void;
}) {
  const startField = useBoundField<HTMLInputElement>(stretch?.start ?? '', onStart);
  const endField = useBoundField<HTMLInputElement>(stretch?.end ?? '', onEnd);
  return (
    <div className={cx('dates')}>
      <label className={cx('date-field')}>
        <span className={cx('date-label')}>From</span>
        <input
          ref={startField}
          className={cx('field-date')}
          type="date"
          min={earliestStart}
          max={seasonEnd}
        />
      </label>
      <label className={cx('date-field')}>
        <span className={cx('date-label')}>To</span>
        <input
          ref={endField}
          className={cx('field-date')}
          type="date"
          min={stretch?.start ?? earliestStart}
          max={latestEnd}
        />
      </label>
    </div>
  );
}

/** A night's games: the count, and its unit under it. */
function DayGames({ games }: { readonly games: number }) {
  return games === 0 ? (
    <span className={cx('day-games day-games--none')}>No games</span>
  ) : (
    <span className={cx('day-games')}>
      <span className={cx('day-count')}>{games}</span>{' '}
      <span className={cx('day-unit')}>{games === 1 ? 'game' : 'games'}</span>
    </span>
  );
}

/**
 * The off-night mark, whose tip a tap opens and closes, the cell's click left alone. Its tip is the
 * explanation; the cell's tick box already counts the night by keyboard.
 */
function OffMark() {
  const tip = useRef<TooltipHandle>(null);
  return (
    <Tooltip text="Off-night" dismissOnClick={false} handle={tip}>
      <span
        className={cx('day-mark')}
        onClick={(event) => {
          event.stopPropagation();
          tip.current?.toggle();
        }}
      >
        <span aria-hidden="true">Off</span>
        <span className={cx('sr-only')}>Off-night</span>
      </span>
    </Tooltip>
  );
}

/** A run of positions only a drop opens: yellow, its tip saying who would have to go. */
function DropRun({ run, tip }: { readonly run: DayRun; readonly tip: string }) {
  const handle = useRef<TooltipHandle>(null);
  return (
    <Tooltip text={tip} dismissOnClick={false} handle={handle}>
      <span
        className={cx('day-room day-room--drop')}
        aria-label={`${run.label}: ${tip}`}
        onClick={(event) => {
          event.stopPropagation();
          handle.current?.toggle();
        }}
      >
        <RoomChips positions={run.positions} />
        {/* The legend no longer says to hover: the stub does, part of the run, not a glyph
            floating beside it. */}
        <span className={cx('room-hint')} aria-hidden="true">
          <Icon name="info" size="1em" />
        </span>
      </span>
    </Tooltip>
  );
}

function RoomChips({ positions }: { readonly positions: readonly LineupPosition[] }) {
  return (
    <span className={cx('room-chips')}>
      {positions.map((position) => (
        <span key={position} className={cx('room-chip')}>
          {position}
        </span>
      ))}
    </span>
  );
}

/** The demo's threshold: the label follows the thumb, and only letting go asks again. */
function DemoSlider({
  maxRostered,
  onDrag,
  onLetGo,
}: {
  readonly maxRostered: number;
  readonly onDrag: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly onLetGo: (slider: HTMLInputElement) => void;
}) {
  // Angular's `(input)` and `(change)` apart: React's `onChange` is the browser's `input`, and the
  // `change` a range sends once it is let go is listened to directly.
  const field = useBoundField<HTMLInputElement>(String(maxRostered), onLetGo);
  return (
    <input
      ref={field}
      className={cx('demo-slider')}
      type="range"
      min="0"
      max="100"
      step="1"
      aria-labelledby="planner-rostered-label"
      onChange={onDrag}
    />
  );
}

/** The name search, `[value]`-bound to what was searched, as Angular's is. */
function SearchField({
  search,
  onSearch,
}: {
  readonly search: string;
  readonly onSearch: (search: string) => void;
}) {
  const field = useBoundField<HTMLInputElement>(search);
  return (
    <label className={cx('search-field')}>
      <Icon name="search" size={16} className={cx('search-icon')} />
      <input
        ref={field}
        type="search"
        className={cx('search-input')}
        placeholder="Search player…"
        aria-label="Search free agents by name"
        maxLength={100}
        onChange={(event) => onSearch(event.target.value)}
      />
    </label>
  );
}

/** The page size, its option for the size in force selected, as Angular's `[selected]` does. */
function PageSizeSelect({
  pageSize,
  onChange,
}: {
  readonly pageSize: number;
  readonly onChange: (event: ChangeEvent<HTMLSelectElement>) => void;
}) {
  const field = useBoundField<HTMLSelectElement>(String(pageSize));
  return (
    <select ref={field} className={cx('page-size-select')} onChange={onChange}>
      {PAGE_SIZES.map((size) => (
        <option key={size} value={size}>
          {size}
        </option>
      ))}
    </select>
  );
}

/** Why the free agents card has no league to read, and what to do about it. */
function FreeAgentsPrompt({
  prompt,
  connecting,
  onConnect,
}: {
  readonly prompt: LeaguePrompt;
  readonly connecting: boolean;
  readonly onConnect: () => void;
}) {
  switch (prompt) {
    case 'checking':
      return <LoadingIndicator />;
    case 'connect':
      return (
        <div className={cx('league-prompt')}>
          <Icon name="link" size={48} className={cx('league-prompt-icon')} />
          <p className={cx('league-prompt-title')}>Connect your Yahoo account</p>
          <button
            type="button"
            className={cx('btn btn-secondary')}
            disabled={connecting}
            onClick={onConnect}
          >
            <YahooMark />
            {connecting ? (
              <LoadingIndicator variant="inline" label="Connecting" />
            ) : (
              'Connect Yahoo account'
            )}
          </button>
        </div>
      );
    case 'no-leagues':
      return <p className={cx('prompt')}>Your Yahoo account has no NHL league this season.</p>;
    case 'enter-espn':
      return (
        <p className={cx('prompt')}>
          Enter your ESPN league above to see its available free agents.
        </p>
      );
    default:
      return (
        <p className={cx('prompt')}>Select a league above to see its available free agents.</p>
      );
  }
}

/** Why the roster card has no league to read. */
function RosterPrompt({ prompt }: { readonly prompt: LeaguePrompt }) {
  switch (prompt) {
    case 'checking':
      return <LoadingIndicator />;
    case 'connect':
      return <p className={cx('prompt')}>Connect your Yahoo account to see your roster.</p>;
    case 'no-leagues':
      return <p className={cx('prompt')}>Your Yahoo account has no NHL league this season.</p>;
    case 'enter-espn':
      return <p className={cx('prompt')}>Enter your ESPN league above to see your roster.</p>;
    default:
      return <p className={cx('prompt')}>Select a league above to see your roster.</p>;
  }
}
