import type { ClubGames } from '../../../src/app/api/models/club-games';
import type { FreeAgentListResponse } from '../../../src/app/api/models/free-agent-list-response';
import type { PlannerCrease } from '../../../src/app/api/models/planner-crease';
import type { PlannerMyTeamResponse } from '../../../src/app/api/models/planner-my-team-response';
import type { PlannerRosterPlayer } from '../../../src/app/api/models/planner-roster-player';
import type { PlannerWeeksResponse } from '../../../src/app/api/models/planner-weeks-response';
import type { PlayerRoleChangeResponse } from '../../../src/app/api/models/player-role-change-response';
import type { PlayerScoutListResponse } from '../../../src/app/api/models/player-scout-list-response';
import type { PlayerScoutTeamResponse } from '../../../src/app/api/models/player-scout-team-response';
import type { PlayerSplitResponse } from '../../../src/app/api/models/player-split-response';
import type { RoleChangeListResponse } from '../../../src/app/api/models/role-change-list-response';
import type { ScheduledGame } from '../../../src/app/api/models/scheduled-game';
import type { ScheduleStrengthResponse } from '../../../src/app/api/models/schedule-strength-response';
import type { ScoutMyTeamResponse } from '../../../src/app/api/models/scout-my-team-response';
import type { ScoutRosterPlayer } from '../../../src/app/api/models/scout-roster-player';
import type { SplitSeasonListResponse } from '../../../src/app/api/models/split-season-list-response';
import { addDays, datesBetween, SEASON_START_YEAR, TODAY } from '../clock.ts';
import { round, seeded } from '../random.ts';
import { CLUBS, GOALIES, INJURED, SKATERS } from './players.ts';
import { LEAGUE_TEAMS, leagueDraft } from './leagues.ts';

/**
 * Everything the in-season pages read: the schedule, the reader's roster, the free agents, the
 * rest-of-season lines and the measured ice time. All of it is derived from the pool and a
 * seeded schedule, the same on every run.
 */

/** The regular season the schedule covers. */
const SEASON_FIRST_NIGHT = '2026-10-06';
const SEASON_LAST_NIGHT = '2027-04-15';

/** The categories the league scores, in its order. */
export const LEAGUE_CATEGORIES = [
  'goals',
  'assists',
  'ppp',
  'sog',
  'hits',
  'blocks',
  'w',
  'sv',
  'ga',
  'sho',
];

interface Game {
  date: string;
  home: string;
  away: string;
}

/** A night's games: an even share of the clubs, paired from a seed of the date. */
function gamesOn(date: string): Game[] {
  const random = seeded(Number(date.replaceAll('-', '')));
  const clubs = [...CLUBS].sort(() => random() - 0.5);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  // Tuesday, Thursday and Saturday are the busy nights; the rest are off-nights.
  const busy = weekday === 2 || weekday === 4 || weekday === 6;
  const count = busy ? 10 + Math.floor(random() * 5) : 2 + Math.floor(random() * 5);
  const games: Game[] = [];
  for (let index = 0; index < count * 2 && index + 1 < clubs.length; index += 2) {
    games.push({ date, home: clubs[index], away: clubs[index + 1] });
  }
  return games;
}

const OFF_NIGHT_MAX_GAMES = 8;

function worth(random: () => number): number {
  return round(0.85 + 0.3 * random(), 3);
}

export function plannerWeeks(): PlannerWeeksResponse {
  const weeks: PlannerWeeksResponse['weeks'] = [];
  // Weeks run Monday to Sunday; the first is the one the season opens in.
  let start = '2026-10-05';
  let week = 1;
  let currentWeek: number | undefined;
  while (start <= SEASON_LAST_NIGHT) {
    const end = addDays(start, 6);
    const games = datesBetween(start, end)
      .filter((date) => date >= SEASON_FIRST_NIGHT && date <= SEASON_LAST_NIGHT)
      .reduce((sum, date) => sum + gamesOn(date).length, 0);
    weeks.push({ week, start, end, games });
    if (TODAY >= start && TODAY <= end) {
      currentWeek = week;
    }
    start = addDays(start, 7);
    week++;
  }
  return { season: SEASON_START_YEAR, currentWeek, weeks };
}

