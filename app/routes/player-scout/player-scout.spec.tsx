import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, type RenderResult } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { Projection } from '../../../src/app/models/projection.model';
import { GOALIE_SCORING_STAT_KEYS } from '../../../src/app/models/stat-key.model';
import { SCOUT_PAGE_SIZE, surname } from '../../../src/app/player-scout/scout-page';
import type { ChosenLeague } from '../../../src/app/services/league-choice';
import type {
  ScoutList,
  ScoutOwner,
  ScoutPlayer,
  ScoutQuery,
  ScoutTeamAnswer,
  TeamPlayer,
} from '../../../src/app/services/player-scout';
import { features } from '../../app-services';
import { NO_FEATURES } from '../../features/features';
import { createQueryClient } from '../../http/query-client';
import { leagueChoice } from '../../leagues/league-choice';
import type { LeagueFieldProps } from '../../shared/league-field/league-field';
import { YahooLeaguePickerProvider } from '../../shared/yahoo-league-picker';
import { renderAt } from '../../testing/render-at';
import type { CompareMenuProps } from './compare-menu/compare-menu';
import type { DropChipProps } from './drop-chip/drop-chip';
import type { LensSwitchProps } from './lens-switch/lens-switch';
import type { RankFloorProps } from './rank-floor/rank-floor';
import type { ScoutTableProps } from './scout-table/scout-table';
import type { PlayerScoutModel } from './use-player-scout';

// Angular's player-scout.spec.ts, case for case. Its `fixture.point.componentInstance` is the
// state `usePlayerScout` returns, read after each step as `page()`; its stubbed children are
// stand-ins that keep the props the page last handed them; its stubbed services are the page's
// API calls, stubbed by what each is asked.

const mocks = vi.hoisted(() => ({
  players: vi.fn<(platform: string, leagueId: string, query: unknown) => Promise<unknown>>(),
  myTeam: vi.fn<(platform: string, leagueId: string) => Promise<unknown>>(),
  settings: vi.fn<(platform: string, leagueId: string) => Promise<unknown>>(),
  table: { current: undefined as ScoutTableProps | undefined },
  compareMenu: { current: undefined as CompareMenuProps | undefined },
  lensSwitch: { current: undefined as LensSwitchProps | undefined },
  rankFloor: { current: undefined as RankFloorProps | undefined },
  dropChip: { current: undefined as DropChipProps | undefined },
  leagueField: { current: undefined as LeagueFieldProps | undefined },
}));

vi.mock('./player-scout-api', async (original) => ({
  ...(await original<typeof import('./player-scout-api')>()),
  scoutPlayers: (platform: string, leagueId: string, query: unknown) =>
    mocks.players(platform, leagueId, query),
  scoutMyTeam: (platform: string, leagueId: string) => mocks.myTeam(platform, leagueId),
  leagueSettings: (platform: string, leagueId: string) => mocks.settings(platform, leagueId),
}));
vi.mock('../../leagues/league-api', () => ({
  yahooConnection: () => Promise.resolve({ connected: true }),
  // Two, so that neither is picked for the reader: only a remembered league is read.
  yahooLeagues: () =>
    Promise.resolve({
      leagues: [
        { leagueKey: '465.l.9', name: 'The Gordie Howes' },
        { leagueKey: '465.l.2', name: 'Work League' },
      ],
    }),
  startYahooConnect: () => new Promise(() => undefined),
}));
vi.mock('./scout-table/scout-table', () => ({
  ScoutTable: (props: ScoutTableProps) => {
    mocks.table.current = props;
    return <app-scout-table />;
  },
}));
vi.mock('./compare-menu/compare-menu', () => ({
  CompareMenu: (props: CompareMenuProps) => {
    mocks.compareMenu.current = props;
    return <app-compare-menu />;
  },
}));
vi.mock('./lens-switch/lens-switch', () => ({
  LensSwitch: (props: LensSwitchProps) => {
    mocks.lensSwitch.current = props;
    return <app-lens-switch />;
  },
}));
vi.mock('./rank-floor/rank-floor', () => ({
  RankFloor: (props: RankFloorProps) => {
    mocks.rankFloor.current = props;
    return <app-rank-floor />;
  },
}));
vi.mock('./drop-chip/drop-chip', () => ({
  DropChip: (props: DropChipProps) => {
    mocks.dropChip.current = props;
    return <app-drop-chip />;
  },
}));
vi.mock('../../shared/league-field/league-field', () => ({
  LeagueField: (props: LeagueFieldProps) => {
    mocks.leagueField.current = props;
    return <app-league-field />;
  },
}));

const { PlayerScoutView } = await import('./player-scout');
const { usePlayerScout } = await import('./use-player-scout');

const LEAGUE: ChosenLeague = { platform: 'YAHOO', leagueId: '465.l.9', name: 'The Gordie Howes' };

const SETTINGS: LeagueProjectionSettingsResponse = {
  leagueName: 'The Gordie Howes',
  scoringType: 'points',
  statWeights: { goals: 3, assists: 2 },
  activeScoringColumns: ['goals', 'assists'],
  activeUtilityColumns: ['gp'],
  // No goalie seats and no bench, so the team below fills the roster to the last spot.
  rosterSlots: { c: 2, lw: 2, rw: 2, w: 0, f: 0, d: 4, g: 0, util: 1, bn: 0 },
  leagueSize: 12,
  unsupportedRosterCodes: [],
  unsupportedStats: [],
};

/** Ten nights every club plays: the lineup is the whole question. */
const NIGHTS = Array.from(
  { length: 10 },
  (_, index) => `2026-11-${String(index + 1).padStart(2, '0')}`,
);

function skater(playerId: number, goals: number, assists: number, games = 70): Projection {
  return {
    type: 'skater',
    playerId,
    stats: {
      scoring: { goals, assists } as never,
      utility: { gp: games, toiPerGame: 1100 },
    },
  };
}

function goalie(playerId: number): Projection {
  return {
    type: 'goalie',
    playerId,
    // A whole line, as the service hands the ranking engine one: every goalie stat, zero or not.
    stats: {
      scoring: { ...Object.fromEntries(GOALIE_SCORING_STAT_KEYS.map((key) => [key, 0])), w: 20 },
      utility: { gp: 40 },
    },
  } as Projection;
}

function scoutPlayer(
  now: Projection,
  then: Projection | null,
  positions: string[] = ['C'],
  owner: ScoutOwner | null = null,
  extra: Partial<ScoutPlayer> = {},
): ScoutPlayer {
  return {
    freeAgent: {
      projection: now,
      playerId: String(now.playerId),
      name: `Player ${now.playerId}`,
      teamAbbrev: owner ? 'EDM' : 'SEA',
      positions,
      availability: owner ? 'UNKNOWN' : 'FREE_AGENT',
      clubGames: now.stats.utility.gp,
      expectedGames: now.stats.utility.gp,
      projected: new Set(['goals', 'assists']),
    },
    nhlId: 8400000 + now.playerId,
    type: now.type,
    owner,
    then,
    thenProjected: new Set(then ? ['goals', 'assists'] : []),
    lineup: null,
    ...extra,
  };
}

function teamPlayer(now: Projection, positions: string[], reserve = false): TeamPlayer {
  return {
    playerId: String(now.playerId),
    name: `Mine ${now.playerId}`,
    teamAbbrev: 'EDM',
    type: now.type,
    positions,
    reserve,
    out: reserve,
    reserveEligible: [],
    projection: now,
  };
}

/** Where the page keeps the players marked as streamers, per league. */
const STREAMERS_KEY = 'slapstat.playerScout.streamers';

const MINE: ScoutOwner = { teamName: 'Slapshots', mine: true };
const THEIRS: ScoutOwner = { teamName: 'Someone Else', mine: false };

