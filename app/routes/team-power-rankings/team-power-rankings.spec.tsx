import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionResponse } from '../../../src/app/api/models/connection-response';
import type { LeagueSummaryResponse } from '../../../src/app/api/models/league-summary-response';
import type { LeaguesResponse } from '../../../src/app/api/models/leagues-response';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { RestOfSeasonStatusResponse } from '../../../src/app/api/models/rest-of-season-status-response';
import type { RankBy } from '../../../src/app/team-power-rankings/rank-by';
import { environment } from '../../../src/environments/environment';
import { features } from '../../app-services';
import { NO_FEATURES } from '../../features/features';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import { leagueChoice } from '../../leagues/league-choice';
import type { LeagueProjectionTableProps } from '../../shared/league-projection-table/league-projection-table';
import type {
  EspnLeagueSyncProps,
  EspnSyncResult,
} from '../../shared/league-sync/espn-league-sync';
import { renderAt } from '../../testing/render-at';

// Angular's team-power-rankings.spec.ts, case for case. Angular's spec stands in for the services
// the page reads through and mocks its children but the platform tabs; this stands in for the
// page's calls, the picker's Yahoo calls, the ESPN card and the league table, and reads what
// Angular's cases read off the component in what the page draws.

const calls = vi.hoisted(() => ({
  yahooLeague: vi.fn<(key: string, rankBy: RankBy) => Promise<LeagueSummaryResponse>>(),
  espnLeague: vi.fn<(id: string, rankBy: RankBy) => Promise<LeagueSummaryResponse>>(),
  draft: vi.fn<(id: string, rankBy: RankBy) => Promise<LeagueSummaryResponse>>(),
  listAll: vi.fn<() => Promise<ProjectionSummaryResponse[]>>(),
  seasonStatus: vi.fn<() => Promise<RestOfSeasonStatusResponse>>(),
  myLeagues: vi.fn<() => Promise<LeaguesResponse>>(),
  connectionStatus: vi.fn<() => Promise<ConnectionResponse>>(),
  /** What the league table was last given, as Angular's spec reads the page's own values. */
  table: null as LeagueProjectionTableProps | null,
  /** What the ESPN card was last given: its league, and where it hands a read league over. */
  espnCard: null as EspnLeagueSyncProps | null,
}));

vi.mock('./team-power-rankings-api', async (original) => ({
  ...(await original<typeof import('./team-power-rankings-api')>()),
  yahooLeagueSummary: (key: string, rankBy: RankBy) => calls.yahooLeague(key, rankBy),
  espnLeagueSummary: (id: string, rankBy: RankBy) => calls.espnLeague(id, rankBy),
  draftLeagueSummary: (id: string, rankBy: RankBy) => calls.draft(id, rankBy),
  listAllProjections: () => calls.listAll(),
  restOfSeasonStatus: () => calls.seasonStatus(),
}));

vi.mock('../../leagues/league-api', async (original) => ({
  ...(await original<typeof import('../../leagues/league-api')>()),
  yahooConnection: () => calls.connectionStatus(),
  yahooLeagues: () => calls.myLeagues(),
  startYahooConnect: () => Promise.resolve({ authorizeUrl: 'https://example.test/auth' }),
}));

vi.mock('../../shared/league-sync/espn-league-sync', () => ({
  EspnLeagueSync: (props: EspnLeagueSyncProps) => {
    calls.espnCard = props;
    return <app-espn-league-sync />;
  },
}));

vi.mock('../../shared/league-projection-table/league-projection-table', () => ({
  LeagueProjectionTable: (props: LeagueProjectionTableProps) => {
    calls.table = props;
    return <app-league-projection-table />;
  },
}));

const { default: TeamPowerRankings } = await import('./team-power-rankings');

const leagues: LeaguesResponse = {
  leagues: [
    { leagueKey: '465.l.1', name: 'Beer League', numTeams: 12 },
    { leagueKey: '465.l.2', name: 'Work League', numTeams: 10 },
  ],
};