export function scheduleStrength(start: string, end: string): ScheduleStrengthResponse {
  const random = seeded(Number(start.replaceAll('-', '')) + Number(end.replaceAll('-', '')));
  const dates = datesBetween(start, end);
  const nights = dates.map((date) => {
    const games = gamesOn(date).length;
    return { date, games, offNight: games <= OFF_NIGHT_MAX_GAMES };
  });
  const teams = CLUBS.map((team) => {
    const schedule: ScheduledGame[] = [];
    let previous: string | null = null;
    for (const night of nights) {
      const game = gamesOn(night.date).find((g) => g.home === team || g.away === team);
      if (!game) {
        continue;
      }
      const home = game.home === team;
      schedule.push({
        date: night.date,
        home,
        opponent: home ? game.away : game.home,
        offNight: night.offNight,
        backToBack: previous === addDays(night.date, -1),
        skaterWorth: worth(random),
        goalieWorth: worth(random),
        opponentGoalsAgainst: round(2.6 + random(), 2),
        opponentGoalsFor: round(2.6 + random(), 2),
        plusMinusPerMinute: round((random() - 0.5) * 0.02, 4),
        statWorth: Object.fromEntries(LEAGUE_CATEGORIES.map((key) => [key, worth(random)])),
      });
      previous = night.date;
    }
    const skaterScore = round(
      schedule.reduce((sum, game) => sum + game.skaterWorth * (game.offNight ? 1.25 : 1), 0),
      2,
    );
    const goalieScore = round(
      schedule.reduce((sum, game) => sum + game.goalieWorth, 0),
      2,
    );
    return {
      team,
      schedule,
      games: schedule.length,
      homeGames: schedule.filter((game) => game.home).length,
      offNightGames: schedule.filter((game) => game.offNight).length,
      backToBacks: schedule.filter((game) => game.backToBack).length,
      skaterScore,
      goalieScore,
      skaterRank: 0,
      goalieRank: 0,
    };
  });
  [...teams]
    .sort((a, b) => b.skaterScore - a.skaterScore || a.team.localeCompare(b.team))
    .forEach((t, i) => (t.skaterRank = i + 1));
  [...teams]
    .sort((a, b) => b.goalieScore - a.goalieScore || a.team.localeCompare(b.team))
    .forEach((t, i) => (t.goalieRank = i + 1));
  return {
    start,
    end,
    season: SEASON_START_YEAR,
    offNightMaxGames: OFF_NIGHT_MAX_GAMES,
    nights,
    teams,
  };
}

function clubPlays(team: string | undefined, date: string): boolean {
  return !!team && gamesOn(date).some((game) => game.home === team || game.away === team);
}

/** A per-game line for a pool player, in the league's categories. */
function perGame(id: number): Record<string, number> {
  const skater = SKATERS.find((s) => s.id === id);
  if (skater) {
    const gp = Math.max(1, skater.stats.utility.gp);
    const s = skater.stats.scoring;
    return {
      goals: round(s.goals / gp, 3),
      assists: round(s.assists / gp, 3),
      ppp: round(s.ppp / gp, 3),
      sog: round(s.sog / gp, 3),
      hits: round(s.hits / gp, 3),
      blocks: round(s.blocks / gp, 3),
      toiPerGame: skater.stats.utility.toiPerGame,
    };
  }
  const goalie = GOALIES.find((g) => g.id === id);
  if (goalie) {
    const gp = Math.max(1, goalie.stats.utility.gp);
    const s = goalie.stats.scoring;
    return {
      w: round(s.w / gp, 3),
      sv: round(s.sv / gp, 2),
      ga: round(s.ga / gp, 3),
      sho: round(s.sho / gp, 3),
      gaa: s.gaa,
      svPct: s.svPct,
    };
  }
  return {};
}

function scaled(line: Record<string, number>, games: number): Record<string, number> {
  return Object.fromEntries(
    Object.entries(line).map(([key, value]) => [
      key,
      ['toiPerGame', 'gaa', 'svPct'].includes(key) ? value : round(value * games, 2),
    ]),
  );
}

const MY_TEAM_ID = LEAGUE_TEAMS.find((team) => team.mine)?.id ?? '';
export const MY_TEAM_NAME = LEAGUE_TEAMS.find((team) => team.mine)?.name ?? '';

