import { skipToken, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_SCORING_COLUMNS,
  DEFAULT_STAT_WEIGHTS,
} from '../../../src/app/draft-projection/projection-defaults';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../src/app/draft-projection/projection-settings-section/model';
import { nhlTeamKey } from '../../../src/app/models/nhl-team';
import { isAllSkaters } from '../../../src/app/models/position.model';
import type { Projection, ScoredProjection } from '../../../src/app/models/projection.model';
import { rosteredSlotCount, withFlexSlots } from '../../../src/app/models/roster-slots';
import type { ScoringStatKey } from '../../../src/app/models/stat-key.model';
import { STAT_FULL_NAMES } from '../../../src/app/pipes/stat-names';
import {
  formatDay,
  localToday,
  sinceCaption,
} from '../../../src/app/player-scout/compare-menu/compare-days';
import { type TeamRoom, teamRoom } from '../../../src/app/player-scout/drop-candidates';
import {
  holdsRole,
  isLineupRole,
  LINEUP_ROLE_GROUPS,
  type LineupRole,
} from '../../../src/app/player-scout/lineup-role';
import {
  EVEN_NIGHTS,
  type NightWeights,
  NO_STREAMING,
  type Pickup,
  priceDrop,
  statShares,
  type Streaming,
  valueLineup,
} from '../../../src/app/player-scout/lineup-value';
import {
  DROP_CHIPS,
  type LeagueTeamOption,
  type RosterEntry,
  SCOUT_PAGE_SIZE,
  type ScoutMovers,
  type ScoutPool,
  surname,
} from '../../../src/app/player-scout/scout-page';
import {
  type ChangeKey,
  changeOf,
  changeSortKey,
  nextScoutSort,
  rankScout,
  SCOUT_ADJUSTED_ORDER,
  SCOUT_GAIN_ORDER,
  SCOUT_RANKED_ORDER,
  type ScoutLens,
  type ScoutRow,
  type ScoutSort,
  type ScoutSortKey,
  sortInLens,
  sortScout,
} from '../../../src/app/player-scout/scout-ranking';
import { readStreamers, writeStreamers } from '../../../src/app/player-scout/scout-streamers';
import { otherRosters, tradeable } from '../../../src/app/player-scout/trade-roster';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionRanking, type ScoreUnits } from '../../../src/app/services/projection-ranking';
import type { ScoutSince, TeamPlayer } from '../../../src/app/services/player-scout';
import type { Platform } from '../../../src/app/shared/platform-tabs/platform';
import {
  FREE_AGENT_POSITIONS,
  type FreeAgentPosition,
  filterByPositions,
  PLANNER_POSITIONS,
} from '../../../src/app/streamer-planner/planner-free-agents';
import { features } from '../../app-services';
import { buildFlags } from '../../features/build-flags';
import { type ChosenLeague, leagueChoice } from '../../leagues/league-choice';
import { useLinkedState } from '../../shared/linked-state';
import { useYahooLeaguePicker } from '../../shared/yahoo-league-picker';
import { useValue } from '../../store';
import { useHeldError } from '../../shared/held-error';
import { leagueSettings, playerScoutKeys, scoutMyTeam, scoutPlayers } from './player-scout-api';

/** Angular's root `ProjectionRankingService`: one ranking engine for the page, as its injector holds one. */
const ranking = new ProjectionRanking(new ProjectionCalculation());

/**
 * Whether he can be the drop: he holds a roster spot, the model has a line for him, and his place
 * in the lineup could be weighed (Angular's `canDrop`, whose comment says why a player who is out
 * qualifies, and a streamer always does).
 */
function canDrop(entry: RosterEntry): boolean {
  return !entry.player.reserve && (entry.streamer || (entry.score !== null && entry.weighed));
}

/** A row of the list as the lineup weighs him: his positions, club, score and stat shares. */
function pickupOf(row: ScoutRow, units: ScoreUnits | null): Pickup {
  return {
    playerId: row.player.playerId,
    positions: row.player.positions,
    teamAbbrev: row.player.teamAbbrev,
    score: row.score,
    shares: units ? statShares(row.line, units) : undefined,
  };
}

/**
 * Player Scout's state: Angular's `PlayerScoutComponent` class, signal for signal and method for
 * method, whose comments say what each is for. Signals are state, computeds are worked out in
 * render (the costly ones memoised), `linkedSignal`s are `useLinkedState` reset by what Angular's
 * source reads, and the three resources are queries read on each visit (`gcTime: 0`), their
 * errors held through a retry as a resource's are (`useHeldError`).
 *
 * The page itself (`player-scout.tsx`) draws what this returns; the spec reads it as Angular's
 * reads `fixture.point.componentInstance`.
 */
