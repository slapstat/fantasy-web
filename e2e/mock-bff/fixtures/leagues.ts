import type { DraftAnalysisResponse } from '../../../src/app/api/models/draft-analysis-response';
import type { LeagueDraftResponse } from '../../../src/app/api/models/league-draft-response';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { LeagueSummaryResponse } from '../../../src/app/api/models/league-summary-response';
import type { LeagueSummaryTeam } from '../../../src/app/api/models/league-summary-team';
import type { LeaguesResponse } from '../../../src/app/api/models/leagues-response';
import { SEASON_START_YEAR } from '../clock.ts';
import { round, seeded } from '../random.ts';
import { GOALIES, SKATERS } from './players.ts';

/** The Yahoo league the signed-in personas belong to. Synthetic: key, name and teams. */
export const LEAGUE_KEY = '465.l.4242';
export const LEAGUE_NAME = 'Lakeside Keepers';
export const SECOND_LEAGUE_KEY = '465.l.5151';
export const SECOND_LEAGUE_NAME = 'Harbour Cats Cup';

const TEAM_NAMES = [
  'Blue Lines',
  'Ice Pilots',
  'North Shore',
  'Crease Crew',
  'Puck Hogs',
  'My Team',
  'Slot Machines',
  'Glove Side',
  'Five Hole',
  'Top Shelf',
  'Wraparounds',
  'Zamboni Drivers',
];

/** Twelve teams; the sixth is the reader's. */
export const LEAGUE_TEAMS = TEAM_NAMES.map((name, index) => ({
  id: `465.l.4242.t.${index + 1}`,
  name,
  mine: index === 5,
}));

export function yahooLeagues(): LeaguesResponse {
  return {
    leagues: [
      {
        leagueKey: LEAGUE_KEY,
        name: LEAGUE_NAME,
        numTeams: 12,
        scoringType: 'point',
        season: SEASON_START_YEAR,
      },
      {
        leagueKey: SECOND_LEAGUE_KEY,
        name: SECOND_LEAGUE_NAME,
        numTeams: 10,
        scoringType: 'head',
        season: SEASON_START_YEAR,
      },
    ],
  };
}

export function leagueSettings(leagueKey: string): LeagueProjectionSettingsResponse {
  const category = leagueKey === SECOND_LEAGUE_KEY;
  return {
    leagueName: category ? SECOND_LEAGUE_NAME : LEAGUE_NAME,
    leagueSize: category ? 10 : 12,
    scoringType: category ? 'category' : 'points',
    activeScoringColumns: category
      ? ['goals', 'assists', 'plusMinus', 'ppp', 'sog', 'hits', 'w', 'gaa', 'svPct', 'sho']
      : ['goals', 'assists', 'ppp', 'sog', 'hits', 'blocks', 'w', 'sv', 'ga', 'sho'],
    activeUtilityColumns: ['gp'],
    ...(category
      ? {}
      : {
          statWeights: {
            goals: 3,
            assists: 2,
            ppp: 1,
            sog: 0.4,
            hits: 0.25,
            blocks: 0.5,
            w: 3,
            sv: 0.2,
            ga: -1,
            sho: 3,
          },
        }),
    rosterSlots: { c: 2, lw: 2, rw: 2, w: 0, f: 0, d: 4, util: 1, bn: 4, g: 2 },
    reserveSlots: { ir: 2 },
    maxWeeklyAdds: 4,
    unsupportedRosterCodes: [],
    unsupportedStats: [],
  };
}

/** The league's draft, over: twelve teams, sixteen rounds. */
export function leagueDraft(): LeagueDraftResponse {
  const order = LEAGUE_TEAMS.map((team) => team.id);
  const players = [...SKATERS.slice(0, 160), ...GOALIES.slice(0, 32)];
  const picks: LeagueDraftResponse['picks'] = [];
  let next = 0;
  for (let round = 1; round <= 16; round++) {
    const seats = round % 2 === 1 ? order : [...order].reverse();
    for (const teamId of seats) {
      picks.push({ overall: picks.length + 1, round, teamId, playerId: players[next++].id });
    }
  }
  return {
    auction: false,
    orderKnown: true,
    status: 'FINISHED',
    totalPicks: picks.length,
    teams: LEAGUE_TEAMS.map((team) => ({ ...team })),
    picks,
  };
}