const summary: LeagueSummaryResponse = {
  source: 'model',
  premium: false,
  scoringType: 'points',
  status: 'FINISHED',
  picks: 24,
  unprojectedPlayers: 0,
  inSeason: false,
  categoryKeys: ['goals'],
  positionKeys: ['C', 'BN'],
  teams: [
    {
      teamId: 't1',
      name: 'Mine',
      mine: true,
      total: 90,
      values: { goals: 90, C: 90, BN: 0 },
      fullTotal: 90,
      fullValues: { goals: 90 },
    },
    {
      teamId: 't2',
      name: 'Theirs',
      mine: false,
      total: 70,
      values: { goals: 70, C: 70, BN: 0 },
      fullTotal: 70,
      fullValues: { goals: 70 },
    },
  ],
};

const boardSummary = (id: string, name: string, following: boolean): ProjectionSummaryResponse => ({
  id,
  name,
  kind: following ? 'imported' : 'projection',
  season: '20262027',
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-01T00:00:00Z',
  draftStatus: 'none',
  autoNamed: false,
  origin: following ? { shareToken: 'tok', authorUsername: 'someone' } : undefined,
});

const boards = [boardSummary('b1', 'My board', false), boardSummary('b2', 'Their board', true)];

const draftSummary = (
  id: string,
  name: string,
  from: Partial<ProjectionSummaryResponse>,
  draftStatus: ProjectionSummaryResponse['draftStatus'] = 'finished',
): ProjectionSummaryResponse => ({
  ...boardSummary(id, name, false),
  kind: 'draft',
  draftStatus,
  ...from,
});

/** A mock drafted off one of the user's boards, one off the AI preset, and one still going. */
const drafts = [
  draftSummary('d1', 'Mock #1', { sourceProjectionId: 'b1' }),
  draftSummary('d2', 'Mock #2', { preset: 'model' }),
  draftSummary('d3', 'Mock #3', {}, 'in_progress'),
];

/** A read that never answers, for what the page shows while it waits. */
const never = <T,>() => new Promise<T>(() => undefined);

type View = ReturnType<typeof renderAt>;