/** The reader's roster: the players their team drafted, in the league's slots. */
function myRoster(): { id: number; slot: string; goalie: boolean }[] {
  const ids = leagueDraft()
    .picks.filter((pick) => pick.teamId === MY_TEAM_ID)
    .map((pick) => pick.playerId);
  const open: Record<string, number> = { C: 2, LW: 2, RW: 2, D: 4, Util: 1, G: 2 };
  return ids.map((id, index) => {
    const skater = SKATERS.find((s) => s.id === id);
    if (!skater) {
      const slot = open['G'] > 0 ? 'G' : 'BN';
      open[slot === 'G' ? 'G' : 'BN'] = (open[slot] ?? 0) - 1;
      return { id, slot, goalie: true };
    }
    // The last skater drafted is on injured reserve, so the IR row and the activation are drawn.
    if (index === ids.length - 4) {
      return { id, slot: 'IR', goalie: false };
    }
    const position = skater.positions.find((p) => (open[p] ?? 0) > 0);
    const slot =
      position ?? ((open['Util'] ?? 0) > 0 && skater.positions[0] !== 'D' ? 'Util' : 'BN');
    open[slot] = (open[slot] ?? 0) - 1;
    return { id, slot, goalie: false };
  });
}

function rosterPlayer(entry: { id: number; slot: string; goalie: boolean }): PlannerRosterPlayer {
  const skater = SKATERS.find((s) => s.id === entry.id);
  const goalie = GOALIES.find((g) => g.id === entry.id);
  const injury = INJURED.find((i) => i.playerId === entry.id);
  const onReserve = entry.slot === 'IR';
  return {
    playerId: String(entry.id),
    name: skater?.name ?? goalie?.name ?? '',
    positions: skater ? [...skater.positions] : ['G'],
    teamAbbrev: skater?.teamAbbrev ?? goalie?.teamAbbrev,
    type: entry.goalie ? 'goalie' : 'skater',
    slot: entry.slot,
    out: onReserve || !!injury,
    ...(onReserve ? { injuryStatus: 'IR' } : injury ? { injuryStatus: injury.status } : {}),
  };
}

function creaseNights(
  id: number,
  dates: string[],
): { date: string; share: number; starter?: 'confirmed' | 'likely' }[] {
  const goalie = GOALIES.find((g) => g.id === id);
  const starter = GOALIES.indexOf(goalie ?? GOALIES[0]) < CLUBS.length;
  return dates
    .filter((date) => clubPlays(goalie?.teamAbbrev, date))
    .map((date, index) => ({
      date,
      share: starter ? 0.72 : 0.28,
      ...(date === TODAY && index === 0
        ? { starter: starter ? ('confirmed' as const) : ('likely' as const) }
        : {}),
    }));
}

export function plannerMyTeam(start: string, end: string): PlannerMyTeamResponse {
  const dates = datesBetween(start, end);
  const roster = myRoster();
  return {
    found: true,
    teamName: MY_TEAM_NAME,
    players: roster.map(rosterPlayer),
    lines: roster.map((entry) => {
      const skater = SKATERS.find((s) => s.id === entry.id);
      const team = skater?.teamAbbrev ?? GOALIES.find((g) => g.id === entry.id)?.teamAbbrev;
      const clubGames = dates.filter((date) => clubPlays(team, date)).length;
      const expectedGames = entry.goalie
        ? round(clubGames * 0.6, 2)
        : entry.slot === 'IR'
          ? 0
          : clubGames;
      return {
        playerId: String(entry.id),
        clubGames,
        expectedGames,
        nights: entry.goalie ? creaseNights(entry.id, dates) : [],
        stats: scaled(perGame(entry.id), expectedGames),
      };
    }),
  };
}

function rostered(): Set<number> {
  return new Set(leagueDraft().picks.map((pick) => pick.playerId));
}

function creases(dates: string[]): PlannerCrease[] {
  return CLUBS.map((team) => ({
    team,
    goalies: GOALIES.filter((g) => g.teamAbbrev === team).map((goalie) => ({
      playerId: String(goalie.id),
      nights: creaseNights(goalie.id, dates),
    })),
  }));
}

export function freeAgents(start: string, end: string): FreeAgentListResponse {
  const dates = datesBetween(start, end);
  const taken = rostered();
  const pool = [...SKATERS.slice(0, 600), ...GOALIES.slice(0, 64)].filter(
    (player) => !taken.has(player.id),
  );
  return {
    start,
    end,
    season: SEASON_START_YEAR,
    modelVersion: 'mock-1',
    creases: creases(dates),
    players: pool.map((player, index) => {
      const goalie = !('positions' in player);
      const clubGames = dates.filter((date) => clubPlays(player.teamAbbrev, date)).length;
      const expectedGames = goalie ? round(clubGames * 0.4, 2) : clubGames;
      return {
        playerId: String(player.id),
        name: player.name,
        type: goalie ? 'goalie' : 'skater',
        positions: goalie ? ['G'] : [...player.positions],
        teamAbbrev: player.teamAbbrev,
        availability: index % 17 === 4 ? 'WAIVERS' : 'FREE_AGENT',
        percentRostered: round(((pool.length - index) / pool.length) * 40, 0),
        clubGames,
        expectedGames,
        stats: scaled(perGame(player.id), expectedGames),
      };
    }),
  };
}

