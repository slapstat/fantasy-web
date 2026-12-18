import type { DraftState } from '../../../src/app/api/models/draft-state';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { ProjectionSettings } from '../../../src/app/api/models/projection-settings';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import type { SharedPlayer } from '../../../src/app/api/models/shared-player';
import type { SharedProjectionResponse } from '../../../src/app/api/models/shared-projection-response';
import { hoursAgo, SEASON } from '../clock.ts';
import { GOALIES, lastSeasonRows, modelRows, ROOKIE_IDS, SKATERS } from './players.ts';
import { LEAGUE_KEY, LEAGUE_NAME, LEAGUE_TEAMS } from './leagues.ts';

/**
 * The boards every signed-in persona starts with. Each persona's copy is its own (`state.ts`), so
 * a flow that edits one changes nothing another run reads.
 */
export const PROJECTION_IDS = {
  /** A points board synced to the Yahoo league: the editor's usual state. */
  league: '00000000-0000-4000-8000-000000000101',
  /** A category board with no league: every setting editable. */
  category: '00000000-0000-4000-8000-000000000102',
  /** A board following someone's share link: kind `imported` with an `origin`, read-only. */
  imported: '00000000-0000-4000-8000-000000000103',
  /** A points board of the reader's own, no league: weights and stats both editable. */
  own: '00000000-0000-4000-8000-000000000104',
  /** A draft under way, against the league board. */
  draft: '00000000-0000-4000-8000-000000000201',
  /** A finished draft. */
  finishedDraft: '00000000-0000-4000-8000-000000000202',
} as const;

export const SHARE_TOKEN = 'mockshare0001';
export const SHARE_AUTHOR = 'puckmock';

const SCORING_KEYS = [
  'goals',
  'assists',
  'points',
  'plusMinus',
  'pim',
  'ppg',
  'ppa',
  'ppp',
  'shg',
  'sha',
  'shp',
  'stpg',
  'stpa',
  'stp',
  'gwg',
  'hatTricks',
  'sog',
  'shPct',
  'fw',
  'fl',
  'hits',
  'blocks',
  'defPoints',
  'shifts',
  'toi',
  'gs',
  'w',
  'l',
  'otl',
  'sho',
  'sa',
  'sv',
  'ga',
  'gaa',
  'svPct',
  'winPct',
];
const RATE_KEYS = ['shPct', 'svPct', 'winPct', 'gaa'];

/** The weights `DEFAULT_STAT_WEIGHTS` in `projection-defaults.ts` starts a board from. */
const DEFAULT_WEIGHTS: Record<string, number> = {
  goals: 4.5,
  assists: 3,
  points: 0,
  sog: 0.5,
  hits: 0.33,
  blocks: 0.5,
  gwg: 0.5,
  pim: 0.5,
  ppg: 0.5,
  ppa: 0.5,
  ppp: 0.5,
  shg: 0.5,
  sha: 0.5,
  shp: 0.5,
  stpg: 0.5,
  stpa: 0.5,
  stp: 0.5,
  hatTricks: 0.5,
  shPct: 0.5,
  fw: 0.5,
  fl: 0.5,
  plusMinus: 0.5,
  defPoints: 0.5,
  shifts: 0,
  toi: 0,
  gs: 0,
  w: 4,
  l: 0,
  otl: 0,
  sho: 3,
  sa: 0,
  sv: 0.2,
  ga: -1,
  gaa: 0,
  svPct: 0,
  winPct: 0,
};

const DECIMALS: Record<string, number> = Object.fromEntries([
  ['gp', 0],
  ...SCORING_KEYS.map((key) => [key, 0]),
  ['hatTricks', 1],
  ['shPct', 1],
  ['gaa', 2],
  ['svPct', 3],
  ['winPct', 3],
]);

export const ROSTER_SLOTS: RosterSlots = {
  c: 2,
  lw: 2,
  rw: 2,
  w: 0,
  f: 0,
  d: 4,
  util: 1,
  bn: 4,
  g: 2,
};