/**
 * The user's team against the league's 2 C / 2 LW / 2 RW / 4 D / 1 Util lineup, a full roster:
 * seven forwards for the seven forward and Util seats, exactly four D, and a player on injured
 * reserve who holds no roster spot. Everyone with a seat starts every night.
 */
const TEAM_LINES: readonly [Projection, string[], boolean?][] = [
  [skater(201, 40, 50), ['C']],
  [skater(202, 1, 2), ['C']],
  [skater(203, 1, 1), ['C']],
  ...([204, 205, 206, 212] as const).map(
    (id) => [skater(id, 20, 20), ['LW', 'RW']] as [Projection, string[]],
  ),
  [skater(207, 10, 20), ['D']],
  [skater(208, 10, 20), ['D']],
  [skater(209, 10, 20), ['D']],
  [skater(210, 1, 4), ['D']],
  [skater(211, 0, 0), ['C'], true],
];

function team(): ScoutTeamAnswer {
  return {
    team: {
      found: true,
      teamName: 'Slapshots',
      players: TEAM_LINES.map(([line, positions, reserve]) => teamPlayer(line, positions, reserve)),
    },
    schedule: new Map([
      ['EDM', NIGHTS],
      ['SEA', NIGHTS],
    ]),
    worth: new Map(),
  };
}

/**
 * Twenty depth forwards the model rated the same on the day and now, one defenceman who has since
 * taken a top role, a goalie, a player on waivers, the user's own players, and one of another
 * team's.
 */
function league(): ScoutList {
  const depth = Array.from({ length: 20 }, (_, index) =>
    scoutPlayer(skater(index + 1, 10, 20 - index * 0.5), skater(index + 1, 10, 20 - index * 0.5)),
  );
  const waived = scoutPlayer(skater(98, 8, 8), skater(98, 8, 8), ['LW']);
  return {
    inSeason: true,
    since: {
      requested: '2026-10-07',
      kind: 'SNAPSHOT',
      resolved: '2026-10-07',
      earliestSnapshot: '2026-10-08',
    },
    lineupSeenOn: '2026-11-06',
    players: [
      ...depth,
      scoutPlayer(skater(99, 12, 40), skater(99, 4, 10), ['D']),
      scoutPlayer(goalie(50), goalie(50), ['G']),
      {
        ...waived,
        freeAgent: { ...waived.freeAgent, availability: 'WAIVERS', teamAbbrev: 'TB' },
      },
      ...TEAM_LINES.map(([line, positions]) => scoutPlayer(line, line, positions, MINE)),
      scoutPlayer(skater(301, 30, 30), skater(301, 35, 35), ['C'], THEIRS),
    ],
  };
}

/** The league's answer around a cast of one test's own. */
function listOf(players: readonly ScoutPlayer[]): ScoutList {
  return { ...league(), players: [...players] };
}

/** Every pending answer and the renders after it, as Angular's `whenStable` waits for them. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 8; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

/** What the page held after its last render: Angular's `fixture.point.componentInstance`. */
const seen: { page?: PlayerScoutModel } = {};

function Probe() {
  const page = usePlayerScout();
  // Kept once the render is in, as `act` waits for, so a step reads what the reader would see.
  useEffect(() => {
    seen.page = page;
  });
  return <PlayerScoutView page={page} />;
}

/** The page as it stands now. */
function page(): PlayerScoutModel {
  if (!seen.page) {
    throw new Error('The page has not been drawn');
  }
  return seen.page;
}

/** One step of the reader's, or of the spec's, and the render it causes. */
function step(run: (page: PlayerScoutModel) => void): void {
  act(() => run(page()));
}