export function usePlayerScout() {
  const picker = useYahooLeaguePicker();
  const { start } = picker;
  // Angular's constructor: the page's picker is started once, as the page opens.
  useEffect(() => start(), [start]);

  // --- The league, picked as the planner picks it ---------------------------------------------

  const espnOffered = buildFlags.espnLeaguesEnabled;
  const [remembered] = useState(() => leagueChoice.league.get());

  /** Which platform's league the players come from: last time's, else Yahoo. */
  const [platform, setPlatform] = useState<Platform>(() =>
    espnOffered && remembered?.platform === 'ESPN' ? 'espn' : 'yahoo',
  );

  /** The ESPN league ESPN last accepted, kept while the reader looks at Yahoo's. */
  const [espnLeague, setEspnLeague] = useState<ChosenLeague | null>(() =>
    espnOffered && remembered?.platform === 'ESPN' ? remembered : null,
  );

  // The league the players are read from: the tab's, equal by platform and id alone, so the same
  // league under another name is the same object, as Angular's computed's `equal` keeps it.
  const pickedKey = picker.selectedKey;
  const pickedName = picker.selectedLeague()?.name;
  const leaguePlatform = platform === 'espn' ? (espnLeague?.platform ?? null) : 'YAHOO';
  const leagueId = platform === 'espn' ? (espnLeague?.leagueId ?? null) : pickedKey;
  const [league] = useLinkedState<ChosenLeague | null>([leaguePlatform, leagueId], () => {
    if (platform === 'espn') {
      return espnLeague;
    }
    return pickedKey
      ? { platform: 'YAHOO', leagueId: pickedKey, name: pickedName ?? pickedKey }
      : null;
  });

  // --- The comparison ---------------------------------------------------------------------------

  const [compare, setCompare] = useState(false);
  const [today] = useState(localToday);
  const [since, setSince] = useState<string | null>(null);
  const [lensPicked, setLensPicked] = useState<ScoutLens>('value');
  const lens: ScoutLens = compare ? lensPicked : 'value';

  // --- Whose players ----------------------------------------------------------------------------

  const [pool, setPool] = useState<ScoutPool>('available');
  const [showMine, setShowMine] = useState(false);
  const [nhlTeam, setNhlTeam] = useState<string | null>(null);
  const [lineupRole, setLineupRole] = useState<LineupRole | null>(null);
  const [movers, setMovers] = useState<ScoutMovers>('all');
  const [search, setSearch] = useState('');
  const [rankFloor, setRankFloor] = useState<number | null>(null);
  const [positions, setPositions] = useState<ReadonlySet<FreeAgentPosition>>(() => new Set());
  const [positionAdjustedPicked, setPositionAdjustedPicked] = useState(false);
  const [sortPicked, setSortPicked] = useState<ScoutSort>(SCOUT_RANKED_ORDER);

  // --- The three resources ----------------------------------------------------------------------

  const queriedSince = compare ? since : null;
  const scoutKey = playerScoutKeys.players(
    league?.platform ?? null,
    league?.leagueId ?? null,
    league ? queriedSince : null,
  );
  const scoutQuery = useQuery({
    queryKey: scoutKey,
    queryFn: league
      ? () => scoutPlayers(league.platform, league.leagueId, { since: queriedSince })
      : skipToken,
    gcTime: 0,
  });
  const settingsKey = playerScoutKeys.settings(league?.platform ?? null, league?.leagueId ?? null);
  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: league ? () => leagueSettings(league.platform, league.leagueId) : skipToken,
    gcTime: 0,
  });
  const teamKey = playerScoutKeys.team(league?.platform ?? null, league?.leagueId ?? null);
  /** The user's own team, read beside the league; its failure costs the drops, never the list. */
  const teamQuery = useQuery({
    queryKey: teamKey,
    queryFn: league ? () => scoutMyTeam(league.platform, league.leagueId) : skipToken,
    gcTime: 0,
  });
  const scoutError = useHeldError(scoutQuery, scoutKey);
  const settingsError = useHeldError(settingsQuery, settingsKey);
  const teamError = useHeldError(teamQuery, teamKey);

  // An Angular resource is loading again while it reloads, as a query is fetching.
  const loading = scoutQuery.isFetching || settingsQuery.isFetching;
  const failure: unknown = scoutError ?? settingsError ?? null;

  const list = scoutQuery.data ?? null;
  const settings = settingsQuery.data ?? null;
  const teamAnswer = teamQuery.data ?? null;

  /** The season has not started, or is over: there is no rest of it to scout. */
  const outOfSeason = list?.inSeason === false;
  const sinceAnswer: ScoutSince | null = compare ? (list?.since ?? null) : null;
  const sinceCaptionText = sinceCaption(sinceAnswer);
  const earliestKept = list?.since.earliestSnapshot ?? null;
  let sinceLabel = 'vs preseason';
  if (!sinceAnswer || sinceAnswer.kind === 'NONE') {
    sinceLabel = 'no earlier projection';
  } else if (sinceAnswer.kind === 'SNAPSHOT') {
    sinceLabel = `vs ${formatDay(sinceAnswer.resolved)}`;
  }

  /** The league's own scoring, or the app's defaults until its settings land. */
  const scoring = useMemo(
    () => ({
      scoringType: settings?.scoringType ?? 'points',
      statWeights: {
        ...DEFAULT_STAT_WEIGHTS,
        ...((settings?.statWeights ?? {}) as Record<ScoringStatKey, number>),
      },
      activeScoringColumns: new Set(
        (settings?.activeScoringColumns as ScoringStatKey[] | undefined) ?? DEFAULT_SCORING_COLUMNS,
      ),
      leagueSize: settings?.leagueSize ?? DEFAULT_LEAGUE_SIZE,
      rosterSlots: settings?.rosterSlots
        ? withFlexSlots(settings.rosterSlots)
        : DEFAULT_ROSTER_SLOTS,
    }),
    [settings],
  );
  const scoringType = scoring.scoringType;
  const scoreHeading = scoringType === 'points' ? 'Points' : 'Z-Score';
  const scoreTip =
    scoringType === 'points'
      ? 'Projected points for the rest of the season.'
      : 'Projected Z-Score for the rest of the season. Zero is the last player a league this size would roster.';
  const dropCostTip =
    scoringType === 'points'
      ? 'The total points your team would lose if you dropped this player.'
      : 'The total Z-Score your team would lose if you dropped this player.';
  const categories = useMemo<readonly ScoringStatKey[]>(
    () => [...scoring.activeScoringColumns],
    [scoring],
  );

  const lineupSeenOn = list?.lineupSeenOn ?? null;
  const floor = compare ? rankFloor : null;
  const rosteredDepth = scoring.leagueSize * rosteredSlotCount(scoring.rosterSlots);

  const allSkaters = isAllSkaters([...positions]);
  const goaliesPicked = positions.has('G');
  let shown: 'skaters' | 'goalies' | 'players' = goaliesPicked ? 'goalies' : 'skaters';
  if (positions.size === 0 || (goaliesPicked && positions.size > 1)) {
    shown = 'players';
  }

  const flags = useValue(features.snapshot).flags;
  const positionAdjustedOffered = flags.playerScoutPositionAdjusted;
  const tradesOffered = flags.playerScoutTrades;
  const positionAdjusted = positionAdjustedOffered && positionAdjustedPicked;

  /** Ranks lines by the league's scoring, best first, and the score each is ranked by. */
  const ranker = useMemo(() => {
    const input = (projections: Projection[]) => ({
      projections,
      scoringType: scoring.scoringType,
      statWeights: scoring.statWeights,
      activeScoringColumns: scoring.activeScoringColumns,
      leagueSize: scoring.leagueSize,
      rosterSlots: scoring.rosterSlots,
      // Angular's comment: the season minimum would rank most goalies on the wire out of the list.
      minGoalieGames: 0,
      decimalSettings: DEFAULT_DECIMAL_SETTINGS,
    });
    const rank = (projections: Projection[]): ScoredProjection[] =>
      ranking.rankOverall(input(projections));
    const units = (projections: Projection[]): ScoreUnits => ranking.scoreUnits(input(projections));
    const scoreOf = (entry: ScoredProjection) =>
      scoring.scoringType === 'points' ? entry.score.fantasyPoints : entry.score.zScore;
    return { rank, units, scoreOf };
  }, [scoring]);

  const units = useMemo<ScoreUnits | null>(
    () => (list ? ranker.units(list.players.map((player) => player.freeAgent.projection)) : null),
    [list, ranker],
  );

  /** Every player in the league, skaters and goalies, best first on the rest of the season. */
  const ranked = useMemo<readonly ScoutRow[]>(() => {
    if (!list) {
      return [];
    }
    const lineup = positionAdjusted
      ? { slots: scoring.rosterSlots, teams: scoring.leagueSize }
      : null;
    return rankScout(list.players, ranker.rank, ranker.scoreOf, lineup);
  }, [list, ranker, scoring, positionAdjusted]);
  const rankedCount = ranked.length;

  /** The league's teams as the pool offers them, the user's own first. */
  const leagueTeams = useMemo<readonly LeagueTeamOption[]>(() => {
    const teams = new Map<string, boolean>();
    for (const row of ranked) {
      if (row.scout.owner) {
        teams.set(row.scout.owner.teamName, row.scout.owner.mine);
      }
    }
    return [...teams]
      .map(([name, mine]) => ({ pool: `team:${name}` as ScoutPool, name, mine }))
      .sort((a, b) => Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name));
  }, [ranked]);

  /** The NHL clubs the league's players are on, by the NHL's spelling. */
  const nhlTeams = useMemo<readonly string[]>(() => {
    const clubs = new Set<string>();
    for (const row of ranked) {
      const key = nhlTeamKey(row.player.teamAbbrev);
      if (key) {
        clubs.add(key);
      }
    }
    return [...clubs].sort((a, b) => a.localeCompare(b));
  }, [ranked]);

  const mineTeam = leagueTeams.find((team) => team.mine);
  const poolShowsMine =
    pool === 'all' || pool === 'taken' || (mineTeam !== undefined && pool === mineTeam.pool);

  /** Angular's `inPool`: whose players the pool asks for, the user's own beside them on the tick. */
  const role = lineupSeenOn ? lineupRole : null;
  const inPool = useMemo<readonly ScoutRow[]>(() => {
    const holds = (row: ScoutRow): boolean => {
      const owner = row.scout.owner;
      switch (pool) {
        case 'available':
          return owner === null;
        case 'fa':
          return owner === null && row.player.availability === 'FREE_AGENT';
        case 'waivers':
          return owner === null && row.player.availability === 'WAIVERS';
        case 'taken':
          return owner !== null;
        case 'all':
          return true;
        default:
          return owner?.teamName === pool.slice('team:'.length);
      }
    };
    return ranked.filter(
      (row) =>
        (holds(row) || (showMine && row.scout.owner?.mine === true)) &&
        (nhlTeam === null || nhlTeamKey(row.player.teamAbbrev) === nhlTeam) &&
        (role === null || holdsRole(row.scout.lineup, role)),
    );
  }, [ranked, pool, showMine, nhlTeam, role]);

  const atPositions = useMemo(
    () => filterByPositions(inPool, positions) as readonly ScoutRow[],
    [inPool, positions],
  );

  /** The players the table's columns are drawn for (Angular's `columnScope`). */
  const columnScope = useMemo<readonly ScoutRow[]>(() => {
    const scoped = filterByPositions(ranked, positions) as readonly ScoutRow[];
    return role === null ? scoped : scoped.filter((row) => holdsRole(row.scout.lineup, role));
  }, [ranked, positions, role]);

  const risingCount = useMemo(() => atPositions.filter((row) => row.rising).length, [atPositions]);

  const moversShown: ScoutMovers = compare ? movers : 'all';
  const filtered = useMemo<readonly ScoutRow[]>(() => {
    const needle = search.trim().toLowerCase();
    return atPositions.filter((row) => {
      // Inside the floor on either line, not only today's: Angular's comment says why.
      if (floor !== null && row.rank > floor && (row.thenRank === null || row.thenRank > floor)) {
        return false;
      }
      const delta = row.delta ?? 0;
      if (moversShown === 'risers' && delta <= 0) {
        return false;
      }
      if (moversShown === 'fallers' && delta >= 0) {
        return false;
      }
      return !needle || row.player.name.toLowerCase().includes(needle);
    });
  }, [atPositions, search, floor, moversShown]);

  // --- The user's team --------------------------------------------------------------------------

  const team: readonly TeamPlayer[] | null = teamAnswer?.team.found
    ? teamAnswer.team.players
    : null;
  const schedule = useMemo<ReadonlyMap<string, readonly string[]>>(
    () => teamAnswer?.schedule ?? new Map(),
    [teamAnswer],
  );

  let teamStatus: 'loading' | 'error' | 'not-found' | 'ready' = team ? 'ready' : 'not-found';
  if (teamError) {
    teamStatus = 'error';
  } else if (teamQuery.isFetching) {
    teamStatus = 'loading';
  }
  const teamFailure = teamError;

  const slots: RosterSlots | null = settings?.rosterSlots ?? null;
  const slotsKnown = slots !== null;

  /** Each of the user's players' score, from the league list, which scores everyone together. */
  const ownScores = useMemo<ReadonlyMap<string, ScoutRow>>(() => {
    const rows = new Map<string, ScoutRow>();
    for (const row of ranked) {
      if (row.scout.owner?.mine) {
        rows.set(row.player.playerId, row);
      }
    }
    return rows;
  }, [ranked]);

  const scoreOfOwn = useCallback(
    (playerId: string) => ownScores.get(playerId)?.score ?? null,
    [ownScores],
  );

  /** Every club's nights' worth, and how much of each of the user's players they move. */
  const nightWeights = useMemo<NightWeights>(() => {
    if (!teamAnswer || !units) {
      return EVEN_NIGHTS;
    }
    return {
      worth: teamAnswer.worth,
      shares: (playerId) => {
        const row = ownScores.get(playerId);
        return row ? statShares(row.line, units) : null;
      },
    };
  }, [teamAnswer, units, ownScores]);

  /** Angular's `streamerMarks`, a `linkedSignal` of the league: read again for each league. */
  const [streamerMarks, setStreamerMarks] = useLinkedState<ReadonlySet<string>>([league], () =>
    league ? readStreamers(league) : new Set<string>(),
  );

  function toggleStreamer(playerId: string): void {
    if (!league || !team) {
      return;
    }
    const marks = new Set(streamerMarks);
    if (!marks.delete(playerId)) {
      marks.add(playerId);
    }
    const kept = new Set(team.map((player) => player.playerId).filter((held) => marks.has(held)));
    setStreamerMarks(kept);
    writeStreamers(league, kept);
  }

  const isStreamer = useCallback(
    (player: TeamPlayer) => !player.reserve && streamerMarks.has(player.playerId),
    [streamerMarks],
  );

  const streaming = (team ?? []).some((player) => isStreamer(player));

  const maxWeeklyAdds = settings?.maxWeeklyAdds ?? null;
  /** The streamers and the free agents their spots fill from (Angular's `streamPool`). */
  const streamPool = useMemo<Streaming>(() => {
    if (!streaming) {
      return NO_STREAMING;
    }
    return {
      streamers: streamerMarks,
      freeAgents: ranked
        .filter((row) => row.scout.owner === null && row.player.availability === 'FREE_AGENT')
        .map((row) => pickupOf(row, units)),
      weeklyAdds: maxWeeklyAdds,
    };
  }, [streaming, streamerMarks, ranked, units, maxWeeklyAdds]);

  /** The roster weighed night by night over the rest of the season; null while anything is missing. */
  const valuation = useMemo(() => {
    if (!team || !slots || schedule.size === 0) {
      return null;
    }
    return valueLineup(team, slots, schedule, scoreOfOwn, nightWeights, streamPool);
  }, [team, slots, schedule, scoreOfOwn, nightWeights, streamPool]);

  /** Room for a pickup with nobody dropped: open roster spots, injured players to move to IR. */
  const room = useMemo<TeamRoom>(() => {
    if (!team) {
      return { openSpots: 0, toReserve: [] };
    }
    return teamRoom(team, settings?.rosterSlots ?? null, settings?.reserveSlots ?? {});
  }, [team, settings]);

  /** The user's players of the kind the positions pick, the cheapest to drop first. */
  const roster = useMemo<readonly RosterEntry[]>(() => {
    if (!team) {
      return [];
    }
    return team
      .filter(
        (player) =>
          shown === 'players' || player.type === (shown === 'goalies' ? 'goalie' : 'skater'),
      )
      .map((player) => {
        const row = ownScores.get(player.playerId);
        const value = valuation?.byPlayer.get(player.playerId) ?? null;
        const streamer = isStreamer(player);
        return {
          player,
          score: row?.score ?? null,
          value,
          delta: row?.delta ?? null,
          weighed:
            streamer || valuation === null || value === null || value.games > 0 || player.out,
          streamer,
        };
      })
      .sort(
        (a, b) =>
          Number(a.player.reserve) - Number(b.player.reserve) ||
          Number(a.score === null && !a.streamer) - Number(b.score === null && !b.streamer) ||
          Number(!a.weighed) - Number(!b.weighed) ||
          (a.value?.marginal ?? a.score ?? 0) - (b.value?.marginal ?? b.score ?? 0) ||
          (a.score ?? 0) - (b.score ?? 0),
      );
  }, [team, shown, ownScores, valuation, isStreamer]);

  /** The players a drop would usually be, the cheapest first. */
  const dropCandidates = useMemo<readonly RosterEntry[]>(
    () => roster.filter((entry) => canDrop(entry) && (entry.streamer || !entry.player.out)),
    [roster],
  );

  /** A full roster: a pickup costs a drop, so the drop is the question the room line asks. */
  const fullRoster = teamStatus === 'ready' && room.openSpots === 0 && room.toReserve.length === 0;

  /** Angular's `dropPicked`, a `linkedSignal` of the league: nobody, again for each league. */
  const [dropPicked, setDropPicked] = useLinkedState<string | null>([league], () => null);

  const pickedDrop = fullRoster ? dropPicked : null;
  const pickedEntry =
    pickedDrop === null ? undefined : roster.find((row) => row.player.playerId === pickedDrop);
  const drop: RosterEntry | null = pickedEntry && canDrop(pickedEntry) ? pickedEntry : null;

  /**
   * The room box, for the drop chip to bring back into view (Angular's `viewChild`): kept by the
   * callback the view hands the box as its ref, so the model the view reads holds no ref.
   */
  const roomBox = useRef<HTMLElement | null>(null);
  const holdRoomBox = useCallback((element: HTMLElement | null) => {
    roomBox.current = element;
  }, []);

  /** Angular's `rosterOpen` and `rosterAll`, `linkedSignal`s of the league: folded for each. */
  const [rosterOpen, setRosterOpen] = useLinkedState<boolean>([league], () => false);
  const [rosterAll, setRosterAll] = useLinkedState<boolean>([league], () => false);

  const dropChips = useMemo<readonly RosterEntry[]>(() => {
    const chips = dropCandidates.slice(0, DROP_CHIPS);
    return drop && !chips.includes(drop) ? [...chips, drop] : chips;
  }, [dropCandidates, drop]);

  const dropSurname = surname(drop?.player.name ?? '');

  const rosterFew = useMemo(() => {
    const few = new Set(dropCandidates.slice(0, DROP_CHIPS));
    if (drop) {
      few.add(drop);
    }
    return few;
  }, [dropCandidates, drop]);

  const rosterRows = useMemo<readonly RosterEntry[]>(() => {
    const held = roster.filter((entry) => !entry.player.reserve);
    return rosterAll ? held : held.filter((entry) => rosterFew.has(entry));
  }, [roster, rosterAll, rosterFew]);
  const rosterFoldable = roster.length > rosterFew.size;
  const rosterReserve = useMemo(() => roster.filter((entry) => entry.player.reserve), [roster]);
  const rosterUnweighed = rosterRows.some(
    (entry) => entry.value && entry.score !== null && !entry.weighed,
  );

  // --- The gains ---------------------------------------------------------------------------------

  /** What the lineup gains by each available player in the list: Angular's `gains`. */
  const gains = useMemo<ReadonlyMap<string, number | null> | null>(() => {
    if (teamStatus !== 'ready' || !team || !slots || schedule.size === 0) {
      return null;
    }
    if (drop === null && fullRoster) {
      return null;
    }
    // With a player to give, one another team holds is a one-for-one trade: the same question
    // as a pickup, him in and the drop out, so the same pricing answers it.
    const trading = drop !== null && tradesOffered;
    const pickups = filtered.filter(
      (row) => row.scout.owner === null || (trading && tradeable(row)),
    );
    if (pickups.length === 0) {
      return null;
    }
    const pricing = priceDrop(
      drop?.player ?? null,
      team,
      slots,
      schedule,
      scoreOfOwn,
      nightWeights,
      streamPool,
    );
    const answers = new Map<string, number | null>();
    for (const row of pickups) {
      answers.set(row.player.playerId, pricing.gainFor(pickupOf(row, units)));
    }
    return answers;
  }, [
    teamStatus,
    team,
    slots,
    schedule,
    drop,
    fullRoster,
    tradesOffered,
    filtered,
    units,
    scoreOfOwn,
    nightWeights,
    streamPool,
  ]);

  // --- The order of the list --------------------------------------------------------------------

  /** The order on screen: the one picked, while its column is still in the table. */
  let sort: ScoutSort = positionAdjusted ? SCOUT_ADJUSTED_ORDER : SCOUT_RANKED_ORDER;
  {
    const figures: ScoutSortKey[] = ['score', 'games', ...categories];
    if (shown !== 'goalies') {
      figures.push('toi');
    }
    const about: ScoutSortKey[] = ['name', 'rank', ...figures];
    if (compare) {
      about.push('delta', 'rise');
      for (const figure of figures) {
        if (figure !== 'score') {
          about.push(changeSortKey(figure as ChangeKey));
        }
      }
    }
    if (gains !== null) {
      about.push('gain');
    }
    if (positionAdjusted) {
      about.push('adjusted');
    }
    if (about.includes(sortPicked.key)) {
      sort = sortPicked;
    }
  }

  const sorted = useMemo(
    () => sortScout(filtered, sort, gains ?? undefined),
    [filtered, sort, gains],
  );

  // --- The pages of the list --------------------------------------------------------------------

  /** Another pool, other positions, another day or order is another list: its first page. */
  const [page, setPage] = useLinkedState<number>(
    [
      pool,
      showMine,
      nhlTeam,
      lineupRole,
      positions,
      movers,
      rankFloor,
      search,
      league,
      since,
      compare,
      sort,
    ],
    () => 0,
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / SCOUT_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = useMemo(
    () => sorted.slice(currentPage * SCOUT_PAGE_SIZE, (currentPage + 1) * SCOUT_PAGE_SIZE),
    [sorted, currentPage],
  );

  const first = currentPage * SCOUT_PAGE_SIZE + 1;
  const last = first + visible.length - 1;
  const rangeText =
    first === last ? `${first} of ${filtered.length}` : `${first}–${last} of ${filtered.length}`;

  /** The figure a change key is the change of, as the order note names it; empty for any other. */
  function changeName(key: ScoutSortKey): string {
    if (key === 'delta') {
      return scoreHeading;
    }
    if (key === 'rise') {
      return 'Rank';
    }
    const figure = changeOf(key);
    if (figure === 'games') {
      return 'Games';
    }
    if (figure === 'toi') {
      return 'Ice time';
    }
    return figure === null ? '' : STAT_FULL_NAMES[figure];
  }

  let orderText = '';
  if (sinceAnswer && sinceAnswer.kind !== 'NONE') {
    const what = changeName(sort.key);
    orderText = what ? `Sorted by the change in ${what} ${sinceLabel}` : '';
  }

  // --- The other side of a trade ----------------------------------------------------------------

  const rosters = useMemo(() => otherRosters(ranked), [ranked]);
  const rowsById = useMemo<ReadonlyMap<string, ScoutRow>>(
    () => new Map(ranked.map((row) => [row.player.playerId, row])),
    [ranked],
  );

  /** The other side of each trade on the page: Angular's `theirGains`, whose comment says why. */
  const theirGains = useMemo<ReadonlyMap<string, number | null> | null>(() => {
    if (!tradesOffered || drop === null || !slots || schedule.size === 0) {
      return null;
    }
    const targets = visible.filter(tradeable);
    if (targets.length === 0) {
      return null;
    }
    const given = rowsById.get(drop.player.playerId);
    const answers = new Map<string, number | null>();
    const score = (playerId: string) => rowsById.get(playerId)?.score ?? null;
    const weights: NightWeights =
      teamAnswer && units
        ? {
            worth: teamAnswer.worth,
            shares: (playerId) => {
              const row = rowsById.get(playerId);
              return row ? statShares(row.line, units) : null;
            },
          }
        : EVEN_NIGHTS;
    for (const row of targets) {
      const held = rosters.get(row.scout.owner?.teamName ?? '');
      const out = held?.find((player) => player.playerId === row.player.playerId);
      if (!given || !held || !out) {
        answers.set(row.player.playerId, null);
        continue;
      }
      const pricing = priceDrop(out, held, slots, schedule, score, weights, NO_STREAMING);
      answers.set(row.player.playerId, pricing.gainFor(pickupOf(given, units)));
    }
    return answers;
  }, [tradesOffered, drop, slots, schedule, visible, rowsById, teamAnswer, units, rosters]);

  // --- What stands where the list would be ------------------------------------------------------

  const noPlayers =
    !!league && !loading && !failure && !outOfSeason && (list?.players.length ?? 0) === 0;
  /** Whether the list is on the page: the room for a pickup is only worth a line above one. */
  const listReady = !failure && !loading && !outOfSeason && !noPlayers;

  const statusWho =
    (
      {
        available: 'No available player',
        fa: 'No free agent',
        waivers: 'No player on waivers',
        taken: 'No rostered player',
        all: 'No player',
      } as Record<string, string | undefined>
    )[pool] ?? `No player on ${pool.slice('team:'.length)}`;
  const positionsText = positions.size === 0 ? '' : ' at these positions';
  // The floor goes into the sentence's subject rather than its end: Angular's comment says why.
  const where = floor === null ? positionsText : `${positionsText} inside the top ${floor}`;
  let emptyText: string;
  switch (moversShown) {
    case 'risers':
      emptyText = `${statusWho}${where} has risen in the projection since the chosen day.`;
      break;
    case 'fallers':
      emptyText = `${statusWho}${where} has fallen in the projection since the chosen day.`;
      break;
    default:
      emptyText = search.trim()
        ? `${statusWho}${where} matches the search.`
        : `${statusWho}${where} has a projection.`;
  }

  // --- What the reader does ---------------------------------------------------------------------

  /** The comparison on, the list in the order it was already in: Angular's `switchOn`. */
  function switchOn(): void {
    if (!compare) {
      setSortPicked(sort);
      setCompare(true);
      setLensPicked('value');
    }
  }

  /** Off: today's projection alone. The day is kept, so Off and back lands on the same one. */
  function clearCompare(): void {
    setCompare(false);
  }

  function toggleCompare(): void {
    if (compare) {
      clearCompare();
    } else {
      switchOn();
    }
  }

  /** The preseason (null) or a day picked: the comparison on, against that. */
  function pickSince(day: string | null): void {
    setSince(day);
    switchOn();
  }

  /** The headings to sort by the figures or their changes; the column read stays the column. */
  function pickLens(picked: ScoutLens): void {
    if (picked === lens) {
      return;
    }
    setLensPicked(picked);
    setSortPicked(sortInLens(sort, picked, positionAdjusted));
  }

  /** Angular's `togglePositionAdjusted`, whose comment says which order each way opens on. */
  function togglePositionAdjusted(): void {
    const on = !positionAdjusted;
    setPositionAdjustedPicked(on);
    if (on && sortPicked.key === SCOUT_RANKED_ORDER.key && sortPicked.descending) {
      setSortPicked(SCOUT_ADJUSTED_ORDER);
    }
  }

  /** Risers or Fallers pressed: that way only, or, pressed again, everyone. */
  function toggleMovers(which: Exclude<ScoutMovers, 'all'>): void {
    setMovers((now) => (now === which ? 'all' : which));
  }

  function onPool(event: { readonly target: EventTarget | null }): void {
    setPool((event.target as HTMLSelectElement).value as ScoutPool);
  }

  function onNhlTeam(event: { readonly target: EventTarget | null }): void {
    const value = (event.target as HTMLSelectElement).value;
    setNhlTeam(value || null);
  }

  function onLineupRole(event: { readonly target: EventTarget | null }): void {
    const value = (event.target as HTMLSelectElement).value;
    setLineupRole(isLineupRole(value) ? value : null);
  }

  function toggleShowMine(): void {
    setShowMine((on) => !on);
  }

  function onSearch(event: { readonly target: EventTarget | null }): void {
    setSearch((event.target as HTMLInputElement).value);
  }

  function togglePosition(position: FreeAgentPosition): void {
    setPositions((now) => {
      const next = new Set(now);
      if (!next.delete(position)) {
        next.add(position);
      }
      return next;
    });
  }

  function clearPositions(): void {
    setPositions(new Set());
  }

  /** Picks the four skater positions at once; pressed again, goes back to everyone. */
  function toggleAllSkaters(): void {
    setPositions(allSkaters ? new Set() : new Set(PLANNER_POSITIONS));
  }

  /** Angular's `leaveGainOrder`: an order by the gain was the pick's doing, not the reader's. */
  function leaveGainOrder(): void {
    if (sortPicked.key === 'gain') {
      setSortPicked(positionAdjusted ? SCOUT_ADJUSTED_ORDER : SCOUT_RANKED_ORDER);
    }
  }

  /** Picks him as the drop, or lets him go again when he is the one picked. */
  function pickDrop(playerId: string): void {
    const picking = dropPicked !== playerId;
    setDropPicked(picking ? playerId : null);
    if (picking) {
      setSortPicked(SCOUT_GAIN_ORDER);
    } else {
      leaveGainOrder();
    }
  }

  /** The drop chip's cross: nobody is the drop, and the list goes back to its own order. */
  function clearDrop(): void {
    setDropPicked(null);
    leaveGainOrder();
  }

  /** The drop chip's words: the whole roster unfolded under the room line, and scrolled to. */
  function changeDrop(): void {
    setRosterOpen(true);
    setRosterAll(true);
    roomBox.current?.scrollIntoView({ block: 'start' });
  }

  /** "Show all" on the room line: the whole roster unfolded, any row of it to be picked. */
  function toggleRoster(): void {
    const open = !rosterOpen;
    setRosterOpen(open);
    if (open) {
      setRosterAll(true);
    }
  }

  function toggleRosterAll(): void {
    setRosterAll(!rosterAll);
  }

  /** Sorts the whole list by a column, best first; the same column again turns it round. */
  const sortBy = useCallback(
    (key: ScoutSortKey) => setSortPicked(nextScoutSort(sort, key)),
    [sort],
  );

  function goToPage(target: number): void {
    setPage(Math.max(0, Math.min(target, pageCount - 1)));
  }

  function retryTeam(): void {
    void teamQuery.refetch();
  }

  function retry(): void {
    if (settingsError) {
      void settingsQuery.refetch();
    }
    if (scoutError) {
      void scoutQuery.refetch();
    }
  }

  // --- How figures read -------------------------------------------------------------------------

  function formatScore(score: number | null): string {
    if (score === null) {
      return '';
    }
    return score.toFixed(scoringType === 'points' ? 1 : 2);
  }

  /** "+2.4" / "-1.1" for a change in score. */
  function formatDelta(delta: number | null): string {
    if (delta === null) {
      return '';
    }
    const text = delta.toFixed(scoringType === 'points' ? 1 : 2);
    return delta > 0 ? `+${text}` : text;
  }

  /** "143.1": what his going costs the lineup, as his chip and his row say it. */
  function dropCost(entry: RosterEntry): string {
    return formatScore(entry.value?.marginal ?? null);
  }

  /** "Drop Mine 203, Streamer, costs 5.0": the chip read as one phrase. */
  function dropChipLabel(entry: RosterEntry): string {
    let tag = '';
    if (entry.streamer) {
      tag = ', Streamer';
    } else if (entry.player.out) {
      tag = `, ${entry.player.injuryStatus ?? 'Out'}`;
    }
    return `Drop ${entry.player.name}, ${entry.player.positions.join('/')}${tag}, costs ${dropCost(entry)}`;
  }

  /** "1 open roster spot", "2 open roster spots". */
  function openSpotsText(count: number): string {
    return count === 1 ? '1 open roster spot' : `${count} open roster spots`;
  }

  /** "48 / 71": the nights he starts, of the nights his club plays; none for a streamer. */
  function starts(entry: RosterEntry): string {
    if (!entry.value || !entry.weighed || entry.streamer) {
      return '';
    }
    return `${entry.value.starts} / ${entry.value.games}`;
  }

  return {
    // The league
    platform,
    setPlatform,
    espnLeague,
    setEspnLeague,
    league,
    // The comparison
    compare,
    today,
    since,
    setSince,
    lens,
    sinceAnswer,
    sinceCaption: sinceCaptionText,
    earliestKept,
    sinceLabel,
    toggleCompare,
    pickSince,
    clearCompare,
    pickLens,
    // The resources
    loading,
    failure,
    retry,
    retryTeam,
    outOfSeason,
    listReady,
    noPlayers,
    // Scoring
    scoringType,
    scoreHeading,
    scoreTip,
    dropCostTip,
    categories,
    // Whose players
    pool,
    setPool,
    showMine,
    nhlTeam,
    lineupRole,
    lineupRoleGroups: LINEUP_ROLE_GROUPS,
    lineupSeenOn,
    movers,
    setMovers,
    search,
    setSearch,
    rankFloor,
    rosteredDepth,
    rankedCount,
    setRankFloor: (depth: number) => setRankFloor(depth),
    clearRankFloor: () => setRankFloor(null),
    toggleMovers,
    onPool,
    onNhlTeam,
    onLineupRole,
    toggleShowMine,
    onSearch,
    positionOptions: FREE_AGENT_POSITIONS,
    positions,
    togglePosition,
    clearPositions,
    allSkaters,
    toggleAllSkaters,
    shown,
    ranked,
    positionAdjusted,
    positionAdjustedOffered,
    tradesOffered,
    togglePositionAdjusted,
    leagueTeams,
    nhlTeams,
    poolShowsMine,
    columnScope,
    risingCount,
    filtered,
    // The user's team
    teamStatus,
    teamFailure,
    slotsKnown,
    toggleStreamer,
    streaming,
    valuation,
    room,
    roster,
    canDrop,
    dropCandidates,
    drop,
    pickDrop,
    clearDrop,
    holdRoomBox,
    changeDrop,
    dropChips,
    fullRoster,
    dropSurname,
    dropCost,
    dropChipLabel,
    rosterOpen,
    toggleRoster,
    rosterAll,
    toggleRosterAll,
    rosterRows,
    rosterFoldable,
    rosterReserve,
    rosterUnweighed,
    starts,
    // The order and the pages
    sort,
    sortBy,
    sorted,
    emptyText,
    pageCount,
    currentPage,
    visible,
    rangeText,
    orderText,
    goToPage,
    // The gains
    gains,
    theirGains,
    openSpotsText,
    formatScore,
    formatDelta,
  };
}

/** What the page draws, as Angular's template reads its component. */
export type PlayerScoutModel = ReturnType<typeof usePlayerScout>;
