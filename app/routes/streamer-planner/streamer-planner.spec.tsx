import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { LeagueSummary } from '../../../src/app/api/models/league-summary';
import type { PlannerMyTeamResponse } from '../../../src/app/api/models/planner-my-team-response';
import type { PlannerWeeksResponse } from '../../../src/app/api/models/planner-weeks-response';
import type { ScheduleStrengthResponse } from '../../../src/app/api/models/schedule-strength-response';
import type { TeamSchedule } from '../../../src/app/api/models/team-schedule';
import {
  GOALIE_SCORING_STAT_KEYS,
  SKATER_SCORING_STAT_KEYS,
} from '../../../src/app/models/stat-key.model';
import { ProjectionRanking, type RankingInput } from '../../../src/app/services/projection-ranking';
import type { FreeAgentWeek } from '../../../src/app/services/streamer-planner-free-agents';
import type { PlannerLayout } from '../../../src/app/streamer-planner/planner-page-size-core';
import type { Stretch } from '../../../src/app/streamer-planner/planner-schedule';
import { createQueryClient } from '../../http/query-client';
import { type ChosenLeague, leagueChoice } from '../../leagues/league-choice';
import { loadPopovers } from '../../shared/popover/popover';
import { loadTooltips } from '../../shared/tooltip/tooltip';
import { renderAt } from '../../testing/render-at';
import { signIn } from '../../testing/session';
import type { FreeAgentsTableProps } from './free-agents-table/free-agents-table';
import type { RosterTableProps } from './roster-table/roster-table';
import type { PlannerLeague } from './streamer-planner-api';

// Angular's streamer-planner.spec.ts, case for case. Angular's spec stands in for `Api.invoke`
// (weeks, teams, the user's team), the free agents service, the league services, the day
// (`PLANNER_TODAY`) and the layout (`PLANNER_LAYOUT`), keeps the real Yahoo league picker, and
// mocks the page's children. This stands in for the same calls (the page's api module and
// `leagues/league-api`), the same day (`hockeyNight`, which `PLANNER_TODAY` returns) and the same
// layout (`usePlannerLayout`), and keeps every child real: what Angular's spec read off the
// component (`days()`, `ranked()`, `roster()`, …) is read off the drawn page here, and what it
// called (`applyPreset`, `toggleDay`, `sortBy`, …) is the control that calls it, pressed.
//
// Three seams stand where the drawn page cannot answer:
// - The two tables are wrapped to record the rows the page hands them, and still drawn by the
//   real components. The tables round every figure (a score to one place, a z-score to two) and
//   dash an injured player's, so where Angular's case asks a figure to five places (6.13 against
//   6.111…), or a figure the table does not draw (an out player's games, the roster's rank, a
//   player's own projection), it is read off those rows, which are `ranked()`, `visible()` and
//   `roster()` as Angular's page has them.
// - `readPageSize` gives one case a page of one, as Angular's case sets `pageSize` to 1: no
//   control offers it.
// - `ProjectionRanking.prototype.rankOverall` is spied on, as Angular's case spies on the
//   service's, to count the rankings a page turn costs.