/** The rest of the season, as the model projects it, for every player on the reader's roster. */
function restOfSeasonLine(id: number): { games: number; stats: Record<string, number> } {
  const nights = datesBetween(addDays(TODAY, 1), SEASON_LAST_NIGHT);
  const team =
    SKATERS.find((s) => s.id === id)?.teamAbbrev ?? GOALIES.find((g) => g.id === id)?.teamAbbrev;
  const games = nights.filter((date) => clubPlays(team, date)).length;
  return { games, stats: scaled(perGame(id), games) };
}

function scoutRosterPlayer(entry: {
  id: number;
  slot: string;
  goalie: boolean;
}): ScoutRosterPlayer {
  const player = rosterPlayer(entry);
  return {
    playerId: player.playerId,
    name: player.name,
    positions: player.positions,
    teamAbbrev: player.teamAbbrev,
    type: player.type,
    slot: player.slot,
    out: player.out,
    ...(player.injuryStatus ? { injuryStatus: player.injuryStatus } : {}),
    reserve: entry.slot === 'IR',
    reserveEligible: player.out ? ['IR', 'IR+'] : [],
    restOfSeason: restOfSeasonLine(entry.id),
  };
}

export function restOfSeasonTeam(): ScoutMyTeamResponse {
  return { found: true, teamName: MY_TEAM_NAME, players: myRoster().map(scoutRosterPlayer) };
}

export function startBenchMyTeam(date: string): PlannerMyTeamResponse {
  return plannerMyTeam(date, date);
}

function clubSchedule(): ClubGames[] {
  const nights = datesBetween(addDays(TODAY, 1), SEASON_LAST_NIGHT);
  return CLUBS.map((team) => {
    const games = nights.flatMap((date) => {
      const game = gamesOn(date).find((g) => g.home === team || g.away === team);
      return game
        ? [{ date, home: game.home === team, opponent: game.home === team ? game.away : game.home }]
        : [];
    });
    return { team, dates: games.map((game) => game.date), games };
  });
}

export function playerScoutTeam(): PlayerScoutTeamResponse {
  const random = seeded(77);
  return {
    found: true,
    teamName: MY_TEAM_NAME,
    players: myRoster().map(scoutRosterPlayer),
    schedule: clubSchedule(),
    opponentWorth: CLUBS.flatMap((opponent) =>
      [true, false].map((home) => ({
        opponent,
        home,
        plusMinusPerMinute: round((random() - 0.5) * 0.02, 4),
        statWorth: Object.fromEntries(LEAGUE_CATEGORIES.map((key) => [key, worth(random)])),
      })),
    ),
  };
}

export function playerScoutPlayers(since: string | null): PlayerScoutListResponse {
  const draft = leagueDraft();
  const owners = new Map(draft.picks.map((pick) => [pick.playerId, pick.teamId]));
  const mine = new Set(myRoster().map((entry) => entry.id));
  const random = seeded(since ? Number(since.replaceAll('-', '')) : 5);
  const players = [...SKATERS.slice(0, 450), ...GOALIES.slice(0, 64)];
  return {
    season: SEASON_START_YEAR,
    inSeason: true,
    modelVersion: 'mock-1',
    lineupSeenOn: TODAY,
    since: since
      ? { kind: 'SNAPSHOT', requested: since, resolved: since, earliestSnapshot: '2026-10-07' }
      : { kind: 'NONE', earliestSnapshot: '2026-10-07' },
    players: players.map((player, index) => {
      const goalie = !('positions' in player);
      const now = restOfSeasonLine(player.id);
      const ownerTeam = owners.get(player.id);
      const owner = ownerTeam ? LEAGUE_TEAMS.find((team) => team.id === ownerTeam) : undefined;
      const injury = INJURED.find((i) => i.playerId === player.id);
      return {
        playerId: String(player.id),
        nhlId: player.id,
        name: player.name,
        type: goalie ? 'goalie' : 'skater',
        positions: goalie ? ['G'] : [...player.positions],
        teamAbbrev: player.teamAbbrev,
        gamesRemaining: now.games,
        now,
        ...(since
          ? {
              then: {
                games: now.games + 10,
                stats: scaled(perGame(player.id), now.games + 10 - Math.round(random() * 4)),
              },
            }
          : {}),
        ...(owner
          ? { owner: { mine: mine.has(player.id), teamName: owner.name } }
          : { availability: index % 19 === 3 ? ('WAIVERS' as const) : ('FREE_AGENT' as const) }),
        ...(injury ? { injuryStatus: injury.status } : {}),
        ...(goalie
          ? {}
          : {
              lineup: {
                line: (['f1', 'f2', 'f3', 'f4'] as const)[index % 4],
                ...(index % 3 === 0 ? { powerPlayUnit: 1 } : {}),
              },
            }),
      };
    }),
  };
}

