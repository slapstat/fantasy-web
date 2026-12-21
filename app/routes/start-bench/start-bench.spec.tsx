import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { PlannerMyTeamResponse } from '../../../src/app/api/models/planner-my-team-response';
import type { ScheduleStrengthResponse } from '../../../src/app/api/models/schedule-strength-response';
import type { ScoutMyTeamResponse } from '../../../src/app/api/models/scout-my-team-response';
import { START_BENCH_DAYS_AHEAD } from '../../../src/app/start-bench/start-bench-lineup';
import { createQueryClient } from '../../http/query-client';
import { type ChosenLeague, leagueChoice } from '../../leagues/league-choice';
import { renderAt } from '../../testing/render-at';

// Angular's start-bench.spec.ts, case for case. Angular's spec stands in for `Api.invoke`, the
// league services and the day (`PLANNER_TODAY`), keeps the real Yahoo league picker and mocks the
// league field (ng-mocks draws nothing for it); this stands in for the same calls, the same day
// (`hockeyNight`, which `PLANNER_TODAY` returns), and the field. What Angular's spec read off the
// component (`day()`, `rows()`, `date()`) is read off the page here.

const LEAGUE: ChosenLeague = { platform: 'YAHOO', leagueId: '465.l.9', name: 'The Gordie Howes' };
const TODAY = '2026-10-13';

const mocks = vi.hoisted(() => ({
  myTeam: vi.fn<(params: object) => Promise<PlannerMyTeamResponse>>(),
  restOfSeason: vi.fn<(params: object) => Promise<ScoutMyTeamResponse>>(),
  teams: vi.fn<(params: { start: string; end: string }) => Promise<ScheduleStrengthResponse>>(),
  settings: vi.fn<(leagueId: string) => Promise<LeagueProjectionSettingsResponse>>(),
}));

vi.mock('./start-bench-api', async (original) => ({
  ...(await original<typeof import('./start-bench-api')>()),
  startBenchMyTeam: (params: object) => mocks.myTeam(params),
  startBenchRestOfSeason: (params: object) => mocks.restOfSeason(params),
  streamerPlannerTeams: (params: { start: string; end: string }) => mocks.teams(params),
}));

vi.mock('../../leagues/league-api', () => ({
  yahooLeagueSettings: (leagueId: string) => mocks.settings(leagueId),
  espnLeagueSettings: (leagueId: string) => mocks.settings(leagueId),
  yahooConnection: () => Promise.resolve({ connected: true }),
  // Two, so that neither is picked for the reader: only a remembered league is read.
  yahooLeagues: () =>
    Promise.resolve({
      leagues: [
        { leagueKey: '465.l.9', name: 'The Gordie Howes' },
        { leagueKey: '465.l.2', name: 'Work League' },
      ],
    }),
  startYahooConnect: vi.fn(),
}));

vi.mock('../../shared/league-field/league-field', () => ({
  LeagueField: () => <app-league-field />,
}));

vi.mock('../../../src/app/streamer-planner/planner-schedule', async (original) => ({
  ...(await original<typeof import('../../../src/app/streamer-planner/planner-schedule')>()),
  hockeyNight: () => TODAY,
}));

const { default: StartBench } = await import('./start-bench');

const SETTINGS: LeagueProjectionSettingsResponse = {
  leagueName: 'The Gordie Howes',
  scoringType: 'points',
  statWeights: { goals: 3, assists: 2 },
  activeScoringColumns: ['goals', 'assists'],
  activeUtilityColumns: ['gp'],
  // One centre seat and nothing else, so two centres with a game are one too many.
  rosterSlots: { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, g: 0, util: 0, bn: 3 },
  leagueSize: 12,
  unsupportedRosterCodes: [],
  unsupportedStats: [],
};

/** In the lineup a centre the model rates below the one on the bench, and a third with no game. */
function team(): PlannerMyTeamResponse {
  const centre = (playerId: string, slot: string, teamAbbrev: string) => ({
    playerId,
    name: `Centre ${playerId}`,
    teamAbbrev,
    type: 'skater',
    positions: ['C'],
    slot,
    out: false,
  });
  return {
    found: true,
    teamName: 'Slapshots',
    players: [centre('1', 'C', 'EDM'), centre('2', 'BN', 'TOR'), centre('3', 'BN', 'BOS')],
    lines: [
      {
        playerId: '1',
        clubGames: 1,
        expectedGames: 1,
        stats: { goals: 0.2, assists: 0.3 },
        nights: [],
      },
      {
        playerId: '2',
        clubGames: 1,
        expectedGames: 1,
        stats: { goals: 0.5, assists: 0.6 },
        nights: [],
      },
      {
        playerId: '3',
        clubGames: 0,
        expectedGames: 0,
        stats: { goals: 0, assists: 0 },
        nights: [],
      },
    ],
  };
}

