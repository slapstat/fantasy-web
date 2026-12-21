import { QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionResponse } from '../../../src/app/api/models/connection-response';
import type { DraftAnalysisResponse } from '../../../src/app/api/models/draft-analysis-response';
import type { LeaguesResponse } from '../../../src/app/api/models/leagues-response';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import { leagueChoice } from '../../leagues/league-choice';
import { renderAt } from '../../testing/render-at';

// Angular's draft-analysis.spec.ts, case for case. Angular's spec keeps the real league picker and
// stands in for the Yahoo service and `DraftAnalysisService`; this keeps the real picker and
// stands in for the Yahoo reads it makes and the one call the page makes.

const calls = vi.hoisted(() => ({
  yahooConnection: vi.fn<() => Promise<ConnectionResponse>>(),
  yahooLeagues: vi.fn<() => Promise<LeaguesResponse>>(),
  startYahooConnect: vi.fn(),
  yahooDraftAnalysis: vi.fn<(leagueKey: string) => Promise<DraftAnalysisResponse>>(),
}));

vi.mock('../../leagues/league-api', () => ({
  yahooConnection: calls.yahooConnection,
  yahooLeagues: calls.yahooLeagues,
  startYahooConnect: calls.startYahooConnect,
}));

vi.mock('./draft-analysis-api', async (original) => ({
  ...(await original<typeof import('./draft-analysis-api')>()),
  yahooDraftAnalysis: (leagueKey: string) => calls.yahooDraftAnalysis(leagueKey),
}));

const { default: DraftAnalysis } = await import('./draft-analysis');

const leagues: LeaguesResponse = {
  leagues: [
    { leagueKey: '465.l.1', name: 'Beer League', numTeams: 2 },
    { leagueKey: '465.l.2', name: 'Work League', numTeams: 2 },
  ],
};

const analysis: DraftAnalysisResponse = {
  status: 'FINISHED',
  auction: false,
  scoringType: 'points',
  preseason: true,
  modelVersion: 'preseason',
  premium: true,
  teams: [
    {
      id: 't2',
      name: 'Jocke',
      mine: false,
      picks: 2,
      valueAdded: 12.5,
      goodPicks: 1,
      badPicks: 0,
      grade: 'A',
    },
    {
      id: 't1',
      name: 'Mine',
      mine: true,
      picks: 2,
      valueAdded: -8,
      goodPicks: 0,
      badPicks: 1,
      grade: 'D',
    },
  ],
  picks: [
    {
      overall: 1,
      round: 1,
      teamId: 't1',
      playerId: 30,
      name: 'Reached Forward',
      club: 'TOR',
      positions: ['C'],
      aiRank: 30,
      positionRank: 'C12',
      value: 100,
      valueOverSlot: -40,
      grade: 'BIG_REACH',
      bestAvailable: {
        playerId: 1,
        name: 'Top Forward',
        positions: ['C'],
        aiRank: 1,
        positionRank: 'C1',
      },
    },
    {
      overall: 2,
      round: 1,
      teamId: 't2',
      playerId: 1,
      name: 'Top Forward',
      club: 'BOS',
      positions: ['C'],
      aiRank: 1,
      value: 140,
      valueOverSlot: 10,
      grade: 'GOOD',
    },
    {
      overall: 3,
      round: 2,
      teamId: 't2',
      playerId: 3,
      name: 'Third Forward',
      positions: ['LW'],
      aiRank: 3,
      value: 130,
      valueOverSlot: 0,
      grade: 'FAIR',
    },
    {
      overall: 4,
      round: 2,
      teamId: 't1',
      playerId: 2,
      name: 'Second Forward',
      positions: ['RW'],
      aiRank: 2,
      value: 135,
      valueOverSlot: 7,
      grade: 'STEAL',
    },
  ],
};