export function roleChanges(recentGames: number): RoleChangeListResponse {
  const random = seeded(recentGames);
  const players: PlayerRoleChangeResponse[] = SKATERS.slice(0, 160).map((skater, index) => {
    const defence = skater.positions[0] === 'D';
    const base = skater.stats.utility.toiPerGame;
    const change = Math.round((random() - 0.5) * 240);
    return {
      playerId: skater.id,
      name: skater.name,
      teamAbbrev: skater.teamAbbrev,
      defence,
      firstRecentGameDate: addDays(TODAY, -recentGames * 2),
      lastRecentGameDate: addDays(TODAY, -1),
      baselineSource: 'SEASON',
      baseline: {
        games: 28,
        toiPerGame: base,
        ppShare: round(random() * 0.6, 3),
        ppToiPerGame: round(random() * 180, 1),
        shToiPerGame: round(random() * 90, 1),
      },
      recent: {
        games: recentGames,
        toiPerGame: base + change,
        ppShare: round(random() * 0.6, 3),
        ppToiPerGame: round(random() * 180, 1),
        shToiPerGame: round(random() * 90, 1),
      },
      ...(index % 4 === 0
        ? {
            listedNow: {
              line: defence ? 'D1' : 'L1',
              outOfLineup: false,
              powerPlayUnit: 1,
              seenOn: TODAY,
            },
          }
        : {}),
      ...(index % 8 === 0
        ? {
            listedBefore: {
              line: defence ? 'D2' : 'L2',
              outOfLineup: false,
              seenOn: addDays(TODAY, -14),
            },
          }
        : {}),
    };
  });
  return { season: SEASON_START_YEAR, recentGames, players };
}

export function splitSeasons(): SplitSeasonListResponse {
  return {
    defaultSeason: SEASON_START_YEAR,
    seasons: [
      { season: SEASON_START_YEAR, gamesPlayed: 31, scheduleGames: 84 },
      { season: SEASON_START_YEAR - 1, gamesPlayed: 82, scheduleGames: 82 },
    ],
  };
}

export function skaterSplits(lastGames: number): PlayerSplitResponse[] {
  return SKATERS.slice(0, 700).map((skater) => {
    const games = Math.min(lastGames, 10);
    return {
      playerId: skater.id,
      name: skater.name,
      teamAbbrev: skater.teamAbbrev,
      type: 'skater',
      games,
      firstTeamGame: 22,
      lastTeamGame: 31,
      stats: Object.fromEntries(
        Object.entries(skater.stats.scoring).map(([key, value]) => [
          key,
          ['shPct'].includes(key)
            ? value
            : round((value / Math.max(1, skater.stats.utility.gp)) * games, 0),
        ]),
      ),
    };
  });
}

export function goalieSplits(lastGames: number): PlayerSplitResponse[] {
  return GOALIES.slice(0, 80).map((goalie) => {
    const games = Math.min(lastGames, 8);
    return {
      playerId: goalie.id,
      name: goalie.name,
      teamAbbrev: goalie.teamAbbrev,
      type: 'goalie',
      games,
      firstTeamGame: 22,
      lastTeamGame: 31,
      stats: Object.fromEntries(
        Object.entries(goalie.stats.scoring).map(([key, value]) => [
          key,
          ['gaa', 'svPct', 'winPct'].includes(key)
            ? value
            : round((value / Math.max(1, goalie.stats.utility.gp)) * games, 0),
        ]),
      ),
    };
  });
}
