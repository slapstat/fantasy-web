import { skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PlannerMyTeamResponse } from '../../../src/app/api/models/planner-my-team-response';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_SCORING_COLUMNS,
  DEFAULT_STAT_WEIGHTS,
} from '../../../src/app/draft-projection/projection-defaults';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../src/app/draft-projection/projection-settings-section/model';
import type { ScoredProjection, ScoringType } from '../../../src/app/models/projection.model';
import type { ScoringStatKey } from '../../../src/app/models/stat-key.model';
import { scoreTeam } from '../../../src/app/player-scout/drop-candidates';
import { toScoutTeam } from '../../../src/app/services/player-scout';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionRanking } from '../../../src/app/services/projection-ranking';
import {
  byLineupNow,
  gameLabel,
  makeRoom,
  type Room,
  START_BENCH_DAYS_AHEAD,
  type StartBenchRow,
  startBenchDay,
} from '../../../src/app/start-bench/start-bench-lineup';
import { teamsByKey, WEEK_DECIMALS } from '../../../src/app/streamer-planner/planner-free-agents';
import { rosterPlayers } from '../../../src/app/streamer-planner/planner-roster';
import {
  addDays,
  clampDate,
  formatDay,
  hockeyNight,
  isIsoDate,
  weekdayName,
} from '../../../src/app/streamer-planner/planner-schedule';
import { buildFlags } from '../../features/build-flags';
import { espnLeagueSettings, yahooLeagueSettings } from '../../leagues/league-api';
import { type ChosenLeague, leagueChoice } from '../../leagues/league-choice';
import { authGuard, startBenchEnabledGuard } from '../../session/guards';
import { useBoundValue } from '../../shared/bound-value';
import { moduleClasses } from '../../shared/class-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { useHeldError } from '../../shared/held-error';
import { Icon } from '../../shared/icon/icon';
import { LeagueField } from '../../shared/league-field/league-field';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';
import type { Platform } from '../../shared/platform-tabs/platform-tabs';
import { PositionChips } from '../../shared/position-chips/position-chips';
import { TeamLogo } from '../../shared/team-logo/team-logo';
import { Tooltip } from '../../shared/tooltip/tooltip';
import { useYahooLeaguePicker, YahooLeaguePickerProvider } from '../../shared/yahoo-league-picker';
import type { Route } from './+types/start-bench';
import {
  startBenchKeys,
  startBenchMyTeam,
  startBenchRestOfSeason,
  streamerPlannerTeams,
} from './start-bench-api';
import styles from './start-bench.module.css';

const cx = moduleClasses(styles);

/**
 * Angular's route guards for `/start-bench`, in its order (`authGuard`, then
 * `startBenchEnabledGuard`), before the page is drawn (`session/guards.ts`).
 */
export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await authGuard(request);
  return startBenchEnabledGuard();
}

/** The ranking engine, one for the page as Angular's root injector holds one. */
const ranking = new ProjectionRanking(new ProjectionCalculation());

/** A scored line's worth: fantasy points in a points league, a z-score in a category one. */
function scoreOf(scoringType: ScoringType, entry: ScoredProjection): number {
  return scoringType === 'points' ? entry.score.fantasyPoints : entry.score.zScore;
}