function settings(overrides: Partial<ProjectionSettings>): ProjectionSettings {
  const scalableStats = SCORING_KEYS.filter((key) => !RATE_KEYS.includes(key));
  return {
    scoringType: 'points',
    statWeights: { ...DEFAULT_WEIGHTS },
    activeScoringColumns: [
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
    ],
    activeUtilityColumns: ['gp'],
    scaleSettings: {
      gp: { scale: true, scalableStats },
      toiPerGame: { scale: true, scalableStats },
    },
    decimalSettings: { ...DECIMALS },
    useDefaultDecimals: true,
    leagueSize: 12,
    rosterSlots: { ...ROSTER_SLOTS },
    minGoalieGames: 30,
    playerBasis: 'last_season',
    playerPoolSyncedAt: hoursAgo(30),
    unacknowledgedNewPlayerIds: [],
    manualRanking: { skater: { mode: 'projected' }, goalie: { mode: 'projected' } },
    ...overrides,
  };
}

const LEAGUE_SYNC = { leagueKey: LEAGUE_KEY, leagueName: LEAGUE_NAME, syncedAt: hoursAgo(50) };

/**
 * A draft eight rounds into a twelve-team snake, the reader's team sixth: enough picks for the
 * board, the team panels and the recent-picks list to all hold something.
 */
function draftState(rounds: number, finished: boolean): DraftState {
  const order = LEAGUE_TEAMS.map((team) => team.id);
  const board = lastSeasonRows()
    .filter((row) => row.type === 'skater' || row.playerId < GOALIES[0].id + 32)
    .sort((a, b) => scoreOf(b) - scoreOf(a));
  const picks: DraftState['picks'] = [];
  for (let round = 0; round < rounds; round++) {
    const seats = round % 2 === 0 ? order : [...order].reverse();
    for (const teamId of seats) {
      // Not quite the best available: a real room reaches now and then.
      const index = picks.length % 5 === 3 ? 2 : 0;
      const [player] = board.splice(index, 1);
      picks.push({ playerId: player.playerId, teamId });
    }
  }
  return {
    order,
    teams: LEAGUE_TEAMS.map((team) => ({ id: team.id, name: team.name, mine: team.mine })),
    picks,
    settings: {
      scoringType: 'points',
      statWeights: { ...DEFAULT_WEIGHTS },
      activeScoringColumns: [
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
      ],
      activeUtilityColumns: ['gp'],
      leagueSize: 12,
      rosterSlots: { ...ROSTER_SLOTS },
      minGoalieGames: 30,
    },
    ...(finished ? { finishedAt: hoursAgo(20) } : {}),
  };
}

function scoreOf(row: { stats: { scoring: Record<string, number> } }): number {
  const scoring = row.stats.scoring;
  return (
    (scoring['goals'] ?? 0) * 4.5 +
    (scoring['assists'] ?? 0) * 3 +
    (scoring['w'] ?? 0) * 4 +
    (scoring['sv'] ?? 0) * 0.2 -
    (scoring['ga'] ?? 0)
  );
}