/** Lets the requests the page made land, and what they set off run. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 6; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

describe('TeamPowerRankingsComponent', () => {
  /** Whether the BFF serves the AI projection, and whether it has said what it serves. */
  let aiProjection = true;
  let settled = true;
  /** The `?draft=` the page was opened with, as a finished draft's link carries it. */
  let linkedDraft: string | null = null;
  const originalSharedNotice = environment.sharedNoticeEnabled;
  const originalEspnLeagues = environment.espnLeaguesEnabled;

  const render = async (): Promise<View> => {
    features.snapshot.set({ settled, flags: { ...NO_FEATURES, aiProjection } });
    const view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <TeamPowerRankings />
      </QueryClientProvider>,
      linkedDraft ? `/team-power-rankings?draft=${linkedDraft}` : '/team-power-rankings',
    );
    await flush();
    return view;
  };

  const element = <E extends Element = HTMLElement>(view: View, selector: string) =>
    view.container.querySelector<E>(selector);

  /** Picking a league in the dropdown, as a reader would. There is nothing else to press. */
  const choose = async (view: View, value: string) => {
    fireEvent.change(element<HTMLSelectElement>(view, '.league-select')!, { target: { value } });
    await flush();
  };

  /** The league whose rankings stand under the cards, by its heading. */
  const leagueName = (view: View) => element(view, '.rankings-league')?.textContent?.trim();

  const groups = (view: View) =>
    Array.from(view.container.querySelectorAll('.league-select optgroup')).map((group) =>
      group.getAttribute('label'),
    );

  const rankBySelect = (view: View) => element<HTMLSelectElement>(view, '.rank-by-select')!;

  const optionNames = (select: HTMLSelectElement) =>
    Array.from(select.options).map((option) => option.textContent?.trim());

  beforeEach(() => {
    localStorage.clear();
    leagueChoice.forget();
    calls.table = null;
    calls.espnCard = null;
    calls.yahooLeague.mockReset().mockResolvedValue(summary);
    calls.myLeagues.mockReset().mockResolvedValue(leagues);
    calls.connectionStatus.mockReset().mockResolvedValue({ connected: true });
    aiProjection = true;
    settled = true;
    calls.seasonStatus.mockReset().mockResolvedValue({ available: false });
    calls.draft.mockReset().mockResolvedValue(summary);
    calls.espnLeague.mockReset().mockResolvedValue(summary);
    environment.espnLeaguesEnabled = true;
    calls.listAll.mockReset().mockResolvedValue([...boards, ...drafts]);
    linkedDraft = null;
  });

  afterEach(() => {
    environment.sharedNoticeEnabled = originalSharedNotice;
    environment.espnLeaguesEnabled = originalEspnLeagues;
    features.snapshot.set({ settled: false, flags: NO_FEATURES });
  });

  /**
   * A dropdown of the account's leagues and no button: picking one reads it. With several to
   * choose from none is picked for the reader, so nothing is read until they do.
   */
  it('offers the leagues on the account in a dropdown and reads the one picked', async () => {
    const view = await render();

    expect(
      view.container.querySelectorAll('.league-select optgroup[label="Yahoo"] option'),
    ).toHaveLength(2);
    expect(element<HTMLSelectElement>(view, '.league-select')!.value).toEqual('');
    expect(calls.yahooLeague).not.toHaveBeenCalled();
    expect(element(view, '.rankings-note')?.textContent).toContain('Select a league');
    expect(element(view, '.league-card .btn')).toBeNull();

    await choose(view, '465.l.1');

    expect(calls.yahooLeague).toHaveBeenCalledWith('465.l.1', 'model');
    expect(leagueName(view)).toEqual('Beer League');
    expect(calls.table?.data.teams).toHaveLength(2);
    expect(calls.table?.scoreHeading).toEqual('Total Points');
  });

  /** The dropdown stays: a second league is picked from it, not from a trip back to a list. */
  it('reads another league without leaving the one on screen', async () => {
    const view = await render();
    await choose(view, '465.l.1');

    await choose(view, '465.l.2');

    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.2', 'model');
    expect(leagueName(view)).toEqual('Work League');
  });

  /** One league is not a choice, so the page opens on its rankings. */
  it('reads the only league on the account without being asked', async () => {
    calls.myLeagues.mockResolvedValue({ leagues: [leagues.leagues[0]] });
    const view = await render();

    expect(calls.yahooLeague).toHaveBeenCalledWith('465.l.1', 'model');
    expect(leagueName(view)).toEqual('Beer League');
  });

  /**
   * A mock draft's picks are nowhere but here, so the user's finished drafts are leagues to pick
   * too, and a picked one is ranked by what it was played against.
   */
  it('offers the finished drafts beside the leagues, each ranked by its own projection', async () => {
    const view = await render();

    expect(groups(view)).toEqual(['Yahoo', 'My Drafts']);
    const draftOptions = view.container.querySelectorAll<HTMLOptionElement>(
      '.league-select optgroup[label="My Drafts"] option',
    );
    expect(Array.from(draftOptions).map((option) => option.value)).toEqual([
      'draft:d1',
      'draft:d2',
    ]);

    await choose(view, 'draft:d1');

    expect(calls.draft).toHaveBeenLastCalledWith('d1', 'board:b1');
    expect(calls.yahooLeague).not.toHaveBeenCalled();
    expect(leagueName(view)).toEqual('Mock #1');
    expect(rankBySelect(view).value).toEqual('board:b1');

    await choose(view, 'draft:d2');

    expect(calls.draft).toHaveBeenLastCalledWith('d2', 'model');
  });

  /** Back to a Yahoo league reads the league, ranked by whatever the second dropdown says. */
  it('reads a Yahoo league again after a draft', async () => {
    const view = await render();
    await choose(view, 'draft:d1');

    await choose(view, '465.l.1');

    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'board:b1');
    expect(element<HTMLSelectElement>(view, '.league-select')!.value).toEqual('465.l.1');
    expect(leagueName(view)).toEqual('Beer League');
  });

  /**
   * The board's button: the draft is read, and read once, by the projection it was played
   * against — not by the default first and then again.
   */
  it('opens on the draft a link names, ranked by its own projection', async () => {
    linkedDraft = 'd1';
    const view = await render();

    expect(calls.draft).toHaveBeenCalledTimes(1);
    expect(calls.draft).toHaveBeenCalledWith('d1', 'board:b1');
    expect(leagueName(view)).toEqual('Mock #1');
    expect(element<HTMLSelectElement>(view, '.league-select')!.value).toEqual('draft:d1');
  });

  /**
   * A draft that followed a Yahoo league sits beside that league in the dropdown, and its board's
   * link opens on the draft — not on the league, even on an account whose only league it is and
   * which would otherwise open on it.
   */
  it('opens a followed draft on the draft, not on its league', async () => {
    calls.myLeagues.mockResolvedValue({ leagues: [leagues.leagues[1]] });
    linkedDraft = 'd2';
    calls.listAll.mockResolvedValue([
      ...boards,
      draftSummary('d2', 'Mock #2', { preset: 'last_season' }),
    ]);
    const view = await render();

    expect(calls.draft).toHaveBeenCalledTimes(1);
    expect(calls.draft).toHaveBeenCalledWith('d2', 'last_season');
    expect(calls.yahooLeague).not.toHaveBeenCalled();
    expect(leagueName(view)).toEqual('Mock #2');
    expect(element<HTMLSelectElement>(view, '.league-select')!.value).toEqual('draft:d2');
  });

  /** The drafts need no Yahoo account, so they are offered beside the button that connects one. */
  it('offers the drafts to an account with no Yahoo behind it', async () => {
    calls.connectionStatus.mockResolvedValue({ connected: false });
    const view = await render();

    expect(element(view, '.league-card .btn')?.textContent).toContain('Connect Yahoo account');
    expect(groups(view)).toEqual(['My Drafts']);
    expect(element(view, '#rank-by-label')).not.toBeNull();

    await choose(view, 'draft:d2');

    expect(calls.draft).toHaveBeenLastCalledWith('d2', 'model');
  });

  /**
   * Mid-season the model's totals cover the games left, and the option itself says so, named
   * from the BFF's season status before any league is chosen: never from the ranking's answer.
   */
  it('names the rest of the season in the AI projection option once it is under way', async () => {
    calls.seasonStatus.mockResolvedValue({ available: true });
    const view = await render();

    expect(optionNames(rankBySelect(view))).toEqual([
      'AI Projection (Rest of Season)',
      'Last Season',
    ]);
    expect(calls.yahooLeague).not.toHaveBeenCalled();
    expect(element(view, '.rank-by-choice p')).toBeNull();
  });

  /** Until the season status is in, the option cannot be named, so no Rank by is shown. */
  it('offers no Rank by until the BFF has said whether a season is under way', async () => {
    calls.seasonStatus.mockReturnValue(never());
    const view = await render();
    await choose(view, '465.l.1');

    expect(element(view, '#rank-by-label')).toBeNull();
    expect(calls.yahooLeague).not.toHaveBeenCalled();
  });

  /** Before the first game the totals are a whole season's, so there is nothing to explain. */
  it('says nothing about the rest of the season before it starts', async () => {
    calls.yahooLeague.mockResolvedValue({ ...summary, inSeason: true });
    const view = await render();
    await choose(view, '465.l.1');

    expect(element(view, 'app-league-projection-table')).not.toBeNull();
    expect(rankBySelect(view).options[0].textContent?.trim()).toEqual('AI Projection');
  });

  /**
   * Until the BFF says whether it serves the model the default is not known. Reading by last
   * season and then by the model would show Rank by changing its own mind and read twice.
   */
  it('reads nothing and offers no Rank by until the features are in', async () => {
    settled = false;
    aiProjection = false;
    const view = await render();
    await choose(view, '465.l.1');

    expect(calls.yahooLeague).not.toHaveBeenCalled();
    expect(element(view, '#rank-by-label')).toBeNull();
    expect(element(view, 'app-league-projection-table')).toBeNull();
  });

  /** The league's name is known before its rankings are, so it stands over the spinner. */
  it('names the league over the loading indicator', async () => {
    calls.yahooLeague.mockReturnValue(never());
    const view = await render();
    await choose(view, '465.l.1');

    expect(element(view, 'app-loading-indicator')).not.toBeNull();
    expect(element(view, '.rankings-league')?.textContent).toContain('Beer League');
  });

  /** Back to the placeholder is back to nothing on screen, not the last league left standing. */
  it('clears the rankings when the league is unpicked', async () => {
    const view = await render();
    await choose(view, '465.l.1');

    await choose(view, '');

    expect(element(view, '.rankings-league')).toBeNull();
    expect(element(view, 'app-league-projection-table')).toBeNull();
  });

  /** An account with no Yahoo behind it gets the connect button, not a dead dropdown. */
  it('offers to connect Yahoo where the account is not connected', async () => {
    calls.connectionStatus.mockResolvedValue({ connected: false });
    calls.listAll.mockResolvedValue(boards);
    const view = await render();

    expect(calls.myLeagues).not.toHaveBeenCalled();
    expect(element(view, '.picker-select')).toBeNull();
    expect(element(view, '.league-card .btn')?.textContent).toContain('Connect Yahoo account');
  });

  /** The players behind every total are everyone's: no padlock, even where Premium is sold. */
  it('shows the totals with nothing locked behind them', async () => {
    const view = await render();
    await choose(view, '465.l.1');

    expect(calls.table?.data.teams[0].total).toEqual(90);
    expect(view.container.textContent).not.toContain('Premium');
  });

  it('says a league has not drafted yet rather than showing every team at nothing', async () => {
    calls.yahooLeague.mockResolvedValue({ ...summary, picks: 0, status: 'PRE_DRAFT' as const });
    const view = await render();
    await choose(view, '465.l.1');

    expect(element(view, 'app-league-projection-table')).toBeNull();
    expect(element(view, '.rankings-error')?.textContent).toContain("hasn't drafted yet");
  });

  // Same sentence, same role, whichever side of the switch the build is on.
  it('says a league has not drafted yet through the shared notice when that is switched on', async () => {
    environment.sharedNoticeEnabled = true;
    calls.yahooLeague.mockResolvedValue({ ...summary, picks: 0, status: 'PRE_DRAFT' as const });
    const view = await render();
    await choose(view, '465.l.1');

    const notice = element(view, 'app-notice');
    expect(notice?.textContent).toContain("hasn't drafted yet");
    expect(notice?.getAttribute('role')).toEqual('alert');
    expect(element(view, '.rankings-error')).toBeNull();
  });

  /** What the error state says, and whether it offers to try again. */
  const failure = (view: View) => ({
    message: element(view, 'app-error-state .state-message')?.textContent ?? '',
    retryable: Array.from(view.container.querySelectorAll('app-error-state button')).some(
      (button) => button.textContent?.includes('Try again'),
    ),
  });

  it('tells a reader what to do about a refusal from Yahoo', async () => {
    calls.yahooLeague.mockRejectedValue(new HttpError(424, '/api/v1/league-summaries/yahoo/x'));
    const view = await render();
    await choose(view, '465.l.1');

    expect(failure(view).message).toContain('Yahoo refused');
    expect(failure(view).retryable).toBe(true);
  });

  /**
   * A refusal from our own configuration used to read as "check your connection", which is the
   * one place the fault could not be. It is ours, and trying again says the same thing.
   */
  it('owns a refusal the reader cannot act on, and drops the button', async () => {
    calls.yahooLeague.mockRejectedValue(new HttpError(403, '/api/v1/league-summaries/yahoo/x'));
    const view = await render();
    await choose(view, '465.l.1');

    expect(failure(view).message).toContain('technical problems');
    expect(failure(view).retryable).toBe(false);
  });

  /** The names of the three kinds, each with how many the reader has of it. */
  const kinds = (view: View) =>
    Array.from(view.container.querySelectorAll('.kind')).map((kind) =>
      Array.from(kind.querySelectorAll('span'))
        .map((part) => part.textContent?.trim())
        .join(' '),
    );

  /** The kind that is open, by its name. */
  const openedKind = (view: View) =>
    element(view, '.kind[aria-pressed="true"] .kind-name')?.textContent?.trim();

  /** Pressing one of the kinds, as a reader would. */
  const openKind = async (view: View, name: string) => {
    const kind = Array.from(view.container.querySelectorAll<HTMLButtonElement>('.kind')).find(
      (button) => button.textContent?.includes(name),
    );
    kind?.click();
    await flush();
  };

  /** Whose numbers first, then which: ours open by default, the other two counted beside it. */
  it('offers the model and last season under SlapStat, with the other kinds counted', async () => {
    const view = await render();

    expect(kinds(view)).toEqual(['SlapStat', 'My Projections 1', 'Following 1']);
    expect(openedKind(view)).toEqual('SlapStat');
    const select = rankBySelect(view);
    expect(optionNames(select)).toEqual(['AI Projection', 'Last Season']);
    expect(select.value).toEqual('model');
    // Whose and which are one field: both controls under the one name, and no second label.
    const field = element(view, '.rank-by-field')!;
    expect(field.querySelector('.segmented')).not.toBeNull();
    expect(field.querySelector('.rank-by-select')).not.toBeNull();
    const labels = Array.from(field.querySelectorAll('.picker-label')).map((label) =>
      label.textContent?.trim(),
    );
    expect(labels).toEqual(['Rank by']);
  });

  /** There is no button after the kind, so opening one with a board in it ranks by that board. */
  it('ranks by the first board of a kind as soon as it is opened', async () => {
    const view = await render();
    await choose(view, '465.l.1');

    await openKind(view, 'Following');

    expect(openedKind(view)).toEqual('Following');
    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'board:b2');
    const select = rankBySelect(view);
    expect(optionNames(select)).toEqual(['Their board']);
    expect(select.value).toEqual('board:b2');

    await openKind(view, 'SlapStat');

    expect(openedKind(view)).toEqual('SlapStat');
    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'model');
  });

  /** A draft played against the reader's own board opens My Projections with that board. */
  it('opens the kind a draft was played against', async () => {
    const view = await render();
    await choose(view, 'draft:d1');

    expect(rankBySelect(view).value).toEqual('board:b1');
    expect(openedKind(view)).toEqual('My Projections');
  });

  it('ranks by last season by default where the AI projection is not served', async () => {
    aiProjection = false;
    const view = await render();
    await choose(view, '465.l.1');

    const select = rankBySelect(view);
    expect(select.value).toEqual('last_season');
    expect(calls.yahooLeague).toHaveBeenCalledWith('465.l.1', 'last_season');
    expect(Array.from(select.options).map((option) => option.value)).not.toContain('model');
  });

  /** Comparing one league under two projections is the point: no second button press. */
  it('re-reads the league on screen when another projection is chosen', async () => {
    calls.listAll.mockResolvedValue([
      ...boards,
      boardSummary('b3', 'Second board', false),
      ...drafts,
    ]);
    const view = await render();
    await choose(view, '465.l.1');
    calls.yahooLeague.mockResolvedValue({
      ...summary,
      source: 'projection' as const,
      projectionId: 'b1',
      premium: true,
    });

    await openKind(view, 'My Projections');
    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'board:b1');

    fireEvent.change(rankBySelect(view), { target: { value: 'board:b3' } });
    await flush();

    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'board:b3');
  });

  it("says how many of the league's players a board leaves out", async () => {
    calls.yahooLeague.mockResolvedValue({
      ...summary,
      source: 'projection' as const,
      projectionId: 'b1',
      unprojectedPlayers: 3,
    });
    const view = await render();
    await choose(view, '465.l.1');

    expect(element(view, '.rankings-gap')?.textContent).toContain(
      "3 players on this league's teams aren't",
    );
  });

  it('keeps our own projections on offer when the boards cannot be listed', async () => {
    calls.listAll.mockRejectedValue(new HttpError(500, '/api/v1/projections'));
    const view = await render();

    expect(element(view, '.picker-card [role="status"]')?.textContent).toContain(
      "Couldn't load your projections.",
    );
    expect(element(view, '.segmented')).toBeNull();
    // With no kinds to pick from, the dropdown stands alone under the same name.
    expect(element(view, '#rank-by-label')?.textContent?.trim()).toEqual('Rank by');
    expect(element(view, '.rank-by-field .rank-by-select')).not.toBeNull();
    expect(rankBySelect(view).options).toHaveLength(2);
    // A failed list says nothing about what the user has, so no invitation to make a first one.
    expect(element(view, '.kind-empty')).toBeNull();
  });

  /**
   * The kind stays on offer with nothing in it, counted as 0, so the reader learns their own
   * numbers count; opened, it says where a first one is made, with the link, and ranks nothing.
   */
  it('offers to make a first projection when My Projections is opened empty', async () => {
    calls.listAll.mockResolvedValue([boards[1], ...drafts]);
    const view = await render();
    await choose(view, '465.l.1');

    expect(kinds(view)).toEqual(['SlapStat', 'My Projections 0', 'Following 1']);

    await openKind(view, 'My Projections');

    expect(openedKind(view)).toEqual('My Projections');
    expect(element(view, '.rank-by-select')).toBeNull();
    const empty = element(view, '.kind-empty')!;
    expect(empty.textContent?.replace(/\s+/g, ' ')).toContain('No projections yet. Create one');
    expect(element(view, '.kind-empty a')?.getAttribute('href')).toEqual('/projections/new');
    // Nothing in the kind ranks the league, so what ranked it goes on doing so.
    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'model');

    await openKind(view, 'SlapStat');
    expect(element(view, '.kind-empty')).toBeNull();
  });

  it('says so when Following is opened with nothing followed', async () => {
    calls.listAll.mockResolvedValue([boards[0], ...drafts]);
    const view = await render();

    await openKind(view, 'Following');

    expect(openedKind(view)).toEqual('Following');
    expect(element(view, '.kind-empty')?.textContent).toContain(
      "You're not following any projections yet.",
    );
    // What ranks a league is still the model: the next one picked is read by it.
    await choose(view, '465.l.1');
    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'model');
  });

  /** Most readers rank by our numbers; nothing outside the open kind asks them to make their own. */
  it('says nothing about making a projection while SlapStat is open', async () => {
    calls.listAll.mockResolvedValue([boards[1], ...drafts]);
    const view = await render();
    expect(element(view, '.kind-empty')).toBeNull();
    const statuses = Array.from(
      view.container.querySelectorAll('.picker-card > :not(.picker-field)'),
    ).map((line) => line.textContent ?? '');
    expect(statuses.join(' ')).not.toContain('projection');
  });

  /** Picking a platform's tab, as a reader would. */
  const chooseTab = async (view: View, name: string) => {
    const tabs = Array.from(view.container.querySelectorAll<HTMLButtonElement>('.provider-tab'));
    tabs.find((tab) => tab.textContent?.includes(name))?.click();
    await flush();
  };

  const chooseEspn = (view: View) => chooseTab(view, 'ESPN');

  /** The ESPN card has checked the league with ESPN and hands it over. */
  const espnCardReads = async (leagueId: string) => {
    act(() =>
      calls.espnCard?.onSynced?.({
        leagueId,
        leagueName: 'Office League',
        settings: {} as never,
      } satisfies EspnSyncResult),
    );
    await flush();
  };

  it('offers Yahoo and ESPN tabs where ESPN leagues are offered, and no tabs where not', async () => {
    let view = await render();
    expect(view.container.querySelectorAll('.provider-tab')).toHaveLength(2);
    expect(element(view, 'app-espn-league-sync')).toBeNull();

    view.unmount();
    environment.espnLeaguesEnabled = false;
    view = await render();
    expect(element(view, '.provider-tab')).toBeNull();
    expect(element(view, '.league-select')).not.toBeNull();
  });

  /**
   * Which league, then what to rank it by: two cards under either platform, the platform's tabs in
   * the league's, and the rank-by card the same whichever tab is open.
   */
  it('keeps the league and the rank-by choice in two cards, the tabs in the league card', async () => {
    const view = await render();
    const cards = () => ({
      league: element(view, '.league-card')!,
      rankBy: element(view, '.rank-by-card')!,
    });

    expect(cards().league.querySelectorAll('.provider-tab')).toHaveLength(2);
    expect(cards().league.querySelector('.league-select')).not.toBeNull();
    expect(cards().league.querySelector('.rank-by-select')).toBeNull();
    expect(cards().rankBy.querySelector('.rank-by-select')).not.toBeNull();

    await chooseEspn(view);

    expect(cards().league.querySelectorAll('.provider-tab')).toHaveLength(2);
    expect(cards().league.querySelector('app-espn-league-sync')).not.toBeNull();
    expect(cards().league.querySelector('.rank-by-select')).toBeNull();
    expect(cards().rankBy.querySelector('.rank-by-select')).not.toBeNull();
  });

  /**
   * The ESPN tab shows the settings import's card in place of the league dropdown, and the league
   * it hands over is ranked by whatever the rank-by dropdown says.
   */
  it('ranks the ESPN league the card hands over, by the projection chosen', async () => {
    const view = await render();

    await chooseEspn(view);

    expect(element(view, 'app-espn-league-sync')).not.toBeNull();
    expect(element(view, '.league-select')).toBeNull();
    expect(element(view, '.rank-by-select')).not.toBeNull();
    expect(calls.espnLeague).not.toHaveBeenCalled();
    expect(element(view, '.rankings-note')).toBeNull();

    await espnCardReads('123456');

    expect(calls.espnLeague).toHaveBeenCalledWith('123456', 'model');
    expect(calls.yahooLeague).not.toHaveBeenCalled();
    expect(leagueName(view)).toEqual('Office League');

    fireEvent.change(rankBySelect(view), { target: { value: 'last_season' } });
    await flush();

    expect(calls.espnLeague).toHaveBeenLastCalledWith('123456', 'last_season');
  });

  /** Each tab keeps its own league, so going back to Yahoo is going back to what was there. */
  it('keeps the Yahoo league for when the reader comes back to it', async () => {
    const view = await render();
    await choose(view, '465.l.1');
    await chooseEspn(view);
    await espnCardReads('123456');

    await chooseTab(view, 'Yahoo');

    expect(leagueName(view)).toEqual('Beer League');
    expect(calls.yahooLeague).toHaveBeenLastCalledWith('465.l.1', 'model');
  });

  it("says ESPN's refusal of an ESPN league in ESPN's terms", async () => {
    calls.espnLeague.mockRejectedValue(new HttpError(404, '/api/v1/league-summaries/espn/x'));
    const view = await render();
    await chooseEspn(view);
    await espnCardReads('123456');

    expect(failure(view).message).toContain('ESPN has no league');
  });

  /** What the next page opens on, as this device keeps it. */
  const remembered = (): unknown => JSON.parse(localStorage.getItem('slapstat.league') ?? 'null');

  const remember = (league: { platform: 'YAHOO' | 'ESPN'; leagueId: string; name: string }) =>
    leagueChoice.choose(league);

  /** The platform whose tab is open. */
  const openTab = (view: View) =>
    element(view, '.provider-tab[aria-selected="true"]')?.textContent?.trim();

  it('opens on the Yahoo league last chosen anywhere', async () => {
    remember({ platform: 'YAHOO', leagueId: '465.l.2', name: 'Work League' });
    const view = await render();

    expect(calls.yahooLeague).toHaveBeenCalledWith('465.l.2', 'model');
    expect(leagueName(view)).toEqual('Work League');
  });

  it('remembers the league picked, for the next page that picks one', async () => {
    const view = await render();
    await choose(view, '465.l.1');

    expect(remembered()).toEqual({ platform: 'YAHOO', leagueId: '465.l.1', name: 'Beer League' });
  });

  /** A draft is this page's alone: no other page reads one, so none opens on it. */
  it('keeps the remembered league when a draft is picked', async () => {
    remember({ platform: 'YAHOO', leagueId: '465.l.2', name: 'Work League' });
    const view = await render();
    await choose(view, 'draft:d1');

    expect(remembered()).toEqual({ platform: 'YAHOO', leagueId: '465.l.2', name: 'Work League' });
  });

  it('lets go of a remembered league the account no longer lists', async () => {
    remember({ platform: 'YAHOO', leagueId: '465.l.9', name: 'Old League' });
    const view = await render();

    expect(element<HTMLSelectElement>(view, '.league-select')!.value).toEqual('');
    expect(remembered()).toBeNull();
  });

  it('opens a draft link on the draft, whatever league was last chosen', async () => {
    remember({ platform: 'ESPN', leagueId: '123456', name: 'Office League' });
    linkedDraft = 'd1';
    const view = await render();

    expect(openTab(view)).toEqual('Yahoo');
    expect(calls.espnLeague).not.toHaveBeenCalled();
    expect(leagueName(view)).toEqual('Mock #1');
  });

  it('opens on the ESPN tab for an ESPN league last chosen anywhere, and reads it', async () => {
    remember({ platform: 'ESPN', leagueId: '123456', name: 'Office League' });
    const view = await render();

    expect(openTab(view)).toEqual('ESPN');
    expect(calls.espnLeague).toHaveBeenCalledWith('123456', 'model');
    expect(leagueName(view)).toEqual('Office League');
    expect(calls.espnCard?.lastLeagueId).toBe('123456');
  });

  it('stays on Yahoo for a remembered ESPN league where ESPN leagues are not offered', async () => {
    environment.espnLeaguesEnabled = false;
    remember({ platform: 'ESPN', leagueId: '123456', name: 'Office League' });
    const view = await render();

    expect(element(view, 'app-espn-league-sync')).toBeNull();
    expect(element(view, '.league-select')).not.toBeNull();
    expect(calls.espnLeague).not.toHaveBeenCalled();
  });
});