describe('PlayerScoutComponent', () => {
  let chosen: ChosenLeague | null;
  let settings: LeagueProjectionSettingsResponse;
  let positionAdjustedOffered: boolean;
  let tradesOffered: boolean;
  let view: RenderResult | undefined;
  const { players, myTeam } = mocks;

  beforeEach(() => {
    positionAdjustedOffered = true;
    tradesOffered = false;
    localStorage.removeItem(STREAMERS_KEY);
    chosen = LEAGUE;
    settings = SETTINGS;
    players.mockReset();
    players.mockImplementation(() => Promise.resolve(league()));
    myTeam.mockReset();
    myTeam.mockImplementation(() => Promise.resolve(team()));
    mocks.settings.mockReset();
    mocks.settings.mockImplementation((platform) =>
      Promise.resolve(platform === 'YAHOO' ? settings : SETTINGS),
    );
    mocks.table.current = undefined;
    mocks.compareMenu.current = undefined;
    mocks.lensSwitch.current = undefined;
    mocks.rankFloor.current = undefined;
    mocks.dropChip.current = undefined;
    seen.page = undefined;
  });

  afterEach(() => {
    view?.unmount();
    view = undefined;
  });

  /** Drawn with what each test set, as `MockRender`: a page of its own, its answers landed. */
  async function render(): Promise<RenderResult> {
    view?.unmount();
    leagueChoice.league.set(chosen);
    features.snapshot.set({
      settled: true,
      flags: {
        ...NO_FEATURES,
        playerScout: true,
        playerScoutPositionAdjusted: positionAdjustedOffered,
        playerScoutTrades: tradesOffered,
      },
    });
    view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <YahooLeaguePickerProvider>
          <Probe />
        </YahooLeaguePickerProvider>
      </QueryClientProvider>,
      '/player-scout',
    );
    await flush();
    return view;
  }

  const ids = (rows: readonly { player: { playerId: string } }[]) =>
    rows.map((row) => row.player.playerId);
  const query = (call: unknown[]) => call[2] as ScoutQuery;
  const text = (element: Element | null | undefined) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const all = (selector: string) => [...document.body.querySelectorAll(selector)];
  const one = (selector: string) => document.body.querySelector(selector);

  it('asks for a league before anything else', async () => {
    chosen = null;
    const fixture = await render();

    expect(text(fixture.container)).toContain('Select a league above');
    expect(players).not.toHaveBeenCalled();
  });

  it("reads the chosen league's players with no day", async () => {
    await render();

    expect(players).toHaveBeenCalledWith('YAHOO', '465.l.9', { since: null });
  });

  it("opens on today's projection of the available players, best first, with no comparison", async () => {
    await render();

    expect(page().compare).toBe(false);
    expect(page().pool).toBe('available');
    expect(page().sort).toEqual({ key: 'score', descending: true });
    expect(ids(page().sorted)[0]).toBe('99');
    expect(ids(page().filtered)).not.toContain('201');
    expect(ids(page().filtered)).not.toContain('301');
    expect(mocks.table.current?.compare).toBe(false);
    expect(mocks.compareMenu.current?.on).toBe(false);
    // The floor of the day picker is known before any comparison is on.
    expect(mocks.compareMenu.current?.earliestKept).toBe('2026-10-08');
    expect(page().sinceAnswer).toBeNull();
    expect(page().sinceCaption).toBe('');
  });

  it('ranks everyone in the league on the rest of the season, scored by the league', async () => {
    await render();

    expect(page().ranked[0].player.playerId).toBe('201');
    const montour = page().ranked.find((row) => row.player.playerId === '99');
    // 12 goals at 3 and 40 assists at 2, the league's own weights, and his place among everyone.
    expect(montour?.score).toBe(116);
    expect(montour?.rank).toBe(3);
    // The league scores no goalie stat, so the goalie scores nothing, with the empty line on IR.
    expect(
      page()
        .ranked.slice(-2)
        .map((row) => row.score),
    ).toEqual([0, 0]);
  });

  it("sets a category league's nought at the last starter of a league its own size", async () => {
    // One team of eleven skater seats: nought is the eleventh-best skater, where a twelve-team
    // league's default would put it past every skater in the pool.
    settings = { ...SETTINGS, scoringType: 'category', leagueSize: 1 };
    await render();

    const skaters = page().ranked.filter((row) => row.line.type === 'skater');
    // The eighth to the twelfth tie on 30 points, so the eleventh is one of them.
    expect(skaters[10].score).toBeCloseTo(0, 10);
    expect(skaters[6].score).toBeGreaterThan(0);
    expect(skaters[12].score).toBeLessThan(0);
  });

  it("ranks position-adjusted on the press, against the league's own spots, and back again", async () => {
    // One team: its four D spots go to Montour and three 70-point defencemen, so the fifth's 11
    // is the level, while the centres' is the best depth centre left over at 69.
    settings = { ...SETTINGS, leagueSize: 1 };
    await render();
    expect(ids(page().ranked).slice(0, 3)).toEqual(['201', '301', '99']);

    step((p) => p.togglePositionAdjusted());

    expect(ids(page().ranked).slice(0, 3)).toEqual(['201', '99', '301']);
    const montour = page().ranked[1];
    expect(montour.score).toBe(116);
    expect(montour.adjusted).toBe(116 - 11);
    expect(montour.positionRank).toBe('D1');
    expect(mocks.table.current?.adjusted).toBe(true);
    // The new ranked order wears its own heading; Points then sorts by the score itself.
    expect(page().sort).toEqual({ key: 'adjusted', descending: true });
    expect(ids(page().sorted)[0]).toBe('99');
    step((p) => p.sortBy('score'));
    expect(ids(page().sorted).indexOf('301')).toBeLessThan(ids(page().sorted).indexOf('99'));
    step((p) => p.sortBy('adjusted'));
    expect(page().sort.key).toBe('adjusted');

    step((p) => p.togglePositionAdjusted());

    expect(ids(page().ranked).slice(0, 3)).toEqual(['201', '301', '99']);
    // Its column gone, the order falls back to the ranked one.
    expect(page().sort).toEqual({ key: 'score', descending: true });
  });

  it('offers no Position-adjusted ranking where the BFF does not, and ranks by the score', async () => {
    positionAdjustedOffered = false;
    settings = { ...SETTINGS, leagueSize: 1 };
    await render();

    expect(all('.adjust-toggle')).toHaveLength(0);
    step((p) => p.togglePositionAdjusted());

    expect(page().positionAdjusted).toBe(false);
    expect(ids(page().ranked).slice(0, 3)).toEqual(['201', '301', '99']);
    expect(mocks.table.current?.adjusted).toBe(false);
  });

  it('switches the comparison on against the preseason, then a day, and reads again for the day', async () => {
    await render();

    step((p) => p.toggleCompare());
    await flush();

    expect(players).toHaveBeenCalledTimes(1);
    expect(mocks.compareMenu.current?.on).toBe(true);
    // The day asked for answered, so the caption has nothing to add to the label.
    expect(page().sinceCaption).toEqual('');
    expect(mocks.table.current?.compare).toBe(true);
    expect(page().sinceLabel).toBe('vs 7 Oct');
    const montour = page().ranked.find((row) => row.player.playerId === '99');
    expect(montour?.rising).toBe(true);
    expect(page().risingCount).toBe(1);

    step((p) => p.setSince('2026-10-05'));
    await flush();

    expect(query(players.mock.lastCall!)).toEqual({ since: '2026-10-05' });
  });

  it('narrows to the risers, or the fallers, only with a comparison on', async () => {
    await render();

    step((p) => p.setMovers('risers'));
    expect(page().filtered.length).toBeGreaterThan(1);

    step((p) => p.toggleCompare());
    expect(ids(page().filtered)).toEqual(['99']);

    step((p) => p.setPool('all'));
    step((p) => p.setMovers('fallers'));
    expect(ids(page().filtered)).toEqual(['301']);
  });

  it('holds the list to a depth, counting a player inside it on either line', async () => {
    // Five players, each ranked where his score puts him: one steady at the top, one steady
    // behind him, one who has climbed into the top three, one who has dropped out of it, and one
    // fourth on both lines.
    players.mockImplementation(() =>
      Promise.resolve(
        listOf([
          scoutPlayer(skater(401, 40, 50), skater(401, 40, 50)),
          scoutPlayer(skater(402, 30, 30), skater(402, 30, 30)),
          scoutPlayer(skater(403, 20, 20), skater(403, 1, 1)),
          scoutPlayer(skater(404, 2, 2), skater(404, 25, 25)),
          scoutPlayer(skater(405, 15, 15), skater(405, 15, 15)),
        ]),
      ),
    );
    await render();
    step((p) => p.toggleCompare());

    step((p) => p.setRankFloor(3));

    // The climber by today's place, the faller by the one he held on the day: a floor that hid
    // him would answer the opposite of the question Fallers asks.
    expect(ids(page().filtered)).toEqual(['401', '402', '403', '404']);

    step((p) => p.clearRankFloor());
    expect(page().filtered).toHaveLength(5);
  });

  it('asks the depth only while something is compared, and keeps it when the comparison goes', async () => {
    await render();

    step((p) => p.setRankFloor(3));
    expect(page().filtered.length).toBeGreaterThan(3);

    step((p) => p.toggleCompare());
    expect(page().filtered.length).toBeLessThanOrEqual(3);

    step((p) => p.clearCompare());
    expect(page().rankFloor).toBe(3);
    expect(page().filtered.length).toBeGreaterThan(3);
  });

  it('goes back to the first page when the depth changes: it is another list', async () => {
    await render();
    step((p) => p.setPool('all'));
    step((p) => p.toggleCompare());
    step((p) => p.goToPage(1));
    expect(page().currentPage).toBe(1);

    step((p) => p.setRankFloor(34));

    expect(page().currentPage).toBe(0);
    expect(page().pageCount).toBe(2);
  });

  it('counts the league its own rostered depth, bench and goalies in', async () => {
    settings = {
      ...SETTINGS,
      rosterSlots: { ...SETTINGS.rosterSlots, g: 2, bn: 4 },
      leagueSize: 10,
    };
    await render();

    // 2 C, 2 LW, 2 RW, 4 D, 1 Util, 4 bench and 2 G is seventeen spots a team.
    expect(page().rosteredDepth).toBe(170);
  });

  it('says the depth in the line that stands where the list would be', async () => {
    await render();
    step((p) => p.toggleCompare());
    step((p) => p.setRankFloor(200));
    step((p) => p.setSearch('nobody'));

    expect(page().emptyText).toBe('No available player inside the top 200 matches the search.');
  });

  it('offers the depth only with the comparison, and takes the answers it gives', async () => {
    await render();
    expect(all('app-rank-floor')).toHaveLength(0);

    step((p) => p.toggleCompare());
    const chip = () => mocks.rankFloor.current!;
    expect(all('app-rank-floor')).toHaveLength(1);
    expect(chip().depth).toBe(page().rosteredDepth);
    expect(chip().ranked).toBe(page().rankedCount);

    act(() => chip().onPicked!(150));
    expect(page().rankFloor).toBe(150);

    act(() => chip().onCleared!());
    expect(page().rankFloor).toBeNull();
  });

  it('presses Risers or Fallers as a chip: that way only, and everyone again on the second press', async () => {
    await render();
    step((p) => p.setPool('all'));
    step((p) => p.toggleCompare());

    const chip = (name: string) => all('.mover').find((element) => text(element) === name)!;
    expect(chip('Risers').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip('Risers'));
    expect(page().movers).toBe('risers');
    expect(chip('Risers').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Fallers').getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(chip('Fallers'));
    expect(page().movers).toBe('fallers');
    fireEvent.click(chip('Fallers'));
    expect(page().movers).toBe('all');

    step((p) => p.clearCompare());
    expect(all('.mover')).toHaveLength(0);
  });

  it('keeps the projection order when the comparison comes on, and says so by the count once sorted by a change', async () => {
    await render();
    expect(page().orderText).toBe('');

    step((p) => p.pickSince('2026-10-07'));
    await flush();

    // Call-ups make the biggest changes, so the list stays on today's projection.
    expect(page().sort).toEqual({ key: 'score', descending: true });
    expect(page().orderText).toBe('');

    step((p) => p.sortBy('delta'));
    expect(ids(page().sorted)[0]).toBe('99');
    expect(page().orderText).toBe('Sorted by the change in Points vs 7 Oct');
    expect(text(one('.list-count'))).toContain('Sorted by the change in Points vs 7 Oct');

    // Another day keeps the order; off brings the ranked order back.
    step((p) => p.pickSince('2026-10-05'));
    expect(page().sort).toEqual({ key: 'delta', descending: true });
    step((p) => p.clearCompare());
    expect(page().sort).toEqual({ key: 'score', descending: true });
    expect(page().orderText).toBe('');

    // A column of the reader's own survives off and on again; a change of his own does not.
    step((p) => p.pickSince(null));
    await flush();
    step((p) => p.sortBy('change:goals'));
    expect(page().orderText).toBe('Sorted by the change in Goals vs 7 Oct');
    step((p) => p.sortBy('rise'));
    expect(page().orderText).toBe('Sorted by the change in Rank vs 7 Oct');
    step((p) => p.clearCompare());
    step((p) => p.pickSince(null));
    expect(page().sort).toEqual({ key: 'score', descending: true });
    step((p) => p.sortBy('games'));
    step((p) => p.clearCompare());
    expect(page().sort).toEqual({ key: 'games', descending: true });
    step((p) => p.pickSince(null));
    expect(page().sort).toEqual({ key: 'games', descending: true });
  });

  it('opens the comparison on the figures lens, and the switch moves the order to the same column read the other way', async () => {
    await render();
    expect(page().lens).toBe('value');

    step((p) => p.pickSince('2026-10-07'));
    await flush();
    expect(page().lens).toBe('value');
    expect(mocks.table.current?.lens).toBe('value');
    const lensSwitch = () => mocks.lensSwitch.current!;
    expect(lensSwitch().lens).toBe('value');

    act(() => lensSwitch().onPicked!('change'));
    expect(page().lens).toBe('change');
    expect(page().sort).toEqual({ key: 'delta', descending: true });

    step((p) => p.sortBy('change:goals'));
    act(() => lensSwitch().onPicked!('value'));
    expect(page().lens).toBe('value');
    expect(page().sort).toEqual({ key: 'goals', descending: true });
    step((p) => p.pickLens('change'));
    expect(page().sort).toEqual({ key: 'change:goals', descending: true });

    // Off, the headings sort by the figures; on again opens on the figures once more.
    step((p) => p.clearCompare());
    expect(page().lens).toBe('value');
    step((p) => p.pickSince(null));
    expect(page().lens).toBe('value');
    expect(page().sort).toEqual({ key: 'score', descending: true });
  });

  it("shows free agents, waivers, taken players, everyone, or one team's roster", async () => {
    await render();

    step((p) => p.setPool('fa'));
    expect(ids(page().filtered)).not.toContain('98');
    expect(page().filtered).toHaveLength(22);

    step((p) => p.setPool('waivers'));
    expect(ids(page().filtered)).toEqual(['98']);

    step((p) => p.setPool('taken'));
    expect(page().filtered).toHaveLength(13);

    step((p) => p.setPool('all'));
    expect(page().filtered).toHaveLength(36);

    expect(page().leagueTeams.map((option) => option.name)).toEqual(['Slapshots', 'Someone Else']);
    expect(page().leagueTeams[0].mine).toBe(true);
    step((p) => p.setPool('team:Someone Else'));
    expect(ids(page().filtered)).toEqual(['301']);
  });

  it("adds the user's own players beside the pool on the tick, and reads the tick as moot where they are shown anyway", async () => {
    await render();

    expect(page().poolShowsMine).toBe(false);
    step((p) => p.toggleShowMine());
    expect(page().filtered).toHaveLength(23 + 12);
    expect(ids(page().filtered)).toContain('201');
    expect(ids(page().filtered)).not.toContain('301');

    step((p) => p.setPool('team:Slapshots'));
    expect(page().poolShowsMine).toBe(true);
    expect(page().filtered).toHaveLength(12);
    step((p) => p.setPool('all'));
    expect(page().poolShowsMine).toBe(true);
  });

  it('narrows to an NHL club, by any spelling of it', async () => {
    await render();

    expect(page().nhlTeams).toEqual(['EDM', 'SEA', 'TBL']);
    step((p) => p.onNhlTeam({ target: { value: 'TBL' } as HTMLSelectElement }));
    expect(ids(page().filtered)).toEqual(['98']);
  });

  it('narrows to a line, pair or special-teams unit on the lineup page today', async () => {
    const list = league();
    const listed: Record<string, ScoutPlayer['lineup']> = {
      '1': { line: 'f1', powerPlayUnit: 1, penaltyKillUnit: null },
      '2': { line: 'f2', powerPlayUnit: 1, penaltyKillUnit: 2 },
      '99': { line: 'd1', powerPlayUnit: null, penaltyKillUnit: 2 },
    };
    players.mockImplementation(() =>
      Promise.resolve({
        ...list,
        players: list.players.map((row) => ({
          ...row,
          lineup: listed[row.freeAgent.playerId] ?? null,
        })),
      }),
    );
    await render();
    const role = (value: string) =>
      step((p) => p.onLineupRole({ target: { value } as HTMLSelectElement }));

    role('f1');
    expect(ids(page().filtered)).toEqual(['1']);
    role('pp1');
    expect(ids(page().filtered).sort((a, b) => a.localeCompare(b))).toEqual(['1', '2']);
    role('pk2');
    expect(ids(page().filtered).sort((a, b) => a.localeCompare(b))).toEqual(['2', '99']);
    role('d3');
    expect(ids(page().filtered)).toEqual([]);
  });

  it('filters nobody on a role while no lineup page could be read', async () => {
    players.mockImplementation(() => Promise.resolve({ ...league(), lineupSeenOn: null }));
    await render();
    const everyone = page().filtered.length;

    step((p) => p.onLineupRole({ target: { value: 'f1' } as HTMLSelectElement }));
    expect(page().lineupRole).toBe('f1');
    expect(page().filtered).toHaveLength(everyone);
  });

  it('narrows the list to the positions picked, and finds a name', async () => {
    await render();

    step((p) => p.togglePosition('D'));
    expect(ids(page().filtered)).toEqual(['99']);

    step((p) => p.clearPositions());
    step((p) => p.togglePosition('G'));
    expect(ids(page().filtered)).toEqual(['50']);

    step((p) => p.clearPositions());
    step((p) => p.setSearch('player 1'));
    expect(ids(page().filtered)).toEqual([
      '1',
      '10',
      '11',
      '12',
      '13',
      '14',
      '15',
      '16',
      '17',
      '18',
      '19',
    ]);
  });

  it('draws the columns for the positions and role picked, not for the pool, movers, search or order', async () => {
    await render();
    const hasGoalie = () => ids(page().columnScope).includes('50');
    expect(hasGoalie()).toBe(true);

    // What picks among the players moves no column: the goalie's stay while no goalie is listed.
    step((p) => p.setSearch('player 1'));
    step((p) => p.setPool('taken'));
    step((p) => p.toggleCompare());
    step((p) => p.setMovers('risers'));
    step((p) => p.sortBy('goals'));
    expect(ids(page().filtered)).not.toContain('50');
    expect(hasGoalie()).toBe(true);

    // Asking about a kind of player without goalies takes their columns.
    step((p) => p.togglePosition('D'));
    expect(hasGoalie()).toBe(false);
    step((p) => p.clearPositions());
    step((p) => p.onLineupRole({ target: { value: 'f1' } as HTMLSelectElement }));
    expect(hasGoalie()).toBe(false);
  });

  it('hands the table a page at a time, saying who holds whom only beyond the wire', async () => {
    await render();

    expect(mocks.table.current?.rows).toHaveLength(23);
    expect(mocks.table.current?.showOwner).toBe(false);
    expect(page().rangeText).toBe('1–23 of 23');

    step((p) => p.setPool('all'));
    expect(mocks.table.current?.rows).toHaveLength(SCOUT_PAGE_SIZE);
    expect(mocks.table.current?.showOwner).toBe(true);
    expect(page().pageCount).toBe(2);
  });

  it("counts the toolbar's answer on the list's top line, not the page shown", async () => {
    await render();
    const total = () => text(one('.compare-line .list-total'));
    expect(total()).toBe('23 players');

    step((p) => p.setPool('all'));
    expect(total()).toBe(`${page().filtered.length} players`);
    expect(page().filtered.length).toBeGreaterThan(SCOUT_PAGE_SIZE);

    step((p) => p.setSearch('player 1'));
    expect(total()).toBe(
      `${page().filtered.length} ${page().filtered.length === 1 ? 'player' : 'players'}`,
    );
  });

  it('sorts the whole list by a column before paging it, and falls back when the column leaves', async () => {
    await render();

    step((p) => p.sortBy('games'));
    step((p) => p.sortBy('games'));
    expect(page().sort).toEqual({ key: 'games', descending: false });
    expect(mocks.table.current?.sort).toEqual({ key: 'games', descending: false });

    // A change without a comparison sorts by blanks: ranked instead.
    step((p) => p.sortBy('delta'));
    expect(page().sort).toEqual({ key: 'score', descending: true });
    step((p) => p.sortBy('change:goals'));
    expect(page().sort).toEqual({ key: 'score', descending: true });
    step((p) => p.toggleCompare());
    step((p) => p.sortBy('rise'));
    expect(page().sort.key).toBe('rise');
    step((p) => p.toggleCompare());
    expect(page().sort).toEqual({ key: 'score', descending: true });
  });

  it('says the season is not under way rather than listing nobody', async () => {
    players.mockImplementation(() =>
      Promise.resolve({
        inSeason: false,
        since: { kind: 'NONE' },
        lineupSeenOn: null,
        players: [],
      }),
    );
    const fixture = await render();

    expect(text(fixture.container)).toContain("The season hasn't started yet.");
    expect(all('app-scout-table')).toHaveLength(0);
  });

  it('offers a retry when the players cannot be read', async () => {
    players.mockImplementation(() => Promise.reject(new Error('502')));
    await render();

    const error = all('app-error-state').find((element) =>
      text(element).includes("Couldn't load the players"),
    );
    expect(error).toBeDefined();
    expect(error?.querySelector('button')?.textContent).toBe('Try again');
  });

  it("reads the user's own team in the same league", async () => {
    await render();

    expect(myTeam).toHaveBeenCalledWith('YAHOO', '465.l.9');
  });

  it('opens on suggested drops, the roster folded, with nobody chosen and no lineup column until one is', async () => {
    await render();

    expect(page().rosterOpen).toBe(false);
    expect(all('.roster-table')).toHaveLength(0);
    // Everyone with a seat starts every night, so the cheapest is the lowest scorer who holds a
    // spot: the C on injured reserve scores lowest but holds none.
    expect(page().dropCandidates[0]?.player.playerId).toBe('203');
    expect(page().drop).toBeNull();
    // The roster is full, so a pickup's worth to the lineup waits on who goes: no column.
    expect(page().gains).toBeNull();
    expect(mocks.table.current?.gains).toBeNull();
    expect(mocks.table.current?.dropName).toBe('');
    expect(page().valuation?.byPlayer.get('203')?.starts).toBe(10);
    const floor = one('.floor');
    expect(text(floor)).toContain('Pick a drop to price each pickup');
    const chips = all('.pill--drop');
    const chipText = (selector: string) => chips.map((chip) => text(chip.querySelector(selector)));
    expect(chipText('.pill-name')).toEqual(['Mine 203', 'Mine 202', 'Mine 210', 'Mine 207']);
    expect(chipText('.pill-cost')).toEqual(['costs 5.0', 'costs 7.0', 'costs 11.0', 'costs 70.0']);
    // A screen reader hears each chip as one phrase, not the pieces run together.
    expect(chips[0].getAttribute('aria-label')).toMatch(
      /^Drop Mine 203, [A-Z/]+(, [^,]+)?, costs 5.0$/,
    );
    expect(chips.map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'false',
      'false',
    ]);
    expect(all('.room-caption')).toHaveLength(0);
    const toggle = () => one('.roster-toggle')!;
    expect(text(toggle())).toBe('Show all (12)');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle());
    expect(page().rosterOpen).toBe(true);
    expect(text(toggle())).toBe('Hide roster');
    fireEvent.click(toggle());
    expect(page().rosterOpen).toBe(false);
    expect(text(toggle())).toBe('Show all (12)');
  });

  it('unfolds the whole roster, none chosen, and narrows it to the few a drop would be on request', async () => {
    await render();

    fireEvent.click(one('.roster-toggle')!);
    expect(one('.roster-toggle')!.getAttribute('aria-expanded')).toBe('true');
    const order = page().roster.map((entry) => entry.player.playerId);
    expect(order[0]).toBe('203');
    expect(order.at(-1)).toBe('211');
    let rows = all('.roster-table tbody tr');
    // Eleven who hold a spot, the line for injured reserve, and the one on it, with no radio.
    expect(rows).toHaveLength(13);
    expect(text(rows[11])).toBe('On IR, no spot to free');
    expect(text(rows[12])).toContain('Mine 211');
    expect(rows[12].querySelectorAll('input[type=radio]')).toHaveLength(0);

    const fewer = one('.roster-more')!;
    expect(text(fewer)).toBe('Show fewer');
    fireEvent.click(fewer);

    rows = all('.roster-table tbody tr');
    expect(rows).toHaveLength(4);
    expect(text(rows[0])).toContain('10 / 10');
    expect(rows[0].classList).not.toContain('roster-row--drop');
    expect(rows[0].querySelector<HTMLInputElement>('input[type=radio]')!.checked).toBe(false);
    // No comparison on: no Change column in the roster either.
    const headings = all('.roster-table thead th').map((th) => text(th));
    expect(headings).toEqual(['Player', 'Points', 'Starts/Games left', 'Cost to drop', 'Streamer']);
    expect(text(one('.roster-more'))).toBe('Show all (12)');
  });

  it('prices the cost to drop in points, or in Z-Score in a category league', async () => {
    await render();
    expect(page().dropCostTip).toBe(
      'The total points your team would lose if you dropped this player.',
    );

    settings = { ...SETTINGS, scoringType: 'category' };
    await render();
    expect(page().dropCostTip).toBe(
      'The total Z-Score your team would lose if you dropped this player.',
    );
  });

  it('re-prices the list against the drop picked, from a chip or from the roster, and forgets him with the league', async () => {
    await render();

    fireEvent.click(all('.pill--drop')[1]);

    expect(page().drop?.player.playerId).toBe('202');
    expect(page().dropSurname).toBe('202');
    expect(all('.pill--drop')[1].getAttribute('aria-checked')).toBe('true');
    expect(mocks.table.current?.dropName).toBe('202');
    // His own projection goes with him, for the column that sets each pickup's against it.
    expect(page().drop?.score).toEqual(expect.any(Number));
    expect(mocks.table.current?.dropScore).toBe(page().drop?.score);

    // Show all unfolds the whole roster, and any row of it can be the drop.
    fireEvent.click(one('.roster-toggle')!);
    expect(page().rosterOpen).toBe(true);
    expect(page().rosterAll).toBe(true);
    const rows = all('.roster-table tbody tr');
    const makar = rows.find((row) => text(row).includes('Mine 201'))!;
    fireEvent.click(makar.querySelector('input[type=radio]')!);
    expect(page().drop?.player.playerId).toBe('201');
    // A fifth chip, since he is none of the four cheapest.
    expect(all('.pill--drop')).toHaveLength(5);

    // Pressing the one picked lets him go, and the lineup column with him: the roster is full.
    expect(page().gains).not.toBeNull();
    step((p) => p.pickDrop('201'));
    expect(page().drop).toBeNull();
    expect(page().gains).toBeNull();

    // A pick that is not on the roster, as after a league change, chooses nobody.
    step((p) => p.pickDrop('nobody'));
    expect(page().drop).toBeNull();
  });

  // React's own: Angular's `dropPicked`, `rosterOpen` and `rosterAll` are linked signals of the
  // league, which the case above names but never moves.
  it('forgets the drop picked and folds the roster again when the league changes', async () => {
    await render();
    fireEvent.click(all('.pill--drop')[1]);
    fireEvent.click(one('.roster-toggle')!);
    expect(page().drop?.player.playerId).toBe('202');
    expect(page().rosterOpen).toBe(true);
    expect(page().rosterAll).toBe(true);

    // Another league, then this one again: each is read afresh, nobody picked, the roster folded.
    act(() => mocks.leagueField.current!.onPlatformChange!('espn'));
    act(() =>
      mocks.leagueField.current!.onEspnLeagueChange!({
        platform: 'ESPN',
        leagueId: '77',
        name: 'ESPN league 77',
      }),
    );
    await flush();
    expect(page().league?.leagueId).toBe('77');
    act(() => mocks.leagueField.current!.onPlatformChange!('yahoo'));
    await flush();

    expect(page().league?.leagueId).toBe('465.l.9');
    expect(page().drop).toBeNull();
    expect(page().rosterOpen).toBe(false);
    expect(page().rosterAll).toBe(false);
    expect(all('.roster-table')).toHaveLength(0);
  });

  it("holds the drop picked in a chip on the list's held toolbar, sorted by the gain over him", async () => {
    await render();
    // No drop, no chip, and the toolbar scrolls with the list.
    expect(all('app-drop-chip')).toHaveLength(0);
    expect(one('.compare-line')!.classList.contains('compare-line--held')).toBe(false);
    step((p) => p.sortBy('name'));
    expect(page().sort.key).toBe('name');

    fireEvent.click(all('.pill--drop')[1]);

    // A pick sorts by what each pickup gains the lineup over him, whatever the order was.
    expect(page().sort).toEqual({ key: 'gain', descending: true });
    const bar = () => mocks.dropChip.current!;
    expect(bar().name).toBe('Mine 202');
    expect(one('.compare-line')!.classList.contains('compare-line--held')).toBe(true);

    // Change unfolds the whole roster under the room line, and brings it into view.
    const scroll = vi.fn();
    const scrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    try {
      act(() => bar().onPickAnother!());
    } finally {
      Element.prototype.scrollIntoView = scrollIntoView;
    }
    expect(page().rosterOpen).toBe(true);
    expect(page().rosterAll).toBe(true);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(one('.room-box'));
    expect(page().drop?.player.playerId).toBe('202');

    // The cross lets him go, the chip with him, and the list back to its ranked order.
    act(() => bar().onCleared!());
    expect(page().drop).toBeNull();
    expect(all('app-drop-chip')).toHaveLength(0);
    expect(page().sort.key).not.toBe('gain');
  });

  it('holds a player as a streamer only once he is marked, prices his spot, and remembers the mark for the league', async () => {
    // The C on injured reserve out for the season: back for no game, he takes no spot back.
    const answer = team();
    myTeam.mockImplementation(() =>
      Promise.resolve({
        ...answer,
        team: {
          ...answer.team,
          players: answer.team.players.map((player) =>
            player.reserve ? { ...player, projection: skater(211, 0, 0, 0) } : player,
          ),
        },
      }),
    );
    await render();

    // Nobody is a streamer until the reader says so.
    expect(page().streaming).toBe(false);
    expect(page().dropCandidates.map((entry) => entry.streamer)).not.toContain(true);
    fireEvent.click(one('.roster-toggle')!);
    const marks = () => all('.streamer-mark').map((box) => (box as HTMLInputElement).checked);
    // A box for each of the eleven who hold a spot; none for the player on IR.
    expect(marks()).toEqual(Array(11).fill(false));

    const row = (name: string) =>
      all('.roster-table tbody tr').find((tr) => text(tr).includes(name))!;
    fireEvent.click(row('Mine 203').querySelector('.streamer-mark')!);

    expect(page().streaming).toBe(true);
    expect(JSON.parse(localStorage.getItem(STREAMERS_KEY) ?? '{}')).toEqual({
      'YAHOO:465.l.9': ['203'],
    });
    // Out of the season's lineup, his Util spot is streamed every night at the third-best free
    // centre, 6.8 a game: what his going costs is that spot, not his own 5 points.
    expect(page().valuation?.byPlayer.get('203')).toMatchObject({ streamer: true, starts: 0 });
    expect(page().valuation?.byPlayer.get('203')?.marginal).toBeCloseTo(68);
    expect(text(row('Mine 203'))).toContain('Streamer');
    const chips = all('.pill--drop');
    expect(chips.map((chip) => text(chip.querySelector('.pill-name')))).toEqual([
      'Mine 202',
      'Mine 210',
      'Mine 203',
      'Mine 207',
    ]);
    expect(text(chips[2])).toContain('Streamer');
    expect(text(chips[2].querySelector('.pill-cost'))).toBe('costs 68.0');

    // Dropped for the best free centre, the spot becomes a hold: his 7 a game in it, 0.2 more
    // than the stream it no longer makes, rather than 6.5 more than the streamer's own 0.5.
    step((p) => p.pickDrop('203'));
    expect(page().gains?.get('1')).toBeCloseTo(2);
    expect(mocks.table.current?.streaming).toBe(true);

    // The mark is there on the next visit to the league, and gone once taken off.
    await render();
    expect(page().streaming).toBe(true);
    step((p) => p.toggleStreamer('203'));
    expect(page().streaming).toBe(false);
    expect(page().valuation?.byPlayer.get('203')?.starts).toBe(10);
    expect(JSON.parse(localStorage.getItem(STREAMERS_KEY) ?? '{}')).toEqual({});
  });

  it("streams the spots within the league's weekly add limit", async () => {
    // The depth centres split between Seattle, on the odd nights, and Vancouver, on the even ones,
    // so a spot streaming every night changes club every night, and one add a week cannot.
    const answer = team();
    myTeam.mockImplementation(() =>
      Promise.resolve({
        ...answer,
        team: {
          ...answer.team,
          players: answer.team.players.map((player) =>
            player.reserve ? { ...player, projection: skater(211, 0, 0, 0) } : player,
          ),
        },
        schedule: new Map([
          ['EDM', NIGHTS],
          ['SEA', NIGHTS.filter((_, index) => index % 2 === 0)],
          ['VAN', NIGHTS.filter((_, index) => index % 2 === 1)],
        ]),
      }),
    );
    const list = league();
    players.mockImplementation(() =>
      Promise.resolve({
        ...list,
        players: list.players.map((row) =>
          row.owner === null &&
          Number(row.freeAgent.playerId) > 10 &&
          Number(row.freeAgent.playerId) <= 20
            ? { ...row, freeAgent: { ...row.freeAgent, teamAbbrev: 'VAN' } }
            : row,
        ),
      }),
    );
    localStorage.setItem(STREAMERS_KEY, JSON.stringify({ 'YAHOO:465.l.9': ['203'] }));

    // No limit: Seattle's third best, 13.6 a game, on its five nights, Vancouver's, 11.6, on its.
    await render();
    expect(page().valuation?.byPlayer.get('203')?.marginal).toBeCloseTo(5 * 13.6 + 5 * 11.6);

    // One add a week: Seattle's on the first Sunday, held through the next week until a
    // Vancouver centre is added for its last night, and Seattle's again for the last two.
    settings = { ...SETTINGS, maxWeeklyAdds: 1 };
    await render();
    expect(page().valuation?.byPlayer.get('203')?.marginal).toBeCloseTo(
      13.6 + (3 * 13.6 + 11.6) + 13.6,
    );
  });

  it('names the player whose going costs the lineup least, not the lowest scorer, and prices every pickup against him', async () => {
    // Two centre seats and one defence seat: the third centre starts nowhere, so he costs
    // nothing to drop, though he outscores the lone defenceman, who starts every night.
    settings = {
      ...SETTINGS,
      rosterSlots: { c: 2, lw: 0, rw: 0, w: 0, f: 0, d: 1, g: 0, util: 0, bn: 1 },
    };
    const lines: [Projection, string[]][] = [
      [skater(401, 20, 20), ['C']],
      [skater(402, 16, 16), ['C']],
      [skater(403, 12, 12), ['C']],
      [skater(404, 4, 4), ['D']],
    ];
    myTeam.mockImplementation(() =>
      Promise.resolve({
        team: {
          found: true,
          teamName: 'Slapshots',
          players: lines.map(([line, positions]) => teamPlayer(line, positions)),
        },
        schedule: new Map([
          ['EDM', NIGHTS],
          ['SEA', NIGHTS],
        ]),
        worth: new Map(),
      }),
    );
    players.mockImplementation(() =>
      Promise.resolve({
        ...league(),
        players: [
          scoutPlayer(skater(99, 10, 10), skater(99, 4, 4), ['D']),
          scoutPlayer(skater(98, 14, 14), skater(98, 4, 4), ['C']),
          ...lines.map(([line, positions]) => scoutPlayer(line, line, positions, MINE)),
        ],
      }),
    );
    await render();

    expect(page().dropCandidates[0]?.player.playerId).toBe('403');
    expect(page().valuation?.byPlayer.get('403')?.marginal).toBe(0);
    expect(page().valuation?.byPlayer.get('404')?.marginal).toBe(20);
    // Before a drop the roster is full, so nothing is priced.
    expect(page().gains).toBeNull();
    step((p) => p.pickDrop('403'));
    // The available D replaces the lone D for a gain; the available C cannot start, so dropping
    // the benched centre for him gains nothing.
    expect(page().gains?.get('99')).toBeCloseTo(30);
    expect(page().gains?.get('98')).toBeCloseTo(0);

    // Dropping the lone defenceman instead: the D pickup nets his 50 less the 20 lost; the C
    // pickup still cannot start and the D seat stands empty.
    step((p) => p.pickDrop('404'));
    expect(page().gains?.get('99')).toBeCloseTo(30);
    expect(page().gains?.get('98')).toBeCloseTo(-20);
  });

  describe('trades', () => {
    const RIVALS: ScoutOwner = { teamName: 'Rivals', mine: false };
    // Two centre seats, one defence seat and a bench spot, for both teams.
    const SLOTS = { c: 2, lw: 0, rw: 0, w: 0, f: 0, d: 1, g: 0, util: 0, bn: 1 };
    const mine: [Projection, string[]][] = [
      [skater(401, 20, 20), ['C']],
      [skater(402, 16, 16), ['C']],
      [skater(403, 12, 12), ['C']],
      [skater(404, 4, 4), ['D']],
    ];
    // Their only defenceman is the target: giving him empties their D seat.
    const theirs: [Projection, string[]][] = [
      [skater(501, 18, 18), ['D']],
      [skater(502, 10, 10), ['C']],
      [skater(503, 8, 8), ['C']],
      [skater(504, 6, 6), ['C']],
    ];

    beforeEach(() => {
      settings = { ...SETTINGS, rosterSlots: SLOTS };
      myTeam.mockImplementation(() =>
        Promise.resolve({
          team: {
            found: true,
            teamName: 'Slapshots',
            players: mine.map(([line, positions]) => teamPlayer(line, positions)),
          },
          schedule: new Map([
            ['EDM', NIGHTS],
            ['SEA', NIGHTS],
          ]),
          worth: new Map(),
        }),
      );
      players.mockImplementation(() =>
        Promise.resolve({
          ...league(),
          players: [
            scoutPlayer(skater(99, 10, 10), skater(99, 4, 4), ['D']),
            ...mine.map(([line, positions]) => scoutPlayer(line, line, positions, MINE)),
            ...theirs.map(([line, positions]) => scoutPlayer(line, line, positions, RIVALS)),
          ],
        }),
      );
    });

    it("prices another team's player as a trade for the drop, both sides, only where the BFF offers it", async () => {
      tradesOffered = true;
      await render();
      step((p) => p.setPool('all'));

      // No player to give yet: nothing is priced, a trade least of all.
      expect(page().theirGains).toBeNull();
      step((p) => p.pickDrop('403'));

      // The benched centre out, their defenceman into the D seat over the user's weakest.
      const ours = page().gains?.get('501') ?? null;
      expect(ours).not.toBeNull();
      expect(ours!).toBeGreaterThan(0);
      // The same figure a free agent at his position and club would get: one pricing for both.
      expect(page().gains?.has('99')).toBe(true);
      // Their D seat stands empty, and the centre they get starts over one of theirs: a loss.
      const them = page().theirGains?.get('501') ?? null;
      expect(them).not.toBeNull();
      expect(them!).toBeLessThan(0);
      // The user's own players are no trade.
      expect(page().gains?.has('401')).toBe(false);
      expect(page().theirGains?.has('401')).toBe(false);
      expect(mocks.table.current?.trading).toBe(true);
      expect(mocks.table.current?.theirGains).toBe(page().theirGains);
      expect(mocks.dropChip.current?.trading).toBe(true);
    });

    it('prices no trade where the BFF does not offer it', async () => {
      await render();
      step((p) => p.setPool('all'));
      step((p) => p.pickDrop('403'));

      expect(page().gains?.has('99')).toBe(true);
      expect(page().gains?.has('501')).toBe(false);
      expect(page().theirGains).toBeNull();
      expect(mocks.table.current?.trading).toBe(false);
      expect(mocks.dropChip.current?.trading).toBe(false);
    });
  });

  it('starts the other of two near-equal defencemen on the night his opponent is the softer', async () => {
    settings = {
      ...SETTINGS,
      rosterSlots: { c: 0, lw: 0, rw: 0, w: 0, f: 0, d: 1, g: 0, util: 0, bn: 1 },
    };
    // 501 is two points better on the season than 502, which every night alike starts him on.
    const better = skater(501, 10, 21);
    const level = skater(502, 10, 20);
    const soft = { stat: { goals: 1.3, assists: 1.3 }, plusMinusPerMinute: 0 };
    const stingy = { stat: { goals: 0.8, assists: 0.8 }, plusMinusPerMinute: 0 };
    myTeam.mockImplementation(() =>
      Promise.resolve({
        team: {
          found: true,
          teamName: 'Slapshots',
          players: [teamPlayer(better, ['D']), { ...teamPlayer(level, ['D']), teamAbbrev: 'SEA' }],
        },
        schedule: new Map([
          ['EDM', NIGHTS],
          ['SEA', NIGHTS],
        ]),
        // The third night Edmonton visit a stingy defence and Seattle host a leaky one.
        worth: new Map([
          ['EDM', new Map([[NIGHTS[2], stingy]])],
          ['SEA', new Map([[NIGHTS[2], soft]])],
        ]),
      }),
    );
    players.mockImplementation(() =>
      Promise.resolve({
        ...league(),
        players: [scoutPlayer(better, better, ['D'], MINE), scoutPlayer(level, level, ['D'], MINE)],
      }),
    );
    await render();

    expect(page().valuation?.byPlayer.get('501')?.starts).toBe(9);
    expect(page().valuation?.byPlayer.get('502')?.starts).toBe(1);
  });

  it('sorts the whole list by the gain, not the page, and leaves the order alone until a drop is picked', async () => {
    await render();

    step((p) => p.setPool('all'));
    expect(page().gains).toBeNull();
    expect(page().sort.key).not.toBe('gain');
    step((p) => p.pickDrop('203'));
    // Two pages, every available player priced whether on screen or not.
    expect(page().pageCount).toBe(2);
    expect(page().gains?.size).toBe(23);
    // The pick itself sorts by the gain.
    expect(page().sort).toEqual({ key: 'gain', descending: true });
    const first = page().sorted[0];
    expect(first.scout.owner).toBeNull();
    expect(page().gains?.get(first.player.playerId)).toBe(
      Math.max(...[...page().gains!.values()].map((gain) => gain ?? -Infinity)),
    );
  });

  it('offers no drop while a pickup costs nobody, and prices each pickup into the free spot', async () => {
    settings = {
      ...SETTINGS,
      rosterSlots: { ...SETTINGS.rosterSlots, bn: 1 },
    };
    const fixture = await render();

    expect(page().room.openSpots).toBe(1);
    expect(page().fullRoster).toBe(false);
    expect(page().drop).toBeNull();
    expect(page().gains).not.toBeNull();
    expect(all('.pill--drop')).toHaveLength(0);
    expect(text(fixture.container)).toContain('1 open roster spot');
  });

  it('says nothing of a player who could move to injured reserve', async () => {
    settings = { ...SETTINGS, reserveSlots: { 'IR+': 1 } };
    const answer = team();
    myTeam.mockImplementation(() =>
      Promise.resolve({
        ...answer,
        team: {
          ...answer.team,
          players: answer.team.players.map((player) =>
            player.playerId === '203'
              ? { ...player, out: true, injuryStatus: 'IR', reserveEligible: ['IR'] }
              : player,
          ),
        },
      }),
    );
    const fixture = await render();

    expect(page().room.toReserve).toHaveLength(1);
    expect(page().fullRoster).toBe(false);
    expect(all('.room-list')).toHaveLength(0);
    expect(text(fixture.container)).not.toContain('to open a spot');
  });

  it('keeps a player who is out off the chips, and prices him at the nights he plays once back', async () => {
    const answer = team();
    myTeam.mockImplementation(() =>
      Promise.resolve({
        ...answer,
        team: {
          ...answer.team,
          players: answer.team.players.map((player) =>
            player.playerId === '203' ? { ...player, out: true, injuryStatus: 'O' } : player,
          ),
        },
      }),
    );
    await render();

    // The chips suggest the healthy; he can still be picked.
    expect(page().dropCandidates[0]?.player.playerId).toBe('202');
    expect(page().dropChips.map((chip) => chip.player.playerId)).toEqual([
      '202',
      '210',
      '207',
      '208',
    ]);

    step((p) => p.pickDrop('203'));
    expect(page().drop?.player.playerId).toBe('203');
    const chosenChip = all('.pill--drop').find(
      (chip) => chip.getAttribute('aria-checked') === 'true',
    )!;
    expect(text(chosenChip.querySelector('.pill-name'))).toBe('Mine 203');
    expect(text(chosenChip.querySelector('.pill-cost'))).toBe('costs 5.0');
    expect(text(chosenChip.querySelector('.drop-tag--out'))).toBe('O');
  });

  it('prices no pickup while the team is not his', async () => {
    myTeam.mockImplementation(() =>
      Promise.resolve({
        team: { found: false, teamName: null, players: [] },
        schedule: new Map(),
        worth: new Map(),
      }),
    );
    const fixture = await render();

    expect(page().teamStatus).toBe('not-found');
    expect(page().gains).toBeNull();
    expect(text(fixture.container)).toContain('You have no team in this league');
  });

  it('keeps the list when the team cannot be read, and offers to try again', async () => {
    myTeam.mockImplementation(() => Promise.reject(new Error('424')));
    const fixture = await render();

    expect(page().teamStatus).toBe('error');
    expect(all('app-scout-table')).toHaveLength(1);
    expect(text(fixture.container)).toContain("Couldn't load your team");
  });

  // React's own: Angular's `reload()` keeps the failed answer until the new one lands, which
  // TanStack would drop the moment the retry starts.
  it('holds the failure through a retry of the team, and leaves it once the team answers', async () => {
    myTeam.mockImplementation(() => Promise.reject(new Error('424')));
    await render();
    let answer: ((value: ScoutTeamAnswer) => void) | undefined;
    myTeam.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );

    fireEvent.click(all('.room-note button').find((button) => text(button) === 'Try again')!);
    await flush();
    expect(myTeam).toHaveBeenCalledTimes(2);
    expect(page().teamStatus).toBe('error');

    act(() => answer!(team()));
    await flush();
    expect(page().teamStatus).toBe('ready');
  });

  // React's own: Angular's resource has no error once its params change, so going back to a list
  // whose read failed reads it again. The held failure is let go once another list is asked for,
  // not only once that list has answered.
  it('reads a failed list again, rather than show its old failure, on a return while another read is out', async () => {
    players.mockImplementation(() => Promise.reject(new Error('502')));
    const fixture = await render();
    expect(page().failure).toBeTruthy();

    // A comparison against a day: a read that has not answered yet.
    players.mockImplementation(() => new Promise(() => undefined));
    step((p) => p.pickSince('2026-10-05'));
    await flush();
    expect(page().failure).toBeNull();

    // Off again while it is still out: today's list is read again, and nothing has failed yet.
    players.mockClear();
    step((p) => p.clearCompare());
    await flush();

    expect(players).toHaveBeenCalledWith('YAHOO', '465.l.9', { since: null });
    expect(page().failure).toBeNull();
    expect(text(fixture.container)).not.toContain("Couldn't load the players");
  });

  it('hands the picker what answered the day, once a comparison is on', async () => {
    players.mockImplementation(() =>
      Promise.resolve({
        ...league(),
        since: { kind: 'NONE' },
        players: league().players.map((player) => ({ ...player, then: null })),
      }),
    );
    await render();

    step((p) => p.toggleCompare());

    expect(page().sinceLabel).toBe('no earlier projection');
    expect(page().sinceCaption).toEqual('No earlier projection to compare with yet.');
    expect(text(one('.compare-line .caption'))).toBe('No earlier projection to compare with yet.');
    // Sorted by the change, there is still no day to say it is against.
    step((p) => p.sortBy('delta'));
    expect(page().sort).toEqual({ key: 'delta', descending: true });
    expect(page().orderText).toBe('');
  });

  it('switches the comparison on with the day picked, and off with the day kept', async () => {
    await render();

    act(() => mocks.compareMenu.current!.onSinceChange!('2026-10-05'));
    await flush();

    expect(page().compare).toBe(true);
    expect(query(players.mock.lastCall!)).toEqual({ since: '2026-10-05' });

    act(() => mocks.compareMenu.current!.onCleared!());
    await flush();

    expect(page().compare).toBe(false);
    expect(page().since).toBe('2026-10-05');
    expect(query(players.mock.lastCall!)).toEqual({ since: null });
    expect(mocks.compareMenu.current?.since).toBe('2026-10-05');
  });

  it('keeps the comparison band on the list through a reload, and the room line off until it is back', async () => {
    await render();
    expect(page().listReady).toBe(true);
    expect(all('.room-box')).toHaveLength(1);

    // A read that never answers: the list is loading until the test ends.
    players.mockImplementation(() => new Promise<ScoutList>(() => undefined));
    step((p) => p.pickSince('2026-10-05'));
    await flush();

    expect(page().loading).toBe(true);
    expect(page().listReady).toBe(false);
    expect(all('.compare-line')).toHaveLength(1);
    expect(all('.room-box')).toHaveLength(0);
  });

  it('heads the gain column by the surname', () => {
    expect(surname('T.J. Hughes')).toBe('Hughes');
    expect(surname('Nathan MacKinnon')).toBe('MacKinnon');
    expect(surname('Mine 203')).toBe('203');
  });
});