/** "Start Kakko and Blake." "Sit Hedman." */
function joinNames(names: readonly string[]): string {
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function namesText(rows: readonly StartBenchRow[]): string {
  return joinNames(rows.map((row) => row.player.name));
}

function gameText(row: StartBenchRow): string {
  return row.game ? gameLabel(row.game) : 'No game';
}

/** The slot as the platform names it, the bench as "Bench". */
function slotText(slot: string | null): string {
  if (!slot || ['BN', 'BE', 'BENCH'].includes(slot.toUpperCase())) {
    return 'Bench';
  }
  return slot;
}

/** Why a player who sits in the suggestion sits: he has no game, is out, or is beaten to the seat. */
function sitReason(row: StartBenchRow): string {
  if (row.now === 'reserve') {
    return row.nowSlot ?? 'IR';
  }
  if (row.player.out && !row.clearedByModel) {
    return 'Out';
  }
  if (!row.game) {
    return 'No game';
  }
  return 'Bench';
}

/**
 * How the roster makes room for the players activated from injured reserve, in a sentence: the
 * open spot, the injured player to move to IR, the player to drop, or, before the rest of the
 * season has landed, only that a spot is needed.
 */
function roomText(room: Room | null, count: number): string {
  if (count === 0) {
    return '';
  }
  if (!room) {
    return 'That takes a roster spot: drop a player or move an injured one to IR.';
  }
  const parts: string[] = [];
  if (room.openSpots > 0) {
    const spots = room.openSpots === 1 ? 'an open spot' : `${room.openSpots} open spots`;
    parts.push(
      room.openSpots === count
        ? 'Your roster has an open spot for it.'
        : `Your roster has ${spots}.`,
    );
  }
  if (room.toReserve.length > 0) {
    parts.push(`Move ${joinNames(room.toReserve.map((p) => p.name))} to IR to make room.`);
  }
  if (room.drops.length > 0) {
    parts.push(`Drop ${joinNames(room.drops.map((row) => row.player.name))} to make room.`);
  }
  if (room.short > 0) {
    parts.push('Every other drop costs you tonight: pick one yourself.');
  }
  return parts.join(' ');
}

/**
 * The goalies Daily Faceoff's starting goalies page names for the day, and how sure it is: a
 * confirmed starter's chance is the whole night, and the row says why rather than show a bare
 * 100%.
 */
function startersOn(
  team: PlannerMyTeamResponse | null,
  date: string,
): ReadonlyMap<string, 'confirmed' | 'likely'> {
  const named = new Map<string, 'confirmed' | 'likely'>();
  for (const line of team?.lines ?? []) {
    const starter = line.nights?.find((night) => night.date === date)?.starter;
    if (starter) {
      named.set(line.playerId, starter);
    }
  }
  return named;
}

/** A goalie's chance to start, the one thing that decides whether his night counts. */
function startChance(
  row: StartBenchRow,
  starters: ReadonlyMap<string, 'confirmed' | 'likely'>,
): string | null {
  if (row.player.type !== 'goalie' || !row.game || row.expectedGames === null) {
    return null;
  }
  const chance = `${Math.round(Math.min(1, row.expectedGames) * 100)}% to start`;
  switch (starters.get(row.player.playerId)) {
    case 'confirmed':
      return 'Confirmed starter';
    case 'likely':
      return `Likely starter, ${chance}`;
    default:
      return chance;
  }
}

/** The seat the suggestion gives a player, or why he sits; nothing for one it benches. */
function SuggestedSlot({ row }: { readonly row: StartBenchRow }) {
  if (row.suggested) {
    return <span className={cx('slot-pill')}>{row.suggested}</span>;
  }
  if (row.change !== 'bench') {
    return <span className={cx('slot-pill', 'slot-pill--bench')}>{sitReason(row)}</span>;
  }
  return null;
}

/** The move the suggestion makes with a player: start (or activate) him, or bench him. */
function Move({ row }: { readonly row: StartBenchRow }) {
  if (row.change === 'start') {
    return (
      <span className={cx('move', 'move--start')}>
        <Icon name="arrow-up" size={14} />
        {row.activate ? 'Activate' : 'Start'}
      </span>
    );
  }
  if (row.change === 'bench') {
    return (
      <span className={cx('move', 'move--bench')}>
        <Icon name="arrow-down" size={14} />
        Bench
      </span>
    );
  }
  return null;
}

/**
 * Start/Bench (`/start-bench`): Angular's `StartBenchComponent`, whose comment says what the page
 * is — the user's lineup for one day and the one the model would set — and how it reads the day,
 * the league and the suggestion. The page has a Yahoo league picker of its own, as Angular's
 * `providers: [YahooLeaguePicker]` gives it one.
 */
export default function StartBench() {
  return (
    <YahooLeaguePickerProvider>
      <StartBenchPage />
    </YahooLeaguePickerProvider>
  );
}

function StartBenchPage() {
  const picker = useYahooLeaguePicker();
  const { start } = picker;
  // Angular's constructor: the picker starts as the page opens.
  useEffect(() => start(), [start]);

  // --- The day --------------------------------------------------------------------------------

  /** Today's games, as the NHL counts the night (Angular's `PLANNER_TODAY`). */
  const [today] = useState(() => hockeyNight());
  const lastDay = addDays(today, START_BENCH_DAYS_AHEAD);

  /** The day on screen: today's games until another is picked. */
  const [date, setDate] = useState(today);
  const dateField = useBoundValue<HTMLInputElement>(date);

  const isToday = date === today;
  const canGoBack = date > today;
  const canGoForward = date < lastDay;

  /** "Today, Tue Oct 13", "Wed Oct 14". */
  const day = `${weekdayName(date)} ${formatDay(date)}`;
  const dayLabel = date === today ? `Today, ${day}` : day;

  /** A date typed or picked, held to today and the month ahead; anything else is ignored. */
  const pickDate = (value: string) => {
    if (!isIsoDate(value)) {
      return;
    }
    setDate(clampDate(value, today, lastDay));
  };

  const step = (days: number) => pickDate(addDays(date, days));

  // React's onChange is the `input` event; Angular's `(change)` is the native one, which a date
  // field fires once a date is picked or typed in full.
  const latestPickDate = useRef(pickDate);
  useLayoutEffect(() => {
    latestPickDate.current = pickDate;
  });
  useEffect(() => {
    const field = dateField.current;
    if (!field) {
      return undefined;
    }
    const onChange = () => latestPickDate.current(field.value);
    field.addEventListener('change', onChange);
    return () => field.removeEventListener('change', onChange);
  }, [dateField]);

  // --- The league, picked as the planner picks it ---------------------------------------------

  const espnOffered = buildFlags.espnLeaguesEnabled;
  const [remembered] = useState(() => leagueChoice.league.get());

  const [platform, setPlatform] = useState<Platform>(() =>
    espnOffered && remembered?.platform === 'ESPN' ? 'espn' : 'yahoo',
  );
  const [espnLeague, setEspnLeague] = useState<ChosenLeague | null>(() =>
    espnOffered && remembered?.platform === 'ESPN' ? remembered : null,
  );

  let league: ChosenLeague | null;
  if (platform === 'espn') {
    league = espnLeague;
  } else {
    const key = picker.selectedKey;
    league = key
      ? { platform: 'YAHOO', leagueId: key, name: picker.selectedLeague()?.name ?? key }
      : null;
  }

  // --- What is read -----------------------------------------------------------------------------

  // Each read is keyed by what Angular's resource takes as its params, compared by value as
  // Angular's `league` is (platform and id), and made afresh on each visit (`gcTime: 0`).
  const teamKey = startBenchKeys.myTeam(league, date);
  const teamQuery = useQuery({
    queryKey: teamKey,
    queryFn: league
      ? () => startBenchMyTeam({ platform: league.platform, leagueId: league.leagueId, date })
      : skipToken,
    gcTime: 0,
  });

  const settingsKey = startBenchKeys.settings(league);
  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: league
      ? () =>
          league.platform === 'YAHOO'
            ? yahooLeagueSettings(league.leagueId)
            : espnLeagueSettings(league.leagueId)
      : skipToken,
    gcTime: 0,
  });

  /**
   * The roster with the model's rest of the season, read once a league: it names the player to drop
   * when a healthy one comes off injured reserve. Its failure costs the drop's name, never the page.
   */
  const restOfSeasonQuery = useQuery({
    queryKey: startBenchKeys.restOfSeason(league),
    queryFn: league
      ? () =>
          startBenchRestOfSeason({ platform: league.platform, leagueId: league.leagueId }).then(
            toScoutTeam,
          )
      : skipToken,
    gcTime: 0,
  });

  /** Every club's games that day: who plays, against whom, home or away. */
  const scheduleKey = startBenchKeys.schedule(league ? date : null);
  const scheduleQuery = useQuery({
    queryKey: scheduleKey,
    queryFn: league ? () => streamerPlannerTeams({ start: date, end: date }) : skipToken,
    gcTime: 0,
  });

  // An Angular resource is loading again while it reloads, as a query is fetching.
  const loading = teamQuery.isFetching || settingsQuery.isFetching || scheduleQuery.isFetching;

  const teamError = useHeldError(teamQuery, teamKey);
  const settingsError = useHeldError(settingsQuery, settingsKey);
  const scheduleError = useHeldError(scheduleQuery, scheduleKey);
  const failure: unknown = teamError ?? settingsError ?? scheduleError;

  const retry = () => {
    if (teamError) {
      void teamQuery.refetch();
    }
    if (settingsError) {
      void settingsQuery.refetch();
    }
    if (scheduleError) {
      void scheduleQuery.refetch();
    }
  };

  const team = teamQuery.data ?? null;
  const settings = settingsQuery.data ?? null;
  const schedule = scheduleQuery.data ?? null;
  const restOfSeason = restOfSeasonQuery.data ?? null;

  const teamName = team?.teamName ?? null;

  /** A league the user only follows, or an ESPN league read without his cookies. */
  const notFound = team?.found === false;

  const emptyRoster = !!team?.found && team.players.length === 0;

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
    }),
    [settings],
  );

  const scoringType = scoring.scoringType;

  /**
   * Each player's line for the day scored by the league's settings, among the user's own players:
   * fantasy points in a points league, a z-score measured from an empty night in a category one,
   * so a player with no game scores nought rather than below the average.
   */
  const scores = useMemo<ReadonlyMap<string, number>>(() => {
    if (!team?.found) {
      return new Map();
    }
    const players = rosterPlayers(team);
    if (players.length === 0) {
      return new Map();
    }
    const scored = new Map<number, number>();
    for (const entry of ranking.rankOverall({
      projections: players.map((player) => player.projection),
      scoringType: scoring.scoringType,
      statWeights: scoring.statWeights,
      activeScoringColumns: scoring.activeScoringColumns,
      leagueSize: DEFAULT_LEAGUE_SIZE,
      rosterSlots: DEFAULT_ROSTER_SLOTS,
      // One night is one game at most: the season minimum would rank every goalie out.
      minGoalieGames: 0,
      decimalSettings: WEEK_DECIMALS,
      zScoreOrigin: 'empty',
    })) {
      scored.set(entry.projection.playerId, scoreOf(scoring.scoringType, entry));
    }
    return new Map(
      players.map((player) => [player.playerId, scored.get(player.projection.playerId) ?? 0]),
    );
  }, [team, scoring]);

  /** The day's lineup, now and as suggested; null until everything it needs has landed. */
  const lineupDay = useMemo(() => {
    if (!team?.found || !schedule) {
      return null;
    }
    const expected = new Map(team.lines.map((line) => [line.playerId, line.expectedGames]));
    return startBenchDay(
      team.players,
      settings?.rosterSlots ?? DEFAULT_ROSTER_SLOTS,
      teamsByKey(schedule.teams),
      date,
      scores,
      expected,
    );
  }, [team, settings, schedule, date, scores]);

  /**
   * How the roster makes room for the players the suggestion activates from injured reserve: an
   * open spot, an injured player moved to the reserve slot they leave, or a drop, the player the
   * team loses least by over the rest of the season as FA Scout ranks it. Null while the rest of the
   * season has not landed, or failed: the page then says a spot is needed without naming one.
   */
  const room = useMemo<Room | null>(() => {
    if (!lineupDay || lineupDay.activations.length === 0 || !restOfSeason?.found) {
      return null;
    }
    const scored = scoreTeam(
      restOfSeason.players,
      [],
      (projections) =>
        ranking.rankOverall({
          projections,
          scoringType: scoring.scoringType,
          statWeights: scoring.statWeights,
          activeScoringColumns: scoring.activeScoringColumns,
          leagueSize: DEFAULT_LEAGUE_SIZE,
          rosterSlots: DEFAULT_ROSTER_SLOTS,
          minGoalieGames: 0,
          decimalSettings: DEFAULT_DECIMAL_SETTINGS,
        }),
      (entry) => scoreOf(scoring.scoringType, entry),
    );
    const teamScores = new Map(
      scored.flatMap((row) => (row.score === null ? [] : [[row.player.playerId, row.score]])),
    ) as ReadonlyMap<string, number>;
    return makeRoom(
      lineupDay,
      restOfSeason.players,
      teamScores,
      settings?.rosterSlots ?? DEFAULT_ROSTER_SLOTS,
      settings?.reserveSlots ?? {},
    );
  }, [lineupDay, restOfSeason, settings, scoring]);

  /** The players to drop, by id, for their rows to say so. */
  const dropIds = new Set((room?.drops ?? []).map((row) => row.player.playerId));

  /** The rows as the lineup reads now: the players starting, slot by slot, then bench, then IR. */
  const rows = byLineupNow(lineupDay?.rows ?? []);

  /** No club of the user's plays that day. */
  const nobodyPlays = lineupDay?.playing === 0;

  const changes = lineupDay ? lineupDay.starts.length + lineupDay.benches.length : 0;

  /** "+3.4 projected points", only in a points league, where a difference has a unit. */
  const gain = lineupDay?.gain;
  const gainText =
    scoringType !== 'points' || gain === null || gain === undefined || gain <= 0
      ? null
      : `+${gain.toFixed(1)} projected fantasy points`;

  const starters = startersOn(team, date);

  const formatScore = (score: number | null): string => {
    if (score === null) {
      return '–';
    }
    return score.toFixed(scoringType === 'points' ? 1 : 2);
  };

  let content = null;
  if (!league) {
    content = <p className={cx('prompt')}>Select a league above to see your lineup.</p>;
  } else if (failure) {
    content = <ErrorState title="Couldn't load your lineup" error={failure} onRetry={retry} />;
  } else if (loading) {
    content = <LoadingIndicator />;
  } else if (notFound) {
    content = <p className={cx('empty')}>You have no team in this league.</p>;
  } else if (emptyRoster) {
    content = <p className={cx('empty')}>Your team has no players yet.</p>;
  } else if (lineupDay) {
    content = (
      <>
        {nobodyPlays && (
          <p className={cx('summary')}>
            <Icon name="info" size={16} />
            <span>None of your players has a game on this day.</span>
          </p>
        )}
        {!nobodyPlays && changes === 0 && (
          <p className={cx('summary', 'summary--best')}>
            <Icon name="check-circle" size={16} />
            <span>Your lineup is already the best one for this day.</span>
          </p>
        )}
        {!nobodyPlays && changes > 0 && (
          <div className={cx('summary', 'summary--moves')}>
            <Icon name="arrow-left-right" size={16} />
            <div>
              {lineupDay.starts.length > 0 && (
                <p>
                  Start <strong>{namesText(lineupDay.starts)}</strong>.
                </p>
              )}
              {lineupDay.benches.length > 0 && (
                <p>
                  Bench <strong>{namesText(lineupDay.benches)}</strong>.
                </p>
              )}
              {lineupDay.activations.length > 0 && (
                <p className={cx('activate')}>
                  Activate <strong>{namesText(lineupDay.activations)}</strong>
                  {` from injured reserve first. ${roomText(room, lineupDay.activations.length)}`}
                </p>
              )}
              {gainText && <p className={cx('gain')}>{gainText}</p>}
            </div>
          </div>
        )}
        <p className={cx('note')}>
          {`${lineupDay.playing} of your players have a game, for ${lineupDay.spots} lineup spots.`}
        </p>

        <div className={cx('table-wrap')}>
          <table className={cx('lineup')}>
            <thead>
              <tr>
                <th scope="col">Now</th>
                <th scope="col">Player</th>
                <th scope="col" className={cx('game-col')}>
                  Game
                </th>
                <th scope="col" className={cx('num')}>
                  Proj
                </th>
                <th scope="col">Suggested</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const chance = startChance(row, starters);
                return (
                  <tr
                    key={row.player.playerId}
                    className={
                      cx(
                        row.change === 'start' && 'row--start',
                        row.change === 'bench' && 'row--bench',
                        (!row.game || (row.player.out && !row.clearedByModel)) && 'row--idle',
                      ) || undefined
                    }
                  >
                    <td className={cx('slot')}>
                      <span className={cx('slot-pill', row.now !== 'lineup' && 'slot-pill--bench')}>
                        {slotText(row.nowSlot)}
                      </span>
                    </td>
                    <td className={cx('player')}>
                      <span className={cx('player-cell')}>
                        <TeamLogo
                          className={cx('logo')}
                          team={row.player.teamAbbrev}
                          alt={row.player.teamAbbrev ?? ''}
                        />
                        <span className={cx('player-text')}>
                          <span className={cx('player-line')}>
                            <span className={cx('player-name')}>{row.player.name}</span>
                            <PositionChips positions={row.player.positions} />
                            {row.player.injuryStatus && (
                              <span className={cx('tag', 'tag--injury')}>
                                {row.player.injuryStatus}
                              </span>
                            )}
                            {row.clearedByModel && (
                              <Tooltip text="Cleared but still on IR; projected to play tonight">
                                <span className={cx('tag', 'tag--cleared')}>Expected back</span>
                              </Tooltip>
                            )}
                          </span>
                          {/* On a phone the game column is folded in here, so the suggestion fits. */}
                          <span className={cx('player-game')}>
                            {` ${gameText(row)} `}
                            {chance && ` · ${chance} `}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className={cx('game', 'game-col')}>
                      {` ${gameText(row)} `}
                      {chance && <span className={cx('chance')}>{chance}</span>}
                    </td>
                    <td className={cx('num')}>{row.game ? formatScore(row.score) : ''}</td>
                    <td className={cx('suggested')}>
                      <SuggestedSlot row={row} />
                      <Move row={row} />
                      {dropIds.has(row.player.playerId) && (
                        <span className={cx('move', 'move--drop')}>
                          <Icon name="user-minus" size={14} />
                          Drop
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <app-start-bench>
      <div className={cx('start-bench')}>
        <header className={cx('hero')}>
          <h1>Start/Bench</h1>
          <p className={cx('lede')}>Who to start on a given day, by the AI projection.</p>
        </header>

        <section className={cx('card')} aria-labelledby="lineup-title">
          <div className={cx('card-head')}>
            <h2 id="lineup-title" className={cx('card-title')}>
              <Icon name="users" />
              {'Lineup '}
              {teamName && <span className={cx('team-name')}>{teamName}</span>}
            </h2>
          </div>

          <div className={cx('controls')}>
            <LeagueField
              className={cx('league')}
              platform={platform}
              onPlatformChange={setPlatform}
              espnLeague={espnLeague}
              onEspnLeagueChange={setEspnLeague}
            />

            <div className={cx('day')} role="group" aria-label="Day">
              <button
                type="button"
                className={cx('btn btn-secondary btn-sm day-step')}
                aria-label="Previous day"
                disabled={!canGoBack}
                onClick={() => step(-1)}
              >
                <Icon name="chevron-left" size={16} />
              </button>
              <label className={cx('day-pick')}>
                <span className={cx('day-label')}>{dayLabel}</span>
                <input
                  ref={dateField}
                  type="date"
                  className={cx('day-input')}
                  aria-label="Pick a day"
                  min={today}
                  max={lastDay}
                />
              </label>
              <button
                type="button"
                className={cx('btn btn-secondary btn-sm day-step')}
                aria-label="Next day"
                disabled={!canGoForward}
                onClick={() => step(1)}
              >
                <Icon name="chevron-right" size={16} />
              </button>
              {!isToday && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDate(today)}
                >
                  Today
                </button>
              )}
            </div>
          </div>

          {content}
        </section>
      </div>
    </app-start-bench>
  );
}