/** Lets the requests the page made land, and what they set off run: Angular's `whenStable`. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 3; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

describe('DraftAnalysisComponent', () => {
  let view: ReturnType<typeof renderAt>;

  const render = async () => {
    view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <DraftAnalysis />
      </QueryClientProvider>,
      '/draft-analysis',
    );
    await flush();
  };

  const choose = async (leagueKey: string) => {
    const select = view.container.querySelector<HTMLSelectElement>('.league-select')!;
    await userEvent.selectOptions(select, leagueKey);
    await flush();
  };

  const rows = (table: string): HTMLElement[] =>
    Array.from(view.container.querySelectorAll<HTMLElement>(`${table} tbody tr`));

  beforeEach(() => {
    localStorage.clear();
    leagueChoice.forget();
    calls.yahooDraftAnalysis.mockReset().mockResolvedValue(analysis);
    calls.yahooLeagues.mockReset().mockResolvedValue(leagues);
    calls.yahooConnection.mockReset().mockResolvedValue({ connected: true });
    calls.startYahooConnect
      .mockReset()
      .mockResolvedValue({ authorizeUrl: 'https://example.test/auth' });
  });

  it('reads nothing until a league is picked, then grades that league', async () => {
    await render();
    expect(calls.yahooDraftAnalysis).not.toHaveBeenCalled();

    await choose('465.l.2');

    expect(calls.yahooDraftAnalysis).toHaveBeenCalledWith('465.l.2');
    expect(view.container.querySelector('.analysis-league')!.textContent).toContain('Work League');
  });

  it('shows every pick with its grade and the best player still on the board', async () => {
    await render();
    await choose('465.l.1');

    const picks = rows('.picks-table');
    expect(picks).toHaveLength(4);
    expect(picks[0].textContent).toContain('1.01');
    expect(picks[0].textContent).toContain('Reached Forward');
    expect(picks[0].textContent).toContain('Big reach');
    expect(picks[0].textContent).toContain('Top Forward');
    expect(picks[0].textContent).toContain('-40.0');
    expect(picks[0].querySelector('.position-rank')?.textContent).toBe('C12');
    expect(picks[0].querySelector('.best-available')?.textContent).toContain('#1, C1');
    expect(picks[3].textContent).toContain('2.02');
    expect(picks[3].textContent).toContain('Steal');
  });

  it('narrows the picks to one team from its row in the team table', async () => {
    await render();
    await choose('465.l.1');

    const jocke = rows('.teams-table')[0];
    await userEvent.click(jocke.querySelector<HTMLButtonElement>('.show-picks')!);

    const picks = rows('.picks-table');
    expect(picks.map((row) => row.querySelector('.player-name')?.textContent)).toEqual([
      'Top Forward',
      'Third Forward',
    ]);
  });

  it('keeps only the reaches when asked', async () => {
    await render();
    await choose('465.l.1');

    const reaches = Array.from(
      view.container.querySelectorAll<HTMLButtonElement>('.grade-filter button'),
    ).find((button) => button.textContent?.trim() === 'Reaches')!;
    await userEvent.click(reaches);

    expect(rows('.picks-table')).toHaveLength(1);
  });

  it("marks the reader's own team", async () => {
    await render();
    await choose('465.l.1');

    expect(rows('.teams-table')[1].classList).toContain('mine');
    expect(rows('.picks-table')[0].classList).toContain('mine');
  });

  it('without Premium shows the picks and the teams, and offers the grades', async () => {
    calls.yahooDraftAnalysis.mockResolvedValue({
      ...analysis,
      premium: false,
      picks: analysis.picks.map(({ overall, round, teamId, playerId, name, positions }) => ({
        overall,
        round,
        teamId,
        playerId,
        name,
        positions,
      })),
    });
    await render();
    await choose('465.l.1');

    expect(rows('.picks-table')).toHaveLength(4);
    expect(view.container.querySelector('.picks-table thead')!.textContent).not.toContain('Grade');
    expect(view.container.querySelector('.grade-filter')).toBeNull();
    expect(view.container.querySelector('.analysis-locked')).not.toBeNull();
    expect(rows('.teams-table')[0].textContent).toContain('A');
  });

  it('says so when the league has not drafted', async () => {
    calls.yahooDraftAnalysis.mockResolvedValue({ ...analysis, status: 'PRE_DRAFT', picks: [] });
    await render();
    await choose('465.l.1');

    expect(view.container.textContent).toContain("This league hasn't drafted yet");
    expect(view.container.querySelector('.picks-table')).toBeNull();
  });

  it('says which line graded the picks where the preseason one is missing', async () => {
    calls.yahooDraftAnalysis.mockResolvedValue({ ...analysis, preseason: false });
    await render();
    await choose('465.l.1');

    expect(view.container.querySelector('.analysis-source')!.textContent).toContain(
      'current AI projection',
    );
  });

  it('shows a refusal in words the reader can act on', async () => {
    calls.yahooDraftAnalysis.mockRejectedValue(
      new HttpError(424, '/api/v1/draft-analysis/yahoo/465.l.1'),
    );
    await render();
    await choose('465.l.1');

    const errorState = view.container.querySelector('app-error-state')!;
    expect(errorState.querySelector('.state-title')!.textContent).toBe("Couldn't read that draft");
    expect(errorState.querySelector('.state-message')!.textContent).toContain(
      'Yahoo refused access',
    );
  });
});