/** Team power rankings: each team's roster valued and summed. */
export function leagueSummary(
  source: 'model' | 'last_season' | 'projection',
): LeagueSummaryResponse {
  const random = seeded(12);
  const draft = leagueDraft();
  const categoryKeys = ['goals', 'assists', 'ppp', 'sog', 'hits', 'blocks', 'w', 'sv', 'ga', 'sho'];
  const teams: LeagueSummaryTeam[] = LEAGUE_TEAMS.map((team, index) => {
    const roster = draft.picks
      .filter((pick) => pick.teamId === team.id)
      .map((pick, rosterIndex) => {
        const skater = SKATERS.find((s) => s.id === pick.playerId);
        const goalie = GOALIES.find((g) => g.id === pick.playerId);
        const total = round(80 + 220 * random(), 1);
        return {
          playerId: pick.playerId,
          name: skater?.name ?? goalie?.name ?? '',
          positions: skater ? [...skater.positions] : ['G'],
          team: skater?.teamAbbrev ?? goalie?.teamAbbrev,
          counted: rosterIndex < 13,
          total,
          fullValue: round(total * 1.1, 1),
          values: Object.fromEntries(categoryKeys.map((key) => [key, round(random() * 30, 1)])),
        };
      });
    const total = round(
      roster.filter((row) => row.counted).reduce((sum, row) => sum + row.total, 0),
      1,
    );
    return {
      teamId: team.id,
      name: team.name,
      mine: team.mine,
      total,
      fullTotal: round(total * 1.08, 1),
      values: Object.fromEntries(
        categoryKeys.map((key) => [key, round(100 + random() * 200 - index, 1)]),
      ),
      fullValues: Object.fromEntries(
        categoryKeys.map((key) => [key, round(110 + random() * 200, 1)]),
      ),
      roster,
    };
  });
  return {
    source,
    status: 'FINISHED',
    scoringType: 'points',
    inSeason: true,
    premium: source === 'model',
    picks: draft.picks.length,
    categoryKeys,
    positionKeys: ['C', 'LW', 'RW', 'D', 'G'],
    unprojectedPlayers: 0,
    teams,
    ...(source === 'model' ? { modelVersion: 'mock-1' } : {}),
  };
}

const GRADES = ['STEAL', 'GOOD', 'FAIR', 'REACH', 'BIG_REACH'] as const;

/** The league's draft graded pick by pick. */
export function draftAnalysis(): DraftAnalysisResponse {
  const random = seeded(33);
  const draft = leagueDraft();
  return {
    auction: false,
    premium: true,
    preseason: false,
    scoringType: 'points',
    status: 'FINISHED',
    modelVersion: 'mock-1',
    teams: LEAGUE_TEAMS.map((team, index) => ({
      id: team.id,
      name: team.name,
      mine: team.mine,
      picks: 16,
      goodPicks: 3 + (index % 5),
      badPicks: 2 + (index % 4),
      valueAdded: round(40 - index * 7 + random() * 10, 1),
      grade: ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'B', 'C'][index],
    })),
    picks: draft.picks.map((pick) => {
      const skater = SKATERS.find((s) => s.id === pick.playerId);
      const goalie = GOALIES.find((g) => g.id === pick.playerId);
      const alternative = SKATERS[200 + pick.overall];
      return {
        overall: pick.overall,
        round: pick.round,
        teamId: pick.teamId,
        playerId: pick.playerId,
        name: skater?.name ?? goalie?.name,
        club: skater?.teamAbbrev ?? goalie?.teamAbbrev,
        positions: skater ? [...skater.positions] : ['G'],
        aiRank: pick.overall + Math.round((random() - 0.5) * 30),
        grade: GRADES[pick.overall % GRADES.length],
        value: round(150 - pick.overall * 0.6, 1),
        valueOverSlot: round((random() - 0.5) * 40, 1),
        positionRank: `${skater ? skater.positions[0] : 'G'}${1 + (pick.overall % 24)}`,
        bestAvailable: {
          playerId: alternative.id,
          name: alternative.name,
          club: alternative.teamAbbrev,
          positions: [...alternative.positions],
          aiRank: pick.overall + 2,
        },
      };
    }),
  };
}

/** Everyone on a team in the league: the drafted players. */
export function rosteredPlayerIds(): number[] {
  return leagueDraft().picks.map((pick) => pick.playerId);
}