const mocks = vi.hoisted(() => {
  let layout: PlannerLayout = 'desktop';
  const listeners = new Set<() => void>();
  const tables: { freeAgents?: FreeAgentsTableProps; roster?: RosterTableProps } = {};
  return {
    weeks: vi.fn<() => Promise<PlannerWeeksResponse>>(),
    teams: vi.fn<(stretch: Stretch) => Promise<ScheduleStrengthResponse>>(),
    freeAgents: vi.fn<(league: PlannerLeague, stretch: Stretch) => Promise<FreeAgentWeek>>(),
    poolFreeAgents: vi.fn<(stretch: Stretch, maxRostered: number) => Promise<FreeAgentWeek>>(),
    myTeam: vi.fn<(league: PlannerLeague, stretch: Stretch) => Promise<PlannerMyTeamResponse>>(),
    settings: vi.fn<(leagueId: string) => Promise<LeagueProjectionSettingsResponse>>(),
    connection: vi.fn<() => Promise<{ connected: boolean }>>(),
    leagues: vi.fn<() => Promise<{ leagues: LeagueSummary[] }>>(),
    startYahooConnect: vi.fn<() => Promise<{ authorizeUrl: string }>>(),
    /** The Monday of week 2 unless a test says otherwise. */
    today: '2026-10-12',
    /** A page size no control offers, for the one case that sets it; null reads the real one. */
    pageSize: null as number | null,
    /** Whether ESPN leagues are offered; null leaves the build's own flag. */
    espnLeaguesEnabled: null as boolean | null,
    /** Phone or desktop, as Angular's spec's `layout` signal: set it, and the page follows. */
    layout: {
      get: (): PlannerLayout => layout,
      set: (next: PlannerLayout) => {
        layout = next;
        listeners.forEach((listener) => listener());
      },
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    /** The rows each table was last handed. */
    tables,
    recordFreeAgentsTable: (props: FreeAgentsTableProps) => {
      tables.freeAgents = props;
    },
    recordRosterTable: (props: RosterTableProps) => {
      tables.roster = props;
    },
  };
});

vi.mock('./streamer-planner-api', async (original) => ({
  ...(await original<typeof import('./streamer-planner-api')>()),
  plannerWeeks: () => mocks.weeks(),
  plannerTeams: (stretch: Stretch) => mocks.teams(stretch),
  plannerFreeAgents: (league: PlannerLeague, stretch: Stretch) => mocks.freeAgents(league, stretch),
  plannerPoolFreeAgents: (stretch: Stretch, maxRostered: number) =>
    mocks.poolFreeAgents(stretch, maxRostered),
  plannerMyTeam: (league: PlannerLeague, stretch: Stretch) => mocks.myTeam(league, stretch),
}));

vi.mock('../../leagues/league-api', async (original) => ({
  ...(await original<typeof import('../../leagues/league-api')>()),
  yahooLeagueSettings: (leagueId: string) => mocks.settings(leagueId),
  espnLeagueSettings: (leagueId: string) => mocks.settings(leagueId),
  yahooConnection: () => mocks.connection(),
  yahooLeagues: () => mocks.leagues(),
  startYahooConnect: () => mocks.startYahooConnect(),
  // The ESPN form asks once whether cookies are stored; none are.
  espnCredentialStatus: () => Promise.resolve({ hasCredentials: false }),
}));

vi.mock('../../../src/app/streamer-planner/planner-schedule', async (original) => ({
  ...(await original<typeof import('../../../src/app/streamer-planner/planner-schedule')>()),
  hockeyNight: () => mocks.today,
}));

vi.mock('../../shared/planner-layout', async () => {
  const { useSyncExternalStore } = await import('react');
  function usePlannerLayout(): PlannerLayout {
    return useSyncExternalStore(mocks.layout.subscribe, mocks.layout.get, mocks.layout.get);
  }
  return { usePlannerLayout };
});

vi.mock('../../../src/app/streamer-planner/planner-page-size-core', async (original) => {
  const real =
    await original<typeof import('../../../src/app/streamer-planner/planner-page-size-core')>();
  return {
    ...real,
    readPageSize: (layout: PlannerLayout) => mocks.pageSize ?? real.readPageSize(layout),
  };
});

vi.mock('../../features/build-flags', async (original) => {
  const flags = await original<typeof import('../../features/build-flags')>();
  return {
    ...flags,
    buildFlags: {
      ...flags.buildFlags,
      get espnLeaguesEnabled() {
        return mocks.espnLeaguesEnabled ?? flags.buildFlags.espnLeaguesEnabled;
      },
    },
  };
});

// The real tables, drawn as ever, with the rows the page hands them recorded (see above).
vi.mock('./free-agents-table/free-agents-table', async (original) => {
  const real = await original<typeof import('./free-agents-table/free-agents-table')>();
  function RecordedFreeAgentsTable(props: FreeAgentsTableProps) {
    mocks.recordFreeAgentsTable(props);
    return <real.FreeAgentsTable {...props} />;
  }
  return { ...real, FreeAgentsTable: RecordedFreeAgentsTable };
});

vi.mock('./roster-table/roster-table', async (original) => {
  const real = await original<typeof import('./roster-table/roster-table')>();
  function RecordedRosterTable(props: RosterTableProps) {
    mocks.recordRosterTable(props);
    return <real.RosterTable {...props} />;
  }
  return { ...real, RosterTable: RecordedRosterTable };
});

const { default: StreamerPlanner } = await import('./streamer-planner');

const WEEKS: PlannerWeeksResponse = {
  season: 2026,
  currentWeek: 2,
  weeks: [
    { week: 1, start: '2026-10-07', end: '2026-10-11', games: 30 },
    { week: 2, start: '2026-10-12', end: '2026-10-18', games: 50 },
    { week: 3, start: '2026-10-19', end: '2026-10-25', games: 50 },
    { week: 4, start: '2026-10-26', end: '2026-11-01', games: 50 },
    { week: 5, start: '2026-11-02', end: '2026-11-08', games: 50 },
    { week: 6, start: '2026-11-09', end: '2026-11-15', games: 50 },
  ],
};

function team(name: string, skaterRank: number, goalieRank: number): TeamSchedule {
  return {
    team: name,
    games: 2,
    offNightGames: 1,
    backToBacks: 0,
    homeGames: 1,
    skaterScore: 2.3,
    skaterRank,
    goalieScore: 2.2,
    goalieRank,
    schedule: [
      {
        date: '2026-10-13',
        opponent: 'SJS',
        home: false,
        offNight: true,
        backToBack: true,
        opponentGoalsAgainst: 1.12,
        opponentGoalsFor: 1.08,
        skaterWorth: 1.351,
        goalieWorth: 1.1172,
        statWorth: {},
        plusMinusPerMinute: 0,
      },
      {
        date: '2026-10-15',
        opponent: 'CGY',
        home: true,
        offNight: false,
        backToBack: false,
        opponentGoalsAgainst: 0.9,
        opponentGoalsFor: 1.0,
        skaterWorth: 0.9324,
        goalieWorth: 1.0363,
        statWorth: {},
        plusMinusPerMinute: 0,
      },
    ],
  };
}

function strength(start: string, end: string): ScheduleStrengthResponse {
  return {
    season: 2026,
    start,
    end,
    offNightMaxGames: 7,
    nights: [
      { date: '2026-10-13', games: 3, offNight: true },
      { date: '2026-10-15', games: 9, offNight: false },
    ],
    teams: [team('EDM', 1, 2), team('TBL', 2, 1)],
  };
}

const LEAGUE: ChosenLeague = { platform: 'YAHOO', leagueId: '465.l.9', name: 'The Gordie Howes' };
/** The league as every read keys it: its platform and id. */
const LEAGUE_READ: PlannerLeague = { platform: 'YAHOO', leagueId: '465.l.9' };
const THIS_WEEK: Stretch = { start: '2026-10-12', end: '2026-10-18' };

/** A points league that pays 3 for a goal, 2 for an assist and nothing else. */
const SETTINGS: LeagueProjectionSettingsResponse = {
  leagueName: 'The Gordie Howes',
  scoringType: 'points',
  statWeights: { goals: 3, assists: 2 },
  activeScoringColumns: ['goals', 'assists'],
  activeUtilityColumns: ['gp'],
  rosterSlots: { c: 2, lw: 2, rw: 2, w: 0, f: 0, d: 4, g: 2, util: 1, bn: 4 },
  leagueSize: 12,
  unsupportedRosterCodes: [],
  unsupportedStats: [],
};

/** The same league scoring goals and assists as categories. */
const GOALS_AND_ASSISTS: LeagueProjectionSettingsResponse = {
  ...SETTINGS,
  scoringType: 'category',
  statWeights: {},
  activeScoringColumns: ['goals', 'assists'],
};

function scoringLine<K extends string>(keys: readonly K[], set: Record<string, number>) {
  return keys.reduce(
    (line, key) => ({ ...line, [key]: set[key] ?? 0 }),
    {} as Record<K, number>,
  ) as never;
}

function skater(
  playerId: string,
  name: string,
  goals: number,
  assists: number,
  team = 'EDM',
  positions = ['C'],
): FreeAgentWeek['players'][number] {
  return {
    playerId,
    name,
    teamAbbrev: team,
    positions,
    availability: 'FREE_AGENT',
    clubGames: 2,
    expectedGames: 2,
    projected: new Set(['goals', 'assists', 'points']),
    projection: {
      type: 'skater',
      playerId: Number(playerId),
      stats: {
        scoring: scoringLine(SKATER_SCORING_STAT_KEYS, { goals, assists, points: goals + assists }),
        utility: { gp: 2, toiPerGame: 1100 },
      },
    },
  };
}

/** A skater in a category league, with whatever line the test needs. */
function lineSkater(
  playerId: string,
  name: string,
  line: Record<string, number>,
): FreeAgentWeek['players'][number] {
  const player = skater(playerId, name, 0, 0);
  return {
    ...player,
    projected: new Set(Object.keys(line)),
    projection: {
      ...player.projection,
      stats: {
        scoring: scoringLine(SKATER_SCORING_STAT_KEYS, line),
        utility: { gp: 2, toiPerGame: 1100 },
      },
    } as never,
  };
}

function goalie(playerId: string, name: string, wins: number): FreeAgentWeek['players'][number] {
  return {
    playerId,
    name,
    teamAbbrev: 'TB',
    positions: ['G'],
    availability: 'WAIVERS',
    clubGames: 2,
    expectedGames: 1.5,
    projected: new Set(['w', 'sv', 'svPct']),
    projection: {
      type: 'goalie',
      playerId: Number(playerId),
      stats: {
        scoring: scoringLine(GOALIE_SCORING_STAT_KEYS, { w: wins, sv: 57, svPct: 0.908 }),
        utility: { gp: 1.5 },
      },
    },
  };
}

/** Lets the requests the page made land, and what they set off run. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 10; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

// --- Reading the page --------------------------------------------------------------------------

function all(root: ParentNode, selector: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(selector)];
}

function one(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`Nothing on the page matches ${selector}`);
  }
  return found;
}

/** An element's text as ng-mocks' `formatText` gives it: whitespace run together, trimmed. */
function words(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** An element's own text, without the marks raised beside it (a "+2", a "+3.8", a "/G"). */
function ownText(element: Element): string {
  return [...element.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent)
    .join('')
    .trim();
}

/** What a tooltip says for a screen reader: the text its trigger is described by, if any. */
function describedText(element: Element): string | null {
  const id = element.getAttribute('aria-describedby');
  return id ? (document.getElementById(id)?.textContent ?? null) : null;
}

const pressed = (button: Element) => button.getAttribute('aria-pressed') === 'true';

/** A button among those a selector finds, by what it reads. */
function button(root: ParentNode, selector: string, label: string): HTMLElement {
  const found = all(root, selector).find((candidate) => words(candidate) === label);
  if (!found) {
    throw new Error(`No ${selector} reads "${label}"`);
  }
  return found;
}

const presetButtons = (root: ParentNode) => all(root, '.range-controls .pills button');
const presetButton = (root: ParentNode, label: string) =>
  button(root, '.range-controls .pills button', label);
const positionButton = (root: ParentNode, label: string) =>
  button(root, '.positions button', label);
const focusPill = (root: ParentNode, label: string) => button(root, '.focus .pill', label);
const viewButton = (root: ParentNode, label: string) => button(root, '.views button', label);

/** The From and To fields. */
function dateFields(root: ParentNode): [HTMLInputElement, HTMLInputElement] {
  const [from, to] = all(root, 'input.field-date') as HTMLInputElement[];
  return [from, to];
}

/** The nights of the stretch, a cell each: Angular's `days()`, as drawn. */
const nights = (root: ParentNode) => all(root, 'div.day');
const dateOf = (cell: Element) => words(cell.querySelector('.day-date'));
const nightOn = (root: ParentNode, date: string) => {
  const cell = nights(root).find((candidate) => dateOf(candidate) === date);
  if (!cell) {
    throw new Error(`No night reads ${date}`);
  }
  return cell;
};
const tickOf = (cell: ParentNode) => one(cell, 'input[type="checkbox"]') as HTMLInputElement;
/** The nights with games that are counted: Angular's `counted()`. */
const countedNights = (root: ParentNode) =>
  nights(root).filter(
    (cell) => !cell.classList.contains('day--dark') && !cell.classList.contains('day--out'),
  );

/** Which of the three tables is on screen: the cards not hidden. */
function shown(root: ParentNode): string[] {
  return ['free-agents', 'roster', 'teams'].filter((card) => !one(root, `section.${card}`).hidden);
}

/** The team table's rows as drawn: Angular's `teamRows()`. */
function teamRows(root: ParentNode) {
  return all(root, 'section.teams app-team-schedules tbody tr')
    .filter((row) => row.querySelector('.team-name'))
    .map((row) => {
      const score = one(row, 'td.score');
      return {
        rank: words(row.querySelector('.rank')),
        team: words(row.querySelector('.team-name')),
        score: words(score),
        games: words(score.nextElementSibling),
      };
    });
}

/** A figure's cell as written: the figure without its marks, or the cell's dash. */
function figure(cell: Element): string {
  const written = cell.querySelector('.figure');
  return written ? ownText(written) : words(cell);
}

/** The free agents as the table draws them: Angular's `visible()`, figure for figure. */
function agents(root: ParentNode) {
  const table = root.querySelector('section.free-agents app-free-agents-table');
  if (!table) {
    return [];
  }
  const labels = all(table, 'thead th.stat-col').map((heading) => words(heading));
  return all(table, 'tbody tr.player-row').map((row) => {
    const score = one(row, 'td.score');
    const games = score.nextElementSibling!;
    return {
      name: words(row.querySelector('.player-name')),
      rank: Number(words(row.querySelector('.rank'))),
      /** Set off as one of the best picks. */
      top: row.classList.contains('player-row--top'),
      score: figure(score),
      /** What a drop's games would put on the score, raised beside it. */
      lift: row.querySelector('td.score .lift')?.textContent ?? null,
      games: figure(games),
      /** The games only a drop opens, raised beside his own. */
      dropGames: games.querySelector('.drop-games')?.textContent ?? null,
      /** His games with a drop's counted in, in its yellow. */
      inDrop: games.querySelector('.games-in-drop') !== null,
      stats: Object.fromEntries(
        all(row, 'td.stat-col').map((cell, index) => [labels[index], figure(cell)]),
      ),
    };
  });
}

const names = (root: ParentNode) => agents(root).map((row) => row.name);

/** The free agents table's headings, in order. */
const headings = (root: ParentNode) =>
  all(root, 'section.free-agents app-free-agents-table thead th').map((heading) => words(heading));
/** The heading over one of the free agents' columns, by what it reads. */
const heading = (root: ParentNode, label: string) =>
  button(root, 'section.free-agents app-free-agents-table thead th', label);

/** The pager's "Page 2 of 3", or nothing where there is one page. */
const pageLabel = (root: ParentNode) => words(root.querySelector('.pager-label'));
const pagerButton = (root: ParentNode, label: string) =>
  one(root, `button[aria-label="${label}"]`) as HTMLButtonElement;
const pageSizeSelect = (root: ParentNode) => one(root, '.page-size-select') as HTMLSelectElement;

/** The free agents card's two tick boxes, as they read. */
const fitToggles = (root: ParentNode) =>
  all(root, 'section.free-agents .fit-toggle').map((toggle) => words(toggle));
const fitBox = (root: ParentNode) => tickOf(one(root, 'section.free-agents .fit-toggle'));
const dropsBox = (root: ParentNode) => tickOf(one(root, '.fit-toggle--drops'));

/** A night mark's state, by its class. */
function nightStatus(mark: Element): string {
  return ['start', 'bench', 'none'].find((status) => mark.classList.contains(`night--${status}`))!;
}

/** The user's roster as the table draws it: Angular's `sortedRoster()`. */
function rosterRows(root: ParentNode) {
  return all(root, 'section.roster app-roster-table tbody tr.player-row').map((row) => ({
    name: words(row.querySelector('.player-name')),
    score: ownText(one(row, 'td.score')),
    starts: words(one(row, 'td.starts-col')),
    clubGames: words(one(row, 'td.games-col')),
    nights: all(row, '.night').map(nightStatus),
    /** "Mon Oct 12", each night's date as its mark's label says it. */
    dates: all(row, '.night').map((mark) => (mark.getAttribute('aria-label') ?? '').split(':')[0]),
  }));
}

/** Each game day's runs of open positions, a list of chips each. */
function dayRuns(root: ParentNode, selector = '.day-room') {
  return all(root, '.day .day-rooms').map((line) =>
    all(line, selector).map((run) => all(run, '.room-chip').map((chip) => words(chip))),
  );
}

/** The rows the free agents table was last handed (see the comment at the top). */
function freeAgentsTable(): FreeAgentsTableProps {
  const props = mocks.tables.freeAgents;
  if (!props) {
    throw new Error('The free agents table was never drawn');
  }
  return props;
}

function rosterTable(): RosterTableProps {
  const props = mocks.tables.roster;
  if (!props) {
    throw new Error('The roster table was never drawn');
  }
  return props;
}

/** The demo's admin controls. */
const demoToggle = (root: ParentNode) => tickOf(one(root, '.demo-toggle'));

/**
 * Turns off, in the demo's Stats menu, every scoring stat but those named, skaters' and goalies'
 * alike: what Angular's case sets `activeScoringColumns` to.
 */
async function scoreOnly(user: UserEvent, keep: readonly string[]): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Stats' }));
  await waitFor(() => expect(document.querySelector('app-columns-menu')).not.toBeNull());
  for (const tab of ['Skater', 'Goalie']) {
    await user.click(button(document, 'app-columns-menu [role="tab"]', tab));
    for (;;) {
      const extra = all(document, 'app-columns-menu .add-row[aria-checked="true"]').find(
        (row) => !keep.includes(words(row.querySelector('.add-key'))),
      );
      if (!extra) {
        break;
      }
      await user.click(extra);
    }
  }
}

/**
 * Whether a ranking scores a drop's games: in the cases that count them, every listed skater's own
 * line has no game (each C and LW seat is taken), so a skater line with games is a lifted one.
 */
function scoresALift(input: RankingInput): boolean {
  return input.projections.some(
    (projection) =>
      projection.type === 'skater' &&
      ((projection.stats.utility as Record<string, number>)['gp'] ?? 0) > 0,
  );
}

describe('StreamerPlannerComponent', () => {
  let chosen: ChosenLeague | null = null;
  let settings = SETTINGS;
  /** The user's own team, as the BFF answers with it. */
  let myTeam: PlannerMyTeamResponse = { found: false, players: [], lines: [] };
  /** Whether the account is connected to Yahoo, and the leagues it lists. */
  let connected = true;
  let leagues: LeagueSummary[] = [];

  beforeEach(() => {
    mocks.layout.set('desktop');
    chosen = null;
    mocks.today = '2026-10-12';
    settings = SETTINGS;
    myTeam = { found: false, players: [], lines: [] };
    connected = true;
    // Two, so that neither is picked for the reader: only a remembered league is read.
    leagues = [
      { leagueKey: LEAGUE.leagueId, name: LEAGUE.name },
      { leagueKey: '465.l.2', name: 'Work League' },
    ];
    localStorage.clear();
    mocks.pageSize = null;
    mocks.espnLeaguesEnabled = null;
    mocks.tables.freeAgents = undefined;
    mocks.tables.roster = undefined;
    mocks.weeks.mockReset().mockImplementation(() => Promise.resolve(WEEKS));
    mocks.teams
      .mockReset()
      .mockImplementation((stretch) => Promise.resolve(strength(stretch.start, stretch.end)));
    mocks.myTeam.mockReset().mockImplementation(() => Promise.resolve(myTeam));
    mocks.freeAgents.mockReset().mockResolvedValue({
      creases: [],
      players: [
        skater('1', 'Second Best', 1, 1),
        skater('2', 'Top Scorer', 3, 1, 'EDM', ['C', 'LW']),
        goalie('3', 'Waiver Goalie', 1),
      ],
    });
    mocks.poolFreeAgents.mockReset();
    mocks.settings.mockReset().mockImplementation(() => Promise.resolve(settings));
    mocks.connection.mockReset().mockImplementation(() => Promise.resolve({ connected }));
    mocks.leagues.mockReset().mockImplementation(() => Promise.resolve({ leagues }));
    // Yahoo's consent page is never reached: the request to start it never answers.
    mocks.startYahooConnect.mockReset().mockReturnValue(new Promise(() => undefined));
  });

  async function render() {
    if (chosen) {
      leagueChoice.choose(chosen);
    } else {
      leagueChoice.forget();
    }
    const view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <StreamerPlanner />
      </QueryClientProvider>,
      '/streamer-planner',
    );
    await flush();
    return view;
  }

  it('opens on the rest of this week, with every night of it', async () => {
    const { container } = await render();

    expect(mocks.teams).toHaveBeenCalledWith(THIS_WEEK);
    expect(nights(container).map(dateOf)).toEqual([
      'Oct 12',
      'Oct 13',
      'Oct 14',
      'Oct 15',
      'Oct 16',
      'Oct 17',
      'Oct 18',
    ]);
    const second = nights(container)[1];
    expect([dateOf(second), words(second.querySelector('.day-count'))]).toEqual(['Oct 13', '3']);
    expect(second.classList).toContain('day--off-night');
    expect(presetButtons(container).map(pressed)).toEqual([true, false, false]);
    expect(countedNights(container)).toHaveLength(2);
    expect(all(container, '.day--past')).toHaveLength(0);
    // Monday has no days before it, so nothing is asked for them.
    expect(mocks.teams).toHaveBeenCalledTimes(1);
  });

  // A night already played is not a night to stream for.
  it('starts today rather than on Monday, and draws the days before it as the week they were', async () => {
    mocks.today = '2026-10-14';
    const user = userEvent.setup();
    const { container } = await render();

    expect(mocks.teams).toHaveBeenCalledWith({ start: '2026-10-14', end: '2026-10-18' });
    expect(nights(container)).toHaveLength(5);
    expect(mocks.teams).toHaveBeenCalledWith({ start: '2026-10-12', end: '2026-10-13' });
    const past = all(container, '.day--past');
    expect(past.map((day) => words(day.querySelector('.day-date')))).toEqual(['Oct 12', 'Oct 13']);
    expect(past.length).toBe(2);
    expect(past[0].textContent).toContain('No games');
    expect(words(past[1].querySelector('.day-count'))).toBe('3');
    expect(past[1].querySelector('input')).toBeNull();
    const days = nights(container);
    expect(days.length).toBe(5);
    // The month sits in an element of its own, which a phone hides to fit the cell.
    const date = one(days[0], '.day-date');
    expect(words(date)).toBe('Oct 14');
    expect(words(one(date, '.day-month'))).toBe('Oct');

    // Each preset's stretch, as its pill puts it in the From and To fields.
    const presets: [string, Stretch][] = [];
    for (const preset of presetButtons(container)) {
      await user.click(preset);
      const [from, to] = dateFields(container);
      presets.push([words(preset), { start: from.value, end: to.value }]);
    }
    expect(presets).toEqual([
      ['This week', { start: '2026-10-14', end: '2026-10-18' }],
      ['Next week', { start: '2026-10-19', end: '2026-10-25' }],
      ['Two weeks', { start: '2026-10-14', end: '2026-10-25' }],
    ]);
  });

  it('moves to next week, or to both weeks, at a word', async () => {
    const user = userEvent.setup();
    const { container } = await render();

    await user.click(presetButton(container, 'Next week'));
    await flush();
    expect(pressed(presetButton(container, 'Next week'))).toBe(true);
    expect(mocks.teams).toHaveBeenCalledWith({ start: '2026-10-19', end: '2026-10-25' });

    await user.click(presetButton(container, 'Two weeks'));
    await flush();
    expect(mocks.teams).toHaveBeenCalledWith({ start: '2026-10-12', end: '2026-10-25' });
  });

  it('takes any two dates, held to today, the season and the longest stretch the server rates', async () => {
    const { container } = await render();
    const [from, to] = dateFields(container);
    const stretch = () => ({ start: from.value, end: to.value });

    // The rest of this week and Monday and Tuesday of the next: no preset says that.
    fireEvent.change(to, { target: { value: '2026-10-20' } });
    expect(stretch()).toEqual({ start: '2026-10-12', end: '2026-10-20' });
    expect(presetButtons(container).some(pressed)).toBe(false);

    // A start past the end takes the end with it.
    fireEvent.change(from, { target: { value: '2026-10-21' } });
    expect(stretch()).toEqual({ start: '2026-10-21', end: '2026-10-21' });

    // A start in the past is today; an end too far off is the longest stretch.
    fireEvent.change(from, { target: { value: '2026-10-01' } });
    expect(stretch().start).toBe('2026-10-12');
    fireEvent.change(to, { target: { value: '2026-12-25' } });
    expect(stretch().end).toBe('2026-11-11');
    expect(to.max).toBe('2026-11-11');

    // Nothing typed, nothing changed; the box is put back to what is on screen. (A date field
    // holds no "not a date": the browser empties it, and the page writes the stretch back.)
    fireEvent.change(to, { target: { value: 'not a date' } });
    expect(stretch().end).toBe('2026-11-11');
    expect(to.value).toBe('2026-11-11');
  });

  // Not in Angular's spec: React's `onChange` is the browser's `input`, which a date field sends
  // while its digits are still being typed; Angular's `(change)` waits for the date to be set.
  it('reads a typed date only once it is set, not while its digits are typed', async () => {
    const { container } = await render();
    const [, to] = dateFields(container);
    await flush();
    mocks.teams.mockClear();

    fireEvent.input(to, { target: { value: '2026-10-20' } });
    await flush();
    expect(mocks.teams).not.toHaveBeenCalled();
    expect(presetButtons(container).some(pressed)).toBe(true);

    fireEvent.change(to, { target: { value: '2026-10-20' } });
    await flush();
    expect(mocks.teams).toHaveBeenCalledWith({ start: '2026-10-12', end: '2026-10-20' });
  });

  it("ranks the teams by the server's skater rank alone", async () => {
    const { container } = await render();

    // TBL has the better goalie rank, which the page does not read.
    expect(teamRows(container).map((row) => [row.rank, row.team])).toEqual([
      ['1', 'EDM'],
      ['2', 'TBL'],
    ]);
  });

  it('asks no skaters-or-goalies question: the free agents are one list', async () => {
    const { container } = await render();

    expect(all(container, '.segmented')).toHaveLength(0);
  });

  it('re-rates the teams over the nights left when one is unticked, and forgets that on a new stretch', async () => {
    const user = userEvent.setup();
    const { container } = await render();

    await user.click(tickOf(nightOn(container, 'Oct 13')));

    expect(countedNights(container)).toHaveLength(1);
    // Only the Oct 15 game is left, a home game the server put at 0.9324, for both teams alike.
    expect(teamRows(container).map((row) => [row.team, row.score, row.games])).toEqual([
      ['EDM', '0.93', '1'],
      ['TBL', '0.93', '1'],
    ]);

    await user.click(presetButton(container, 'Next week'));
    await flush();
    expect(all(container, 'div.day.day--out')).toHaveLength(0);
    expect(nights(container).every((cell) => tickOf(cell).checked)).toBe(true);
  });

  it('renders a night per day with its games, and a row per team', async () => {
    const { container } = await render();

    const days = nights(container);
    expect(days.length).toBe(7);
    expect(words(days[1])).toContain('3 games');
    expect(words(days[0])).toContain('No games');
    // The off-night is marked with the word on the night itself, read out in full; its tooltip
    // says what the short word stands for, and nothing under the strip repeats it.
    const marks = all(days[1], '.day-mark');
    expect(marks.length).toEqual(1);
    expect(one(marks[0], '[aria-hidden="true"]').textContent).toEqual('Off');
    expect(one(marks[0], '.sr-only').textContent).toEqual('Off-night');
    expect(describedText(marks[0])).toEqual('Off-night');
    expect(all(days[0], '.day-mark').length).toEqual(0);
    expect(all(container, '.range-legend')).toHaveLength(0);
    // Nothing under the strip names the week or counts the days kept: the strip itself says both.
    expect(words(container)).not.toContain('Week 2');
    expect(words(container)).not.toContain('days selected');
    expect(words(container)).toContain('Select a league above');
  });

  it('says so when no schedule is published', async () => {
    mocks.weeks.mockResolvedValue({ weeks: [] });
    const { container } = await render();

    expect(words(container)).toContain("hasn't published this season's schedule");
  });

  it('opens on the free agents while no league is picked, their card asking for one', async () => {
    const { container } = await render();

    expect(pressed(viewButton(container, 'Free Agents'))).toBe(true);
    expect(shown(container)).toEqual(['free-agents']);
    expect(words(one(container, 'section.free-agents'))).toContain('Select a league above');
  });

  describe('with a league chosen', () => {
    beforeEach(() => {
      chosen = LEAGUE;
    });

    it('shows one table at a time, opening on the free agents', async () => {
      const user = userEvent.setup();
      const { container } = await render();
      const buttons = all(container, '.views button');
      const pressedNow = () => buttons.map((view) => view.getAttribute('aria-pressed'));

      expect(buttons.map((view) => words(view))).toEqual([
        'Free Agents',
        'My Roster',
        'Team Schedules',
      ]);
      expect(pressedNow()).toEqual(['true', 'false', 'false']);
      expect(shown(container)).toEqual(['free-agents']);

      await user.click(buttons[2]);
      expect(pressedNow()).toEqual(['false', 'false', 'true']);
      expect(shown(container)).toEqual(['teams']);

      await user.click(buttons[1]);
      expect(shown(container)).toEqual(['roster']);

      await user.click(buttons[0]);
      expect(shown(container)).toEqual(['free-agents']);
    });

    it("ranks the free agents by the league's own scoring, not by the raw stat line", async () => {
      const { container } = await render();

      expect(mocks.freeAgents).toHaveBeenCalledWith(LEAGUE_READ, THIS_WEEK);
      // 3 goals and an assist pays 11; one of each pays 5. Order follows the money.
      expect(names(container)).toEqual(['Top Scorer', 'Second Best', 'Waiver Goalie']);
      expect(agents(container)[0].score).toBe('11.0');
      expect(freeAgentsTable().rows[0].score).toBeCloseTo(11, 5);
      expect(headings(container)).toContain('Points');
      // The table writes each line in the league's categories, in the league's order.
      expect(all(container, 'section.free-agents thead th.stat-col').map(words)).toEqual([
        'G',
        'A',
      ]);
    });

    it('sets off the best three in one list of skaters and goalies that positions narrow', async () => {
      const user = userEvent.setup();
      const { container } = await render();

      expect(agents(container).filter((row) => row.top)).toHaveLength(3);
      expect(freeAgentsTable().top).toBe(3);
      expect(names(container)).toEqual(['Top Scorer', 'Second Best', 'Waiver Goalie']);
      expect(words(container)).toContain('1–3 of 3');
      expect(all(container, '.positions button').map(words).slice(2)).toEqual([
        'C',
        'LW',
        'RW',
        'D',
        'G',
      ]);

      await user.click(positionButton(container, 'LW'));
      expect(names(container)).toEqual(['Top Scorer']);
      await user.click(positionButton(container, 'LW'));
      await user.click(positionButton(container, 'D'));
      expect(words(container)).toContain('No available player at these positions');
      await user.click(positionButton(container, 'All'));
      expect(names(container)).toHaveLength(3);

      // "All skaters" picks the four skater positions, so the goalie leaves and LW can follow.
      await user.click(positionButton(container, 'All skaters'));
      expect(pressed(positionButton(container, 'All skaters'))).toBe(true);
      expect(
        all(container, '.positions button')
          .slice(2)
          .filter(pressed)
          .map((position) => words(position)),
      ).toEqual(['C', 'LW', 'RW', 'D']);
      expect(names(container)).toEqual(['Top Scorer', 'Second Best']);
      await user.click(positionButton(container, 'LW'));
      expect(pressed(positionButton(container, 'All skaters'))).toBe(false);
      await user.click(positionButton(container, 'All skaters'));
      expect(pressed(positionButton(container, 'All skaters'))).toBe(true);
      await user.click(positionButton(container, 'All skaters'));
      expect(all(container, '.positions button').slice(2).some(pressed)).toBe(false);
      expect(pressed(positionButton(container, 'All'))).toBe(true);
    });

    it('narrows the list to the goalies, each keeping his place among everyone', async () => {
      const user = userEvent.setup();
      const { container } = await render();

      await user.click(positionButton(container, 'G'));

      // Third of everyone available: one of the best three, whatever the list is narrowed to.
      expect(agents(container).map((row) => [row.name, row.rank])).toEqual([['Waiver Goalie', 3]]);
      expect(words(container)).toContain('1 of 1');
      expect(freeAgentsTable().top).toBe(3);
      expect(agents(container)[0].top).toBe(true);

      await user.click(positionButton(container, 'LW'));
      expect(names(container)).toEqual(['Top Scorer', 'Waiver Goalie']);
    });

    it('searches the list by name, each player keeping his place among everyone', async () => {
      const user = userEvent.setup();
      const { container } = await render();
      const input = () => one(container, 'input.search-input');

      await user.type(input(), 'goalie');
      expect(agents(container).map((row) => [row.name, row.rank])).toEqual([['Waiver Goalie', 3]]);

      await user.click(positionButton(container, 'LW'));
      expect(words(container)).toContain(
        'No available player at these positions matches "goalie".',
      );
      await user.click(positionButton(container, 'All'));
      await user.clear(input());
      expect(agents(container)).toHaveLength(3);
    });

    function longList(length: number): FreeAgentWeek {
      return {
        creases: [],
        players: Array.from({ length }, (_, index) =>
          skater(`${index + 1}`, `Skater ${index + 1}`, length - index, 0, 'EDM', [
            index % 2 === 0 ? 'C' : 'D',
          ]),
        ),
      };
    }

    it('sorts the whole list by a column before paging it, in a points league too', async () => {
      // Goals rank them; the assists run the other way, so the most assists are at the bottom.
      mocks.freeAgents.mockResolvedValue({
        creases: [],
        players: Array.from({ length: 30 }, (_, index) =>
          skater(`${index + 1}`, `Skater ${index + 1}`, 30 - index, index),
        ),
      });
      const user = userEvent.setup();
      const { container } = await render();
      await user.click(pagerButton(container, 'Next page'));
      expect(agents(container).some((row) => row.top)).toBe(false);

      await user.click(heading(container, 'A').querySelector('button')!);

      // The most assists of all thirty, not of the page on screen, and the list from its top.
      expect(pageLabel(container)).toBe('Page 1 of 2');
      expect(agents(container)[0].name).toBe('Skater 30');
      expect(agents(container)[0].rank).toBe(30);
      // The head of a list sorted by assists is not the best picks.
      expect(freeAgentsTable().top).toBe(0);
      expect(heading(container, 'A').getAttribute('aria-sort')).toBe('descending');
      expect(freeAgentsTable().sort).toEqual({ key: 'assists', descending: true });

      // Pressed again, the fewest first; the score heading brings the ranked list back.
      await user.click(heading(container, 'A').querySelector('button')!);
      expect(agents(container)[0].name).toBe('Skater 1');
      await user.click(heading(container, 'Points').querySelector('button')!);
      expect(agents(container)[0].rank).toBe(1);
      expect(freeAgentsTable().top).toBe(3);
      expect(agents(container).filter((row) => row.top)).toHaveLength(3);
    });

    it('shows a long list a page at a time, and starts over on other positions', async () => {
      mocks.freeAgents.mockResolvedValue(longList(60));
      const user = userEvent.setup();
      const { container } = await render();

      expect(agents(container)).toHaveLength(25);
      expect(agents(container)[0].rank).toBe(1);
      expect(words(container)).toContain('1–25 of 60');
      expect(words(container)).toContain('Page 1 of 3');

      await user.click(pagerButton(container, 'Next page'));
      expect(agents(container).map((row) => row.rank)).toEqual(
        Array.from({ length: 25 }, (_, index) => index + 26),
      );
      expect(words(container)).toContain('26–50 of 60');
      // Nobody on a later page is one of the best picks.
      expect(agents(container).some((row) => row.top)).toBe(false);

      // The last page holds what is left, and there is no page past it.
      await user.click(pagerButton(container, 'Next page'));
      expect(pagerButton(container, 'Next page').disabled).toBe(true);
      await user.click(pagerButton(container, 'Next page'));
      expect(pageLabel(container)).toBe('Page 3 of 3');
      expect(agents(container)).toHaveLength(10);
      expect(agents(container)[0].rank).toBe(51);

      // Thirty defensemen: another list, so its first page.
      await user.click(positionButton(container, 'D'));
      expect(pageLabel(container)).toBe('Page 1 of 2');
      // A narrowed list keeps each player's place among all of them.
      expect(agents(container)[0].rank).toBe(2);

      // Back to everyone: another list again.
      await user.click(pagerButton(container, 'Next page'));
      await user.click(positionButton(container, 'All'));
      expect(pageLabel(container)).toBe('Page 1 of 3');
    });

    it('turns the page buttons off at either end, and draws none for a single page', async () => {
      mocks.freeAgents.mockResolvedValue(longList(30));
      const user = userEvent.setup();
      const { container } = await render();

      expect(pagerButton(container, 'Previous page').disabled).toBe(true);
      expect(pagerButton(container, 'Next page').disabled).toBe(false);

      await user.click(pagerButton(container, 'Next page'));
      expect(pageLabel(container)).toBe('Page 2 of 2');
      expect(pagerButton(container, 'Previous page').disabled).toBe(false);
      expect(pagerButton(container, 'Next page').disabled).toBe(true);

      await user.selectOptions(pageSizeSelect(container), '50');
      expect(all(container, 'nav.pager')).toHaveLength(0);
      expect(words(container)).toContain('1–30 of 30');
    });

    it('opens on ten a page on a phone and twenty-five on a desktop', async () => {
      mocks.freeAgents.mockResolvedValue(longList(60));
      mocks.layout.set('phone');
      const { container } = await render();

      expect(pageSizeSelect(container).value).toBe('10');
      expect(agents(container)).toHaveLength(10);
      expect(pageLabel(container)).toBe('Page 1 of 6');

      act(() => mocks.layout.set('desktop'));
      expect(pageSizeSelect(container).value).toBe('25');
      expect(agents(container)).toHaveLength(25);
    });

    it('keeps the page size picked for its layout alone, and keeps the first player on screen', async () => {
      mocks.freeAgents.mockResolvedValue(longList(120));
      const user = userEvent.setup();
      const first = await render();

      // On the third page, 51 to 75; at 10 a page, the page holding 51 is the sixth.
      await user.click(pagerButton(first.container, 'Next page'));
      await user.click(pagerButton(first.container, 'Next page'));
      await user.selectOptions(pageSizeSelect(first.container), '10');
      expect(pageLabel(first.container)).toBe('Page 6 of 12');
      expect(agents(first.container)[0].rank).toBe(51);

      // Not a size on offer: nothing changes. (The select has no 7 to pick, so the change it
      // sends carries no size at all.)
      fireEvent.change(pageSizeSelect(first.container), { target: { value: '7' } });
      expect(agents(first.container)).toHaveLength(10);
      expect(pageLabel(first.container)).toBe('Page 6 of 12');

      // The desktop's choice is remembered, on its first page.
      first.unmount();
      const { container } = await render();
      expect(pageSizeSelect(container).value).toBe('10');
      expect(agents(container)).toHaveLength(10);
      expect(pageLabel(container)).toBe('Page 1 of 12');

      // The phone has a choice of its own, and picking it leaves the desktop's alone.
      act(() => mocks.layout.set('phone'));
      await user.selectOptions(pageSizeSelect(container), '50');
      act(() => mocks.layout.set('desktop'));
      expect(pageSizeSelect(container).value).toBe('10');
      expect(agents(container)).toHaveLength(10);
      act(() => mocks.layout.set('phone'));
      expect(pageSizeSelect(container).value).toBe('50');
      expect(agents(container)).toHaveLength(50);
    });

    it("scales a free agent's line to the share of his club's games on the nights counted", async () => {
      const user = userEvent.setup();
      const { container } = await render();

      // EDM plays Oct 13 and Oct 15; leaving Oct 13 out halves every Oilers' line.
      await user.click(tickOf(nightOn(container, 'Oct 13')));

      const top = agents(container)[0];
      expect(top.name).toBe('Top Scorer');
      expect(top.score).toBe('5.5');
      expect(top.games).toBe('1');
      // The line the table writes is the one the score was reached from, not the whole stretch's.
      expect(top.stats).toMatchObject({ G: '1.5', A: '0.5' });
      const topRow = freeAgentsTable().rows[0];
      expect(topRow.score).toBeCloseTo(5.5, 5);
      expect(topRow.line.stats.scoring).toMatchObject({ goals: 1.5, assists: 0.5 });
      expect(topRow.player.projection.stats.scoring).toMatchObject({ goals: 3, assists: 1 });
      // The Lightning goalie's club is spelt TB by the platform and TBL by the NHL. In no crease,
      // his 1.5 starts come to 0.75 on the nights counted, and a start is whole: one, not two.
      const waiver = agents(container).find((row) => row.name === 'Waiver Goalie');
      expect(waiver?.games).toBe('1');
    });

    it('gives a skater the line of the whole games he is shown on, not of the fraction', async () => {
      mocks.freeAgents.mockResolvedValue({
        creases: [],
        players: [{ ...skater('2', 'Top Scorer', 3, 1), expectedGames: 1.8 }],
      });
      const user = userEvent.setup();
      const { container } = await render();

      const scoring = () =>
        freeAgentsTable().rows[0].line.stats.scoring as unknown as Record<string, number>;

      // Every night counted: 1.8 games is two, and his 3 goals over 1.8 games become two games'.
      expect(agents(container)[0].games).toBe('2');
      expect(scoring()['goals']).toBeCloseTo((3 * 2) / 1.8);

      // Oct 13 left out: 0.9 games is one, and the line one game's, not 0.9's.
      await user.click(tickOf(nightOn(container, 'Oct 13')));
      expect(agents(container)[0].games).toBe('1');
      expect(scoring()['goals']).toBeCloseTo(1.5 / 0.9);
      expect(scoring()['assists']).toBeCloseTo(0.5 / 0.9);
      // Scored on the engine's two decimals: 1.67 goals at 3 and 0.56 assists at 2.
      expect(freeAgentsTable().rows[0].score).toBeCloseTo(6.13, 5);
      expect(agents(container)[0].score).toBe('6.1');
    });

    it("gives a club's one counted game to its likelier starter, and the other no line", async () => {
      settings = {
        ...SETTINGS,
        statWeights: { goals: 3, assists: 2, w: 4 },
        activeScoringColumns: ['goals', 'assists', 'w'],
      };
      const shared = (share: number) => [
        { date: '2026-10-13', share },
        { date: '2026-10-15', share },
      ];
      mocks.freeAgents.mockResolvedValue({
        creases: [
          {
            team: 'TBL',
            goalies: [
              { playerId: '3', nights: shared(0.48) },
              { playerId: '4', nights: shared(0.44) },
              // Rostered in the league, so not a row: his starts are still not theirs.
              { nights: shared(0.08) },
            ],
          },
        ],
        players: [goalie('4', 'Backup', 1), goalie('3', 'Likelier Starter', 1)],
      });
      const user = userEvent.setup();
      const { container } = await render();

      // Only Oct 15 is left: one game, and it is the likelier starter's.
      await user.click(tickOf(nightOn(container, 'Oct 13')));

      expect(agents(container).map((row) => [row.name, row.games])).toEqual([
        ['Likelier Starter', '1'],
        ['Backup', '0'],
      ]);
      const [first, second] = freeAgentsTable().rows;
      // A win in one and a half starts is two thirds of one a start.
      expect(first.line.stats.scoring).toMatchObject({ w: 2 / 3 });
      // Scored on the two decimals the engine keeps: 0.67 wins at 4 apiece.
      expect(first.score).toBeCloseTo(2.68, 5);
      expect(second.games).toBe(0);
      expect(second.score).toBe(0);
      expect(second.line.stats.scoring).toMatchObject({ w: 0, sv: 0, svPct: 0 });
    });

    describe("with the user's own team", () => {
      /** A Lightning skater on the user's roster: TB plays both of the stretch's game days. */
      const mine = (playerId: string, positions: string[], out = false) => ({
        playerId,
        name: `Mine ${playerId}`,
        teamAbbrev: 'TB',
        type: 'skater',
        positions,
        out,
      });
      /** The two free agents who are skaters: an Oilers C and an Oilers C/LW. */
      const SKATERS = ['Top Scorer', 'Second Best'];
      const skaterRows = (root: ParentNode) =>
        agents(root).filter((row) => SKATERS.includes(row.name));

      beforeEach(() => {
        // Two Cs, a Util and two LWs taken every night; the RWs, the Ds and the Gs are open.
        myTeam = {
          found: true,
          teamName: 'Howe Hard',
          players: [
            mine('10', ['C']),
            mine('11', ['C']),
            mine('12', ['C']),
            mine('13', ['LW']),
            mine('14', ['LW']),
            mine('15', ['D'], true),
          ],
          lines: [],
        };
      });

      it('marks each game day with who would still start, and asks for the team once', async () => {
        const { container } = await render();

        // With the stretch, so each player's line over it comes with the roster.
        expect(mocks.myTeam).toHaveBeenCalledWith(LEAGUE_READ, THIS_WEEK);
        expect(mocks.myTeam).toHaveBeenCalledTimes(1);
        const night = nightOn(container, 'Oct 13');
        expect(
          all(night, '.day-room--open .room-chip')
            .map((chip) => words(chip))
            .join(', '),
        ).toBe('RW, D, G');
        // A day without games has no lineup to fill.
        expect(nights(container)[0].querySelector('.day-rooms')).toBeNull();
        // The room as the lineup stands is a run of green chips, one a position, as the yellow
        // a drop opens is, and the line under the nights says what green means.
        expect(dayRuns(container, '.day-room:not(.day-room--drop)')).toEqual([
          [['RW', 'D', 'G']],
          [['RW', 'D', 'G']],
        ]);
        expect(dayRuns(container, '.day-room--open')).toEqual([
          [['RW', 'D', 'G']],
          [['RW', 'D', 'G']],
        ]);
        expect(words(one(container, '.range-legend--open'))).toBe('Available in your roster');
        expect(words(one(container, '.free-agents .fit-toggle'))).toBe('Fit to my roster');
      });

      it('counts a night in or out from anywhere in its cell, its open positions having no tip', async () => {
        const user = userEvent.setup();
        const { container } = await render();
        const room = one(container, '.day-room--open');
        const cell = room.closest('.day')!;
        const tick = tickOf(cell);
        expect(
          [room, ...all(room, '*')].some((part) => part.hasAttribute('aria-describedby')),
        ).toBe(false);
        expect(tick.checked).toBe(true);

        // The green positions explain nothing, so a tap on them counts like the rest of the cell.
        await user.click(room);
        expect(tick.checked).toBe(false);

        await user.click(one(cell, '.day-games'));
        expect(tick.checked).toBe(true);

        // The tick box counts once, not once for itself and once for the cell around it.
        await user.click(tick);
        expect(tick.checked).toBe(false);
        await user.click(one(cell, '.day-tick'));
        expect(tick.checked).toBe(true);
      });

      it('leaves a dark night be, however it is tapped', async () => {
        const user = userEvent.setup();
        const { container } = await render();
        const cell = one(container, '.day--dark');
        expect(tickOf(cell).checked).toBe(true);
        await user.click(cell);
        expect(tickOf(cell).checked).toBe(true);
        expect(cell.classList.contains('day--out')).toBe(false);
      });

      it('scores a free agent only on the game days he would start, until that is unticked', async () => {
        const user = userEvent.setup();
        const { container } = await render();

        // The free agents are an Oilers C and a C/LW, and every C and LW seat is taken.
        expect(skaterRows(container).map((row) => row.games)).toEqual(['0', '0']);
        expect(skaterRows(container).map((row) => row.score)).toEqual(['0.0', '0.0']);
        // A G seat is open both nights, so the goalie keeps his starts.
        const waiver = agents(container).find((row) => row.name === 'Waiver Goalie');
        expect(waiver?.games).toBe('2');

        await user.click(fitBox(container));
        expect(agents(container)[0].name).toBe('Top Scorer');
        expect(agents(container)[0].games).toBe('2');
      });

      it('shows beside a free agent the games only a drop makes room for, and scores none of them', async () => {
        const user = userEvent.setup();
        const { container } = await render();

        // Both nights a drop opens a C and a LW, so each Oilers forward would play both, though
        // in place of the player dropped: beside his games, not in them or in his score.
        expect(skaterRows(container).map((row) => row.dropGames)).toEqual(['+2', '+2']);
        expect(skaterRows(container).map((row) => row.score)).toEqual(['0.0', '0.0']);
        // What the two games would give him: his line over them, scored, beside the bare one. Only
        // for a row on screen, since each is a ranking of the whole list of its own.
        expect(freeAgentsTable().listed!.every((row) => row.lifted === undefined)).toBe(true);
        for (const row of skaterRows(container)) {
          expect(Number(row.lift)).toBeGreaterThan(0);
        }
        for (const row of freeAgentsTable().rows.filter((shown) => shown.line.type === 'skater')) {
          expect(row.lifted?.score).toBeGreaterThan(0);
          expect(row.lifted?.line.stats.utility.gp).toBeGreaterThan(row.line.stats.utility.gp ?? 0);
        }
        // The goalie's G seat is open as it stands: nothing for a drop to add.
        const waiver = agents(container).find((row) => row.name === 'Waiver Goalie');
        expect(waiver?.dropGames).toBeNull();
        expect(waiver?.lift).toBeNull();
        const goalieRow = freeAgentsTable().rows.find((row) => row.line.type === 'goalie');
        expect(goalieRow?.dropGames).toBe(0);
        expect(goalieRow?.lifted).toBeUndefined();

        // Ranked over every night counted, there is no room to tell apart.
        await user.click(fitBox(container));
        expect(agents(container).every((row) => row.dropGames === null)).toBe(true);
        expect(freeAgentsTable().listed!.every((row) => row.dropGames === undefined)).toBe(true);
      });

      // Scored all together, every lifted line shifted the z-score pool for the others, and a
      // player given one game more read as losing a point while the rest were given two.
      it('scores what a drop would add to a z-score against the list as it stands', async () => {
        settings = GOALS_AND_ASSISTS;
        const { container } = await render();
        const skaters = freeAgentsTable().rows.filter((row) => row.line.type === 'skater');

        expect(skaters).toHaveLength(2);
        for (const row of skaters) {
          // Games added to a line never cost it against a pool the line does not move.
          expect(row.lifted!.score).toBeGreaterThan(row.score);
        }
        expect(skaterRows(container).every((row) => row.lift?.startsWith('+'))).toBe(true);
      });

      // A z-score lift is a ranking of the whole list of its own; scored for everyone at once
      // they held up every tick on the page by a second.
      it('scores what a drop would add only for the rows on screen, and once each', async () => {
        settings = GOALS_AND_ASSISTS;
        // A page of one, as Angular's case sets it: no control offers it.
        mocks.pageSize = 1;
        const user = userEvent.setup();
        const { container } = await render();
        // Ranked afresh, with nothing scored yet: the first render scored the first page. The
        // drops counted, every lifted line is a row's own line, and there is nothing to lift.
        await user.click(dropsBox(container));
        // Spied on from here, not before the first press as Angular's case does: Angular's
        // computeds waited to be read, where React ranks the list counted with the drops as soon
        // as the box is pressed, those lines with a drop's games in them.
        const rankOverall = vi.spyOn(ProjectionRanking.prototype, 'rankOverall');
        const lifts = () => rankOverall.mock.calls.filter(([input]) => scoresALift(input)).length;
        await user.click(dropsBox(container));

        expect(freeAgentsTable().listed!.every((row) => row.lifted === undefined)).toBe(true);
        // React works out the page on screen as the list is ranked, where Angular's waited for
        // `visible()` to be read: the one row on screen has had its lift scored, and nothing else.
        expect(lifts()).toBe(1);
        expect(freeAgentsTable().rows).toHaveLength(1);
        expect(freeAgentsTable().rows[0].lifted).toBeDefined();
        rankOverall.mockClear();

        await user.click(pagerButton(container, 'Next page'));
        await user.click(pagerButton(container, 'Previous page'));
        expect(freeAgentsTable().rows[0].lifted).toBeDefined();
        // The second page's lift, and nothing more: the first page's was kept, and turning the
        // page ranked nothing else.
        expect(lifts()).toBe(1);
        expect(rankOverall).toHaveBeenCalledTimes(1);
      });

      it('counts the games a drop makes room for, for everyone at once, from a second tick box', async () => {
        const user = userEvent.setup();
        const { container } = await render();
        expect(fitToggles(container)).toEqual([
          'Fit to my roster',
          'Include games a drop would open',
        ]);
        expect(dropsBox(container).checked).toBe(false);
        expect(freeAgentsTable().dropsCounted).toBe(false);

        await user.click(dropsBox(container));
        expect(dropsBox(container).checked).toBe(true);
        expect(freeAgentsTable().dropsCounted).toBe(true);
        // The two games each Oilers forward would play with a drop are his games now, and his
        // score is the line over them, with nothing left for a drop to add; his figures are yellow.
        expect(skaterRows(container).map((row) => row.games)).toEqual(['2', '2']);
        expect(skaterRows(container).every((row) => row.inDrop)).toBe(true);
        expect(
          freeAgentsTable()
            .listed!.filter((row) => row.line.type === 'skater')
            .map((row) => row.dropGames),
        ).toEqual([2, 2]);
        expect(skaterRows(container).every((row) => Number(row.score) > 0)).toBe(true);
        expect(agents(container).every((row) => row.lift === null)).toBe(true);
        expect(freeAgentsTable().rows.every((row) => row.lifted === undefined)).toBe(true);
        // Ranked on them: the best Oiler leads the list again.
        expect(agents(container)[0].name).toBe('Top Scorer');

        // Without the room there is nothing to open, so the second box goes with the first.
        await user.click(fitBox(container));
        expect(fitToggles(container)).toEqual(['Fit to my roster']);
        expect(freeAgentsTable().dropsCounted).toBe(false);
      });

      // A box that changes nothing in the list only confuses: with no counted night a drop opens
      // anything on, it is not offered, and a tick left in it counts nothing.
      it('offers the drop box only while a counted night has something a drop opens', async () => {
        const user = userEvent.setup();
        const { container } = await render();
        await user.click(dropsBox(container));
        expect(freeAgentsTable().dropsCounted).toBe(true);

        // Both game nights have yellow positions; with neither counted, nothing is left to open.
        await user.click(tickOf(nightOn(container, 'Oct 13')));
        await user.click(tickOf(nightOn(container, 'Oct 15')));
        expect(all(container, '.fit-toggle--drops')).toHaveLength(0);
        expect(fitToggles(container)).toEqual(['Fit to my roster']);
        expect(freeAgentsTable().dropsCounted).toBe(false);

        // One of them counted again brings the box back, ticked as it was left.
        await user.click(tickOf(nightOn(container, 'Oct 15')));
        expect(fitToggles(container)).toEqual([
          'Fit to my roster',
          'Include games a drop would open',
        ]);
        expect(dropsBox(container).checked).toBe(true);
        expect(freeAgentsTable().dropsCounted).toBe(true);
      });

      it('shows in yellow, in lineup order, the positions a drop would open, one rule a run', async () => {
        // The tip is opened below, and its bubble is drawn by the tooltips' own code.
        await loadTooltips();
        const { container } = await render();

        // Three Cs and two LWs fill both C seats, both LW seats and the Util. Dropping a C empties
        // a seat a C or a LW can take (the Util, or the C seat once the Util's C slides over);
        // dropping a LW empties a LW seat only, so C and LW are yellow runs of their own, each
        // with one rule in its tip. RW, D and G were open already.
        expect(dayRuns(container)).toEqual([
          [['C'], ['LW'], ['RW', 'D', 'G']],
          [['C'], ['LW'], ['RW', 'D', 'G']],
        ]);
        expect(
          all(container, '.day-room--drop').map((run) =>
            all(run, '.room-chip').map((chip) => words(chip)),
          ),
        ).toEqual([['C'], ['LW'], ['C'], ['LW']]);
        expect(all(nightOn(container, 'Oct 13'), '.day-room').map(describedText)).toEqual([
          'Drop a C to free up this spot.',
          'Drop any forward to free up this spot.',
          null,
        ]);
        // The tip leaves the spot to the pill, so a screen reader hears both.
        expect(
          all(container, '.day-room--drop').map((cell) => cell.getAttribute('aria-label')),
        ).toEqual([
          'C: Drop a C to free up this spot.',
          'LW: Drop any forward to free up this spot.',
          'C: Drop a C to free up this spot.',
          'LW: Drop any forward to free up this spot.',
        ]);
        // The phone has no hover: a tap on a yellow pill is what opens its tip, and it leaves the
        // night counted, though the cell around it would have unticked it. A tap is a plain click,
        // no hover before it; the tip that shows after it is the tip toggled open, and not
        // dismissed by the click that opened it.
        const drop = one(container, '.day-room--drop');
        expect(describedText(drop)).toBe('Drop a C to free up this spot.');
        const tick = tickOf(drop.closest('.day')!);
        expect(tick.checked).toBe(true);
        act(() => drop.click());
        expect((await screen.findByRole('tooltip')).textContent).toBe(
          'Drop a C to free up this spot.',
        );
        expect(tick.checked).toBe(true);
        expect(all(container, '.range-legend').map((key) => words(key))).toEqual([
          'Available in your roster',
          'Open if you drop a player',
        ]);
        // The legend does not say to hover: each yellow run carries the info glyph that does, and a
        // green run, which has no tip, carries none.
        expect(all(container, '.day-room--drop .room-hint')).toHaveLength(4);
        expect(all(container, '.day-room--open .room-hint')).toHaveLength(0);
        // Nothing asks who the user would drop, and the list has no swap to show.
        expect(words(container)).not.toContain('Droppable players');
        expect(all(container, '.swap-col')).toHaveLength(0);
      });

      describe('the roster, lowest first', () => {
        /** A line over the stretch's two games: so many goals, dressed for both. */
        const line = (playerId: string, goals: number) => ({
          playerId,
          clubGames: 2,
          expectedGames: 2,
          stats: { goals, assists: 0, toiPerGame: 1000 },
          nights: [],
        });

        beforeEach(() => {
          // Four Cs for two C spots and the Util: the least valuable C sits both nights,
          // however good his week looks on the schedule. The D is out.
          myTeam = {
            found: true,
            teamName: 'Howe Hard',
            players: [...myTeam.players, mine('16', ['C'])],
            lines: [
              line('10', 3),
              line('11', 2),
              line('12', 1),
              line('13', 1),
              line('14', 1.5),
              line('15', 2),
              line('16', 0.5),
            ],
          };
        });

        it('lists the player benched every night first, with his games and no start', async () => {
          const user = userEvent.setup();
          const { container } = await render();
          const roster = rosterRows(container);

          expect(roster.map((row) => row.name)).toEqual([
            'Mine 16',
            'Mine 15',
            'Mine 12',
            'Mine 13',
            'Mine 14',
            'Mine 11',
            'Mine 10',
          ]);
          const [benched, out, lowestStarter] = roster;
          expect(benched).toMatchObject({ score: '0.0', starts: '0', clubGames: '2' });
          expect(rosterTable().rows[0]).toMatchObject({
            rank: 1,
            score: 0,
            games: 0,
            clubGames: 2,
          });
          // The whole week is drawn, the nights without a game too: a dot, not a gap.
          expect(benched.nights).toEqual([
            'none',
            'bench',
            'none',
            'bench',
            'none',
            'none',
            'none',
          ]);
          // Out: no night to sit, and no start, but his games are still on the schedule. The
          // table dashes all three; the row it is handed still has them.
          expect(out).toMatchObject({ score: '—', starts: '—', clubGames: '—' });
          expect(rosterTable().rows[1]).toMatchObject({ score: 0, games: 0, clubGames: 2 });
          expect(out.nights.every((status) => status === 'none')).toBe(true);
          // The third C starts both nights, in the Util spot: a goal at 3 apiece.
          expect(lowestStarter).toMatchObject({ score: '3.0', starts: '2', clubGames: '2' });
          expect(lowestStarter.nights.filter((status) => status !== 'none')).toEqual([
            'start',
            'start',
          ]);
          expect(all(container, '.roster-note')).toHaveLength(0);

          await user.click(viewButton(container, 'My Roster'));
          expect(all(container, '.roster-note')).toHaveLength(0);
          expect(rosterRows(container).map((row) => row.name)[0]).toBe('Mine 16');
          expect(
            all(container, 'section.roster thead th.night-col .night-head').map(describedText),
          ).toEqual([
            'Mon Oct 12',
            'Tue Oct 13',
            'Wed Oct 14',
            'Thu Oct 15',
            'Fri Oct 16',
            'Sat Oct 17',
            'Sun Oct 18',
          ]);
        });

        // Measured from the pool's average week, a player benched both nights scored below a
        // starter with one goal, and a starter with a thin week read as hurting the team.
        it('scores a category league from an empty week: nought on the bench, every start adding', async () => {
          settings = GOALS_AND_ASSISTS;
          await render();
          // Z-scores to ten places: the rows the table is handed, as it rounds them to two.
          const byName = new Map(rosterTable().rows.map((row) => [row.player.name, row]));

          expect(byName.get('Mine 16')).toMatchObject({ score: 0, games: 0 });
          // The third C starts both nights with a goal over them, the first with three.
          const thin = byName.get('Mine 12')!;
          expect(thin.games).toBe(2);
          expect(thin.score).toBeGreaterThan(0);
          expect(byName.get('Mine 10')!.score).toBeCloseTo(3 * thin.score, 10);
        });

        it('follows the nights counted: a game night unticked leaves the table, the dark ones stay', async () => {
          const user = userEvent.setup();
          const { container } = await render();
          await user.click(tickOf(nightOn(container, 'Oct 13')));

          const benched = rosterRows(container)[0];
          expect(benched.name).toBe('Mine 16');
          expect(benched.dates).toEqual([
            'Mon Oct 12',
            'Wed Oct 14',
            'Thu Oct 15',
            'Fri Oct 16',
            'Sat Oct 17',
            'Sun Oct 18',
          ]);
          expect(benched.nights.filter((status) => status === 'bench')).toHaveLength(1);
          expect(benched.clubGames).toBe('1');
        });

        it('sorts the roster by a column, and turns it round', async () => {
          const user = userEvent.setup();
          const { container } = await render();
          const rosterHeading = (label: string) =>
            button(container, 'section.roster app-roster-table thead th', label);

          await user.click(rosterHeading('Points').querySelector('button')!);
          expect(rosterHeading('Points').getAttribute('aria-sort')).toBe('descending');
          expect(rosterRows(container)[0].name).toBe('Mine 10');
          await user.click(rosterHeading('GP').querySelector('button')!);
          expect(rosterRows(container).map((row) => row.name)[0]).toBe('Mine 16');
        });

        it("says how many of the user's players the model has no line for", async () => {
          myTeam = { ...myTeam, lines: myTeam.lines.slice(1) };
          const user = userEvent.setup();
          const { container } = await render();

          expect(rosterRows(container).map((row) => row.name)).not.toContain('Mine 10');
          await user.click(viewButton(container, 'My Roster'));
          expect(words(container)).toContain('1 of your players without a projection left out.');
        });
      });

      describe('on a night with every seat taken', () => {
        const roster = (counts: Record<string, number>) =>
          Object.entries(counts).flatMap(([position, count]) =>
            Array.from({ length: count }, (_, index) => mine(`${position}${index}`, [position])),
          );
        /** Each game night's runs: "Full" as it reads, else whether the run is green or yellow. */
        const runsByNight = async () => {
          const { container } = await render();
          return all(container, '.day .day-rooms').map((line) =>
            all(line, '.day-room').map((run) => {
              if (run.classList.contains('day-room--full')) {
                return words(run);
              }
              return run.classList.contains('day-room--drop') ? 'drop' : 'open';
            }),
          );
        };

        // "Full" beside a yellow chip only confused: the chip already says there is no seat as
        // the lineup stands. The word is left for a night nothing opens.
        it('shows only the yellow positions when a drop opens one', async () => {
          // Each seat held by the only player who could take it: any drop opens his seat.
          myTeam = { found: true, players: roster({ C: 3, LW: 2, RW: 2, D: 4, G: 2 }), lines: [] };
          const runs = await runsByNight();
          expect(runs).toHaveLength(2);
          for (const night of runs) {
            expect(night.length).toBeGreaterThan(0);
            expect(night.every((run) => run === 'drop')).toBe(true);
          }
        });

        it('says "Full" when no drop opens anything', async () => {
          // One more at every position: whoever goes, the bench fills his seat.
          myTeam = { found: true, players: roster({ C: 4, LW: 3, RW: 3, D: 5, G: 3 }), lines: [] };
          expect(await runsByNight()).toEqual([['Full'], ['Full']]);
        });
      });

      it('says so when the league has no team of the user', async () => {
        myTeam = { found: false, players: [], lines: [] };
        const { container } = await render();

        expect(words(one(container, '.my-team--note'))).toBe("Your team isn't in this league.");
        expect(all(container, '.day-rooms')).toHaveLength(0);
        expect(words(container)).toContain("Your team isn't in this league");
        expect(agents(container)[0].name).toBe('Top Scorer');
      });
    });

    it('surfaces a failed read instead of an empty table', async () => {
      mocks.freeAgents.mockRejectedValue(new Error('offline'));
      const { container } = await render();

      const errorState = all(container, 'app-error-state').find(
        (element) => words(element.querySelector('.state-title')) === "Couldn't load free agents",
      );
      expect(errorState).toBeDefined();
      expect(agents(container)).toHaveLength(0);
    });

    // React's own: Angular's resource has no error once its params change, so going back to a
    // league whose read failed reads it again. TanStack's error is held through a retry
    // (`useHeldError`), and let go once another league is asked for, not only once it answered.
    it('reads a failed league again, rather than show its old failure, on a return while another league is out', async () => {
      const user = userEvent.setup();
      mocks.freeAgents.mockRejectedValue(new Error('offline'));
      const { container } = await render();
      const failed = () =>
        all(container, 'app-error-state').some(
          (element) => words(element.querySelector('.state-title')) === "Couldn't load free agents",
        );
      expect(failed()).toBe(true);

      // Another league: a read that has not answered yet.
      mocks.freeAgents.mockReset().mockReturnValue(new Promise(() => undefined));
      const leagueSelect = one(container, 'select[aria-labelledby="planner-league-label"]');
      await user.selectOptions(leagueSelect, '465.l.2');
      await flush();
      expect(failed()).toBe(false);

      // Back while it is still out: the first league is read again, and nothing has failed yet.
      mocks.freeAgents.mockClear();
      await user.selectOptions(leagueSelect, LEAGUE.leagueId);
      await flush();

      expect(mocks.freeAgents).toHaveBeenCalledWith(
        expect.objectContaining({ leagueId: LEAGUE.leagueId }),
        expect.anything(),
      );
      expect(failed()).toBe(false);
    });
  });

  /**
   * A league remembered on this device is not this account's until the account is connected:
   * reading it would only have Yahoo refuse, and the refusal would read as a failure where
   * nothing has gone wrong. The card says what to do instead.
   */
  describe('with an account not connected to Yahoo', () => {
    beforeEach(() => {
      chosen = LEAGUE;
      connected = false;
    });

    it('reads no league and asks the reader to connect, from the card itself', async () => {
      const user = userEvent.setup();
      const { container } = await render();
      const card = one(container, 'section.free-agents');

      // No league: nothing of one is read, and the card asks to connect.
      expect(mocks.settings).not.toHaveBeenCalled();
      expect(one(card, '.league-prompt')).toBeDefined();
      expect(mocks.freeAgents).not.toHaveBeenCalled();
      expect(mocks.myTeam).not.toHaveBeenCalled();
      expect(all(container, 'app-error-state')).toHaveLength(0);
      expect(words(container)).not.toContain("Couldn't load");
      expect(words(card)).toContain('Connect your Yahoo account');

      await user.click(one(card, '.league-prompt .btn'));
      expect(mocks.startYahooConnect).toHaveBeenCalled();
    });

    it('says when a connected account lists no league at all', async () => {
      connected = true;
      leagues = [];
      const { container } = await render();

      expect(words(one(container, 'section.free-agents'))).toContain('no NHL league this season');
      expect(mocks.freeAgents).not.toHaveBeenCalled();
    });
  });

  describe('in a category league', () => {
    /** Goals, assists, power-play points and shots, with goalie wins. */
    const CATEGORY_SETTINGS: LeagueProjectionSettingsResponse = {
      ...SETTINGS,
      scoringType: 'category',
      statWeights: {},
      activeScoringColumns: ['goals', 'assists', 'ppp', 'sog', 'w'],
    };

    beforeEach(() => {
      chosen = LEAGUE;
      settings = CATEGORY_SETTINGS;
      mocks.freeAgents.mockResolvedValue({
        creases: [],
        players: [
          lineSkater('1', 'Sniper', { goals: 3, assists: 1, ppp: 0, sog: 12 }),
          lineSkater('2', 'Power Play', { goals: 0, assists: 1, ppp: 2, sog: 3 }),
          lineSkater('3', 'Middle', { goals: 1, assists: 1, ppp: 1, sog: 5 }),
          goalie('4', 'Waiver Goalie', 1),
        ],
      });
    });

    /** The categories offered to rank by, as their pills read: Angular's `focusOptions()`. */
    const offered = (root: ParentNode) =>
      all(root, '.focus .pill')
        .slice(1)
        .map((pill) => words(pill));
    /** The categories picked: Angular's `focus()`. */
    const picked = (root: ParentNode) =>
      all(root, '.focus .pill')
        .slice(1)
        .filter(pressed)
        .map((pill) => words(pill));

    it("offers the league's every category to rank by, and ranks by all until one is picked", async () => {
      const { container } = await render();

      expect(offered(container)).toEqual(['G', 'A', 'PPP', 'SOG', 'W']);
      expect(picked(container)).toEqual([]);
      expect(pressed(focusPill(container, 'All categories'))).toBe(true);
      expect(names(container)[0]).toBe('Sniper');
      expect(names(container)).toContain('Waiver Goalie');
      expect(words(container)).toContain('All categories');
    });

    it('ranks skaters alone by the categories picked, and goes back to all of them', async () => {
      const user = userEvent.setup();
      const { container } = await render();

      await user.click(focusPill(container, 'PPP'));
      expect(names(container)).toEqual(['Power Play', 'Middle', 'Sniper']);
      expect(picked(container)).toEqual(['PPP']);

      await user.click(focusPill(container, 'SOG'));
      expect(names(container)[0]).not.toBe('Waiver Goalie');
      expect(names(container)).not.toContain('Waiver Goalie');

      await user.click(focusPill(container, 'All categories'));
      expect(names(container)).toContain('Waiver Goalie');
      expect(names(container)[0]).toBe('Sniper');
    });

    it('draws the columns for the whole list, not the page: sorted by assists, the goalie stays', async () => {
      mocks.freeAgents.mockResolvedValue({
        creases: [],
        players: [
          ...Array.from({ length: 30 }, (_, index) =>
            lineSkater(`${index + 1}`, `Skater ${index + 1}`, { goals: 1, assists: 1, sog: 3 }),
          ),
          goalie('99', 'Waiver Goalie', 1),
        ],
      });
      const user = userEvent.setup();
      const { container } = await render();

      await user.click(heading(container, 'A').querySelector('button')!);
      // The goalie, with no assists, is on no page but the last; the columns are drawn for him all
      // the same, so the table does not change shape as it is sorted or paged.
      expect(names(container)).not.toContain('Waiver Goalie');
      expect(
        freeAgentsTable()
          .listed!.map((row) => row.player.name)
          .includes('Waiver Goalie'),
      ).toBe(true);
      expect(headings(container)).toContain('W');

      // Narrowed to the skaters' positions, the list has no goalie, and so neither do the columns.
      await user.click(positionButton(container, 'C'));
      expect(freeAgentsTable().listed!.map((row) => row.player.name)).not.toContain(
        'Waiver Goalie',
      );
      expect(headings(container)).not.toContain('W');
    });

    it('ranks the goalies alone by a goalie category, and both kinds by one of each', async () => {
      mocks.freeAgents.mockResolvedValue({
        creases: [],
        players: [
          lineSkater('1', 'Sniper', { goals: 3, assists: 1, ppp: 0, sog: 12 }),
          goalie('4', 'Waiver Goalie', 1),
          goalie('5', 'Winning Goalie', 3),
        ],
      });
      const user = userEvent.setup();
      const { container } = await render();

      await user.click(focusPill(container, 'W'));
      expect(names(container)).toEqual(['Winning Goalie', 'Waiver Goalie']);
      expect(picked(container)).toEqual(['W']);

      await user.click(focusPill(container, 'G'));
      expect(names(container)).toHaveLength(3);
      expect(picked(container)).toEqual(['G', 'W']);

      await user.click(focusPill(container, 'All categories'));
      expect(picked(container)).toEqual([]);
      expect(names(container)).toHaveLength(3);
    });

    it("offers only the categories the positions shown score in, and keeps a hidden pick for when they're back", async () => {
      const user = userEvent.setup();
      const { container } = await render();

      await user.click(focusPill(container, 'SOG'));
      await user.click(focusPill(container, 'W'));

      // Wingers alone: no goalie on the list, so no goalie category to rank it by.
      await user.click(positionButton(container, 'LW'));
      await user.click(positionButton(container, 'RW'));
      expect(offered(container)).toEqual(['G', 'A', 'PPP', 'SOG']);
      expect(picked(container)).toEqual(['SOG']);
      expect(all(container, '.focus .pill').map((pill) => words(pill))).toEqual([
        'All categories',
        'G',
        'A',
        'PPP',
        'SOG',
      ]);

      // Goalies alone: their categories only.
      await user.click(positionButton(container, 'All'));
      await user.click(positionButton(container, 'G'));
      expect(offered(container)).toEqual(['W']);
      expect(picked(container)).toEqual(['W']);

      // A skater beside the goalies, or every position again: both kinds, and both picks.
      await user.click(positionButton(container, 'C'));
      expect(offered(container)).toEqual(['G', 'A', 'PPP', 'SOG', 'W']);
      await user.click(positionButton(container, 'All'));
      expect(picked(container)).toEqual(['SOG', 'W']);
    });

    it('says so when nobody scores in the categories picked', async () => {
      mocks.freeAgents.mockResolvedValue({
        creases: [],
        players: [lineSkater('1', 'Sniper', { goals: 3, assists: 1, ppp: 0, sog: 12 })],
      });
      const user = userEvent.setup();
      const { container } = await render();

      await user.click(focusPill(container, 'W'));

      expect(words(container)).not.toContain(
        'No available player has a projection for these nights.',
      );
      expect(words(container)).toContain(
        'No available player has a projection in these categories.',
      );
    });

    it('remembers the categories for the league until the week is over', async () => {
      const user = userEvent.setup();
      const first = await render();
      await user.click(focusPill(first.container, 'PPP'));
      first.unmount();

      // Later the same week: still chasing power-play points.
      mocks.today = '2026-10-17';
      const later = await render();
      expect(picked(later.container)).toEqual(['PPP']);
      expect(names(later.container)[0]).toBe('Power Play');
      later.unmount();

      // The Monday after: a new matchup, so every category again.
      mocks.today = '2026-10-19';
      const nextWeek = await render();
      expect(picked(nextWeek.container)).toEqual([]);
    });

    it('offers nothing to pick in a points league', async () => {
      settings = SETTINGS;
      const { container } = await render();

      expect(all(container, '.focus')).toHaveLength(0);
      expect(words(container)).not.toContain('All categories');
    });
  });

  describe('with an ESPN league last chosen', () => {
    const OFFICE: ChosenLeague = { platform: 'ESPN', leagueId: '12345', name: 'Office League' };
    const tab = (root: ParentNode, name: string) =>
      button(root, 'app-league-field [role="tab"]', name);

    beforeEach(() => {
      chosen = OFFICE;
      mocks.espnLeaguesEnabled = true;
    });

    it('opens on the ESPN tab and reads its free agents', async () => {
      const { container } = await render();

      expect(tab(container, 'ESPN').getAttribute('aria-selected')).toBe('true');
      expect(mocks.freeAgents).toHaveBeenCalledWith(
        { platform: 'ESPN', leagueId: '12345' },
        THIS_WEEK,
      );
      expect(agents(container)).toHaveLength(3);
    });

    /** Each tab is its own league, as on Team Power Rankings: Yahoo's is picked on Yahoo's. */
    it("reads nothing on the Yahoo tab until a Yahoo league is picked, and keeps ESPN's", async () => {
      const user = userEvent.setup();
      const { container } = await render();

      await user.click(tab(container, 'Yahoo'));
      await flush();
      expect(agents(container)).toHaveLength(0);
      expect(words(one(container, 'section.free-agents'))).toContain('Select a league above');
      expect(mocks.freeAgents).not.toHaveBeenCalledWith(
        expect.objectContaining({ platform: 'YAHOO' }),
        expect.anything(),
      );

      await user.click(tab(container, 'ESPN'));
      await flush();
      expect(mocks.freeAgents).toHaveBeenLastCalledWith(
        { platform: 'ESPN', leagueId: '12345' },
        THIS_WEEK,
      );
      expect(agents(container)).toHaveLength(3);
    });

    /** ESPN's league is a tall form: the nights sit beside it, not under its whole height. */
    it("sets the nights beside ESPN's form, and under Yahoo's one-line picker", async () => {
      const user = userEvent.setup();
      const { container } = await render();
      const card = one(container, '.nights');

      expect(card.classList).toContain('nights--beside');

      await user.click(tab(container, 'Yahoo'));
      expect(card.classList).not.toContain('nights--beside');
    });

    it('stays on Yahoo where ESPN leagues are not offered', async () => {
      mocks.espnLeaguesEnabled = false;
      const { container } = await render();

      expect(all(container, '[role="tab"]')).toHaveLength(0);
      expect(one(container, '.nights').classList).not.toContain('nights--beside');
      expect(words(one(container, 'section.free-agents'))).toContain('Select a league above');
      expect(mocks.freeAgents).not.toHaveBeenCalled();
    });
  });

  describe('demo mode', () => {
    beforeEach(() => {
      mocks.poolFreeAgents.mockResolvedValue({
        creases: [],
        players: [
          { ...skater('7', 'Deep Sleeper', 2, 2), availability: 'UNKNOWN', percentRostered: 12 },
          { ...skater('8', 'Bench Body', 0, 1), availability: 'UNKNOWN', percentRostered: 3 },
        ],
      });
    });

    it('is not offered to someone who is not an admin, Premium or not', async () => {
      const { container } = await render();

      expect(all(container, '.demo-toggle')).toHaveLength(0);
      expect(all(container, '.demo-controls')).toHaveLength(0);
    });

    it('reads no league and lists the Yahoo pool under 50% rostered', async () => {
      signIn({ admin: true });
      chosen = LEAGUE;
      const user = userEvent.setup();
      const { container } = await render();
      mocks.freeAgents.mockClear();
      mocks.myTeam.mockClear();

      await user.click(demoToggle(container));
      await flush();

      expect(words(one(container, 'section.roster'))).toContain('Demo mode reads no league');
      expect(mocks.poolFreeAgents).toHaveBeenCalledWith(THIS_WEEK, 50);
      expect(mocks.freeAgents).not.toHaveBeenCalled();
      expect(mocks.myTeam).not.toHaveBeenCalled();
      expect(names(container)).toEqual(['Deep Sleeper', 'Bench Body']);
      expect(all(container, 'app-league-field')).toHaveLength(0);
      expect((one(container, '.demo-slider') as HTMLInputElement).value).toBe('50');
      expect(words(one(container, '.demo-threshold-value'))).toBe('50%');
      expect(all(container, 'app-league-settings-controls')).toHaveLength(1);
      expect(all(container, 'app-stat-weights-editor')).toHaveLength(1);
    });

    it('follows the thumb in the label and asks again only once the slider is let go', async () => {
      signIn({ admin: true });
      const user = userEvent.setup();
      const { container } = await render();
      await user.click(demoToggle(container));
      await flush();
      mocks.poolFreeAgents.mockClear();
      const slider = one(container, '.demo-slider') as HTMLInputElement;
      const label = () => words(one(container, '.demo-threshold-value'));

      // Dragged: the browser's `input`, which the label follows.
      fireEvent.input(slider, { target: { value: '30' } });
      await flush();
      expect(label()).toBe('30%');
      expect(mocks.poolFreeAgents).not.toHaveBeenCalled();

      // Let go: the browser's `change`, which asks again.
      fireEvent.change(slider, { target: { value: '30' } });
      await flush();
      expect(label()).toBe('30%');
      expect(mocks.poolFreeAgents).toHaveBeenLastCalledWith(THIS_WEEK, 30);

      // A value that is no percent changes nothing. A range field always holds a number, so it is
      // made to read empty for the one change it sends.
      mocks.poolFreeAgents.mockClear();
      const own = Object.getOwnPropertyDescriptor(slider, 'value');
      Object.defineProperty(slider, 'value', { configurable: true, get: () => '' });
      fireEvent.change(slider);
      if (own) {
        Object.defineProperty(slider, 'value', own);
      } else {
        Reflect.deleteProperty(slider, 'value');
      }
      await flush();
      expect(label()).toBe('30%');
      expect(mocks.poolFreeAgents).not.toHaveBeenCalled();
    });

    it('ranks by the league an admin sets, categories included', async () => {
      signIn({ admin: true });
      await loadPopovers();
      const user = userEvent.setup();
      const { container } = await render();
      await user.click(demoToggle(container));
      await flush();

      expect(headings(container)).toContain('Points');
      expect(all(container, '.focus')).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Category' }));
      await scoreOnly(user, ['Goals', 'Assists']);

      expect(headings(container)).toContain('Z-Score');
      expect(all(container, 'section.free-agents thead th.stat-col').map(words)).toEqual([
        'G',
        'A',
      ]);
      expect(
        all(container, '.focus .pill')
          .slice(1)
          .map((pill) => pill.getAttribute('aria-label')),
      ).toEqual(['Goals', 'Assists']);
      expect(all(container, 'app-stat-weights-editor')).toHaveLength(0);
      // Bench Body has the one assist and no goal: last on goals, level on nothing.
      expect(names(container)).toEqual(['Deep Sleeper', 'Bench Body']);
    });

    it('weighs the points as the admin sets them', async () => {
      signIn({ admin: true });
      await loadPopovers();
      const user = userEvent.setup();
      const { container } = await render();
      await user.click(demoToggle(container));
      await flush();

      // Only assists count: Bench Body's one assist against Deep Sleeper's two is not enough.
      await scoreOnly(user, ['Assists']);
      fireEvent.input(one(container, '#weight-assists'), { target: { value: '10' } });

      expect(agents(container).map((row) => [row.name, row.score])).toEqual([
        ['Deep Sleeper', '20.0'],
        ['Bench Body', '10.0'],
      ]);
    });

    // Not in Angular's spec: a points league's categories to rank by are none, the same none
    // whatever the points are worth, so the list stays on the page the admin turned to.
    it('keeps its page while the points per stat change', async () => {
      mocks.poolFreeAgents.mockResolvedValue({
        creases: [],
        players: Array.from({ length: 30 }, (_, index) => ({
          ...skater(`${index + 1}`, `Skater ${index + 1}`, 30 - index, index),
          availability: 'UNKNOWN',
          percentRostered: 5,
        })),
      });
      signIn({ admin: true });
      const user = userEvent.setup();
      const { container } = await render();
      await user.click(demoToggle(container));
      await flush();
      await user.click(pagerButton(container, 'Next page'));
      expect(pageLabel(container)).toBe('Page 2 of 2');

      fireEvent.input(one(container, '#weight-assists'), { target: { value: '10' } });
      await flush();

      expect(pageLabel(container)).toBe('Page 2 of 2');
    });

    it('goes back to the league when switched off', async () => {
      signIn({ admin: true });
      chosen = LEAGUE;
      const user = userEvent.setup();
      const { container } = await render();
      await user.click(demoToggle(container));
      await flush();
      await user.click(demoToggle(container));
      await flush();

      expect(all(container, 'app-league-field')).toHaveLength(1);
      expect(mocks.freeAgents).toHaveBeenLastCalledWith(LEAGUE_READ, THIS_WEEK);
    });
  });
});