function schedule(date: string): ScheduleStrengthResponse {
  const game = (opponent: string, home: boolean) => ({
    backToBack: false,
    date,
    goalieWorth: 1,
    home,
    offNight: false,
    opponent,
    opponentGoalsAgainst: 3,
    opponentGoalsFor: 3,
    plusMinusPerMinute: 0,
    skaterWorth: 1,
    statWorth: {},
  });
  const club = (abbrev: string, games: ReturnType<typeof game>[]) => ({
    backToBacks: 0,
    games: games.length,
    goalieRank: 1,
    goalieScore: 1,
    homeGames: 0,
    offNightGames: 0,
    schedule: games,
    skaterRank: 1,
    skaterScore: 1,
    team: abbrev,
  });
  return {
    start: date,
    end: date,
    nights: [],
    offNightMaxGames: 5,
    teams: [club('EDM', [game('CGY', true)]), club('TOR', [game('MTL', false)]), club('BOS', [])],
  };
}

/** Lets the requests the page made land, and what they set off run. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 6; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

describe('StartBenchComponent', () => {
  let chosen: ChosenLeague | null;
  let myTeam: PlannerMyTeamResponse;

  beforeEach(() => {
    chosen = LEAGUE;
    myTeam = team();
    mocks.myTeam.mockReset().mockImplementation(() => Promise.resolve(myTeam));
    mocks.restOfSeason.mockReset().mockResolvedValue({ found: false, players: [] });
    mocks.teams.mockReset().mockImplementation((params) => Promise.resolve(schedule(params.start)));
    mocks.settings.mockReset().mockResolvedValue(SETTINGS);
  });

  async function render() {
    if (chosen) {
      leagueChoice.choose(chosen);
    } else {
      leagueChoice.forget();
    }
    const view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <StartBench />
      </QueryClientProvider>,
      '/start-bench',
    );
    await flush();
    return view;
  }

  /** The page's text as ng-mocks' `formatText` gives it: whitespace run together. */
  const textOf = (view: { container: HTMLElement }) =>
    (view.container.textContent ?? '').replace(/\s+/g, ' ');

  const namesIn = (view: { container: HTMLElement }, rows: string) =>
    Array.from(view.container.querySelectorAll(`${rows} .player-name`)).map(
      (name) => name.textContent,
    );

  it('asks for a league before reading anything', async () => {
    chosen = null;
    const view = await render();

    expect(textOf(view)).toContain('Select a league above');
    expect(mocks.myTeam).not.toHaveBeenCalled();
    expect(mocks.restOfSeason).not.toHaveBeenCalled();
    expect(mocks.teams).not.toHaveBeenCalled();
  });

  it("opens on today's games and reads the lineup as set for today", async () => {
    const view = await render();

    expect(mocks.myTeam).toHaveBeenCalledWith({
      platform: 'YAHOO',
      leagueId: '465.l.9',
      date: TODAY,
    });
    expect(mocks.teams).toHaveBeenCalledWith({ start: TODAY, end: TODAY });
    expect(textOf(view)).toContain('Today,');
  });

  it('starts the centre the model rates higher and benches the other', async () => {
    const view = await render();

    expect(namesIn(view, '.row--start')).toEqual(['Centre 2']);
    expect(namesIn(view, '.row--bench')).toEqual(['Centre 1']);
    // 0.5 goals at 3 and 0.6 assists at 2 in for 0.2 and 0.3: 2.7 against 1.2.
    expect(view.container.querySelector('.gain')?.textContent).toBe(
      '+1.5 projected fantasy points',
    );
    const text = textOf(view);
    expect(text).toContain('Start Centre 2.');
    expect(text).toContain('Bench Centre 1.');
    expect(text).toContain('@ MTL');
    expect(text).toContain('No game');
  });

  it('lists the lineup as it stands now: the starter first, then the bench', async () => {
    const view = await render();

    expect(namesIn(view, 'tbody tr')).toEqual(['Centre 1', 'Centre 2', 'Centre 3']);
  });

  it('says so when the lineup is already the best one', async () => {
    myTeam = {
      ...team(),
      players: team().players.map((player) => ({
        ...player,
        slot: player.playerId === '2' ? 'C' : 'BN',
      })),
    };
    const view = await render();

    expect(textOf(view)).toContain('already the best one');
  });

  it('steps to the next day and reads that day’s lineup, never before today', async () => {
    const view = await render();
    const label = () => view.container.querySelector('.day-label')?.textContent;

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Previous day' }).disabled).toBe(
      true,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await flush();

    expect(mocks.myTeam).toHaveBeenCalledWith({
      platform: 'YAHOO',
      leagueId: '465.l.9',
      date: '2026-10-14',
    });
    expect(screen.getByRole('button', { name: 'Today' }).textContent).toContain('Today');
    const field = screen.getByLabelText<HTMLInputElement>('Pick a day');
    fireEvent.change(field, { target: { value: '2026-01-01' } });
    expect(label()).toMatch(/^Today, /);
    fireEvent.change(field, { target: { value: '2027-12-31' } });
    expect(field.value).toBe('2026-11-12');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next day' }).disabled).toBe(true);
    expect(START_BENCH_DAYS_AHEAD).toBe(30);
    expect(field.max).toBe('2026-11-12');
  });

  it('activates a centre cleared to come off injured reserve when he is the better start', async () => {
    const base = team();
    myTeam = {
      ...base,
      players: base.players.map((player) =>
        player.playerId === '2'
          ? { ...player, slot: 'IR+', out: true, injuryStatus: undefined }
          : player,
      ),
    };
    const view = await render();

    const text = textOf(view);
    expect(text).toContain('Activate Centre 2 from injured reserve first.');
    expect(text).toContain('Expected back');
    expect(text).toContain('That takes a roster spot');
  });

  it('never activates a player the platform still names an injury for, whatever the model says', async () => {
    const base = team();
    myTeam = {
      ...base,
      players: base.players.map((player) =>
        player.playerId === '2' ? { ...player, slot: 'IR', out: true, injuryStatus: 'O' } : player,
      ),
    };
    const view = await render();

    const text = textOf(view);
    expect(text).not.toContain('Activate');
    expect(text).not.toContain('Expected back');
  });

  it('names a goalie his club has confirmed rather than give a bare chance', async () => {
    const base = team();
    myTeam = {
      ...base,
      players: [
        ...base.players,
        {
          playerId: '9',
          name: 'Tonight Starter',
          teamAbbrev: 'EDM',
          type: 'goalie',
          positions: ['G'],
          slot: 'BN',
          out: false,
        },
      ],
      lines: [
        ...base.lines,
        {
          playerId: '9',
          clubGames: 1,
          expectedGames: 1,
          stats: { w: 0.6 },
          nights: [{ date: TODAY, share: 1, starter: 'confirmed' }],
        },
      ],
    };
    const view = await render();

    expect(textOf(view)).toContain('Confirmed starter');
  });

  // React's own: Angular's resource has no error once its params change, so going back to a day
  // that failed reads it again. TanStack's error is held through a retry (`useHeldError`), and let
  // go once another day is asked for, not only once that day has answered.
  it('reads a failed day again, rather than show its old failure, on a return while another day is out', async () => {
    mocks.myTeam.mockImplementation(() => Promise.reject(new Error('502')));
    const view = await render();
    expect(textOf(view)).toContain("Couldn't load your lineup");

    // The next day: a read that has not answered yet.
    mocks.myTeam.mockImplementation(() => new Promise<PlannerMyTeamResponse>(() => undefined));
    await userEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await flush();
    expect(textOf(view)).not.toContain("Couldn't load your lineup");

    // Back to today while it is still out: today is read again, and nothing has failed yet.
    mocks.myTeam.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await flush();

    expect(mocks.myTeam).toHaveBeenCalledWith({
      platform: 'YAHOO',
      leagueId: '465.l.9',
      date: TODAY,
    });
    expect(textOf(view)).not.toContain("Couldn't load your lineup");
  });

  it('says so when the league holds no team of the user’s', async () => {
    myTeam = { found: false, players: [], lines: [] };
    const view = await render();

    expect(textOf(view)).toContain('You have no team in this league');
  });
});