/** Every board a signed-in persona starts with. Shared by every account: never change one in place. */
export function initialProjections(): ProjectionResponse[] {
  return [
    {
      id: PROJECTION_IDS.league,
      name: 'Lakeside Keepers board',
      autoNamed: false,
      kind: 'projection',
      season: SEASON,
      createdAt: hoursAgo(24 * 40),
      updatedAt: hoursAgo(5),
      data: {
        settings: settings({ yahooSync: { ...LEAGUE_SYNC } }),
        players: lastSeasonRows(),
      },
    },
    {
      id: PROJECTION_IDS.category,
      name: 'Category test',
      autoNamed: false,
      kind: 'projection',
      season: SEASON,
      createdAt: hoursAgo(24 * 30),
      updatedAt: hoursAgo(24 * 3),
      data: {
        settings: settings({
          scoringType: 'category',
          activeScoringColumns: [
            'goals',
            'assists',
            'plusMinus',
            'ppp',
            'sog',
            'hits',
            'w',
            'gaa',
            'svPct',
            'sho',
          ],
          playerBasis: 'model',
        }),
        players: modelRows(),
      },
    },
    {
      id: PROJECTION_IDS.imported,
      name: 'Shared rankings',
      autoNamed: true,
      kind: 'imported',
      season: SEASON,
      origin: { authorUsername: SHARE_AUTHOR, shareToken: SHARE_TOKEN },
      createdAt: hoursAgo(24 * 10),
      updatedAt: hoursAgo(24 * 10),
      data: { settings: settings({}), players: lastSeasonRows() },
    },
    {
      id: PROJECTION_IDS.own,
      name: 'My rankings',
      autoNamed: false,
      kind: 'projection',
      season: SEASON,
      createdAt: hoursAgo(24 * 20),
      updatedAt: hoursAgo(24 * 1),
      data: { settings: settings({}), players: lastSeasonRows() },
    },
    {
      id: PROJECTION_IDS.draft,
      name: 'Lakeside Keepers board',
      autoNamed: true,
      kind: 'draft',
      season: SEASON,
      sourceProjectionId: PROJECTION_IDS.league,
      createdAt: hoursAgo(24 * 2),
      updatedAt: hoursAgo(2),
      data: {
        settings: settings({ yahooSync: { ...LEAGUE_SYNC } }),
        players: lastSeasonRows(),
        draft: draftState(8, false),
      },
    },
    {
      id: PROJECTION_IDS.finishedDraft,
      name: 'Mock draft',
      autoNamed: false,
      kind: 'draft',
      season: SEASON,
      sourceProjectionId: PROJECTION_IDS.category,
      createdAt: hoursAgo(24 * 20),
      updatedAt: hoursAgo(24 * 19),
      data: {
        settings: settings({}),
        players: lastSeasonRows(),
        draft: draftState(16, true),
      },
    },
  ];
}

export function summaryOf(projection: ProjectionResponse): ProjectionSummaryResponse {
  const draft = projection.data.draft;
  return {
    id: projection.id,
    name: projection.name,
    autoNamed: projection.autoNamed,
    kind: projection.kind,
    season: projection.season as ProjectionSummaryResponse['season'],
    createdAt: projection.createdAt,
    updatedAt: projection.updatedAt,
    draftStatus: !draft ? 'none' : draft.finishedAt ? 'finished' : 'in_progress',
    ...(projection.origin ? { origin: projection.origin } : {}),
    ...(projection.sourceProjectionId ? { sourceProjectionId: projection.sourceProjectionId } : {}),
    ...(projection.data.settings.playerBasis === 'model' ? { preset: 'model' as const } : {}),
  };
}

/** The board behind the share link: its top hundred rows, frozen as the owner published them. */
export function sharedProjection(): SharedProjectionResponse {
  const rows = lastSeasonRows()
    .sort((a, b) => scoreOf(b) - scoreOf(a))
    .slice(0, 100);
  const players: SharedPlayer[] = rows.map((row, index) => {
    const skater = SKATERS.find((s) => s.id === row.playerId);
    const goalie = GOALIES.find((g) => g.id === row.playerId);
    return {
      playerId: row.playerId,
      name: skater?.name ?? goalie?.name ?? '',
      type: row.type,
      rank: index + 1,
      value: Math.round(scoreOf(row) * 10) / 10,
      stats: row.stats,
      ...(skater ? { positions: skater.positions } : {}),
      teamAbbrev: skater?.teamAbbrev ?? goalie?.teamAbbrev,
    };
  });
  return {
    token: SHARE_TOKEN,
    name: 'Shared rankings',
    authorUsername: SHARE_AUTHOR,
    season: SEASON,
    createdAt: hoursAgo(24 * 12),
    updatedAt: hoursAgo(24 * 11),
    rookieIds: ROOKIE_IDS.slice(0, 5),
    teams: [],
    data: { settings: settings({}), players },
  };
}
