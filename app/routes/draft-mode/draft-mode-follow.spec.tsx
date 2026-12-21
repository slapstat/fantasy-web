import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DraftState } from '../../../src/app/api/models/draft-state';
import type { LeagueDraftResponse } from '../../../src/app/api/models/league-draft-response';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import { boardFromLeagueDraft } from '../../../src/app/draft-mode/league-draft-follow';
import type { Player } from '../../../src/app/models/player.model';
import type { SkaterStats } from '../../../src/app/models/projection.model';
import { HttpError } from '../../http/http-error';
import { analytics } from '../../reporting/reporting';
import type { SyncWarningDialogProps } from '../../shared/sync-warning-dialog/sync-warning-dialog';
import { notifications } from '../../shared/toast/notifications';
import type { DraftModeCalls } from './draft-mode-api';
import type { DraftModePage } from './draft-mode-page';
import type { DraftRosterPanelProps } from './draft-roster-panel/draft-roster-panel';

// Angular's draft-mode-follow.spec.ts, case for case. Its `fixture.point.componentInstance` is the
// page model `renderDraftMode` reads back (`page()`); its stubbed services are the page's calls
// (`draftModeCalls`), which answer with promises where Angular's answered with `of`, so each step
// is run in `act` until what it asked has landed. The children stay real; the two whose inputs
// Angular read (the sync warning, the roster panel) are wrapped to keep the props they were handed.

const mocks = vi.hoisted(() => ({
  calls: {
    loadProjection: vi.fn<DraftModeCalls['loadProjection']>(),
    getPlayers: vi.fn<DraftModeCalls['getPlayers']>(),
    listAll: vi.fn<DraftModeCalls['listAll']>(),
    createProjection: vi.fn<DraftModeCalls['createProjection']>(),
    startDraft: vi.fn<DraftModeCalls['startDraft']>(),
    renameProjection: vi.fn<DraftModeCalls['renameProjection']>(),
    updateProjection: vi.fn<DraftModeCalls['updateProjection']>(),
    leagueDraft: vi.fn<DraftModeCalls['leagueDraft']>(),
  },
  returnedTo: vi.fn<(url: string) => boolean>(),
  syncWarning: { current: undefined as SyncWarningDialogProps | undefined },
  rosterPanel: { current: undefined as DraftRosterPanelProps | undefined },
}));

vi.mock('./draft-mode-api', () => ({ draftModeCalls: mocks.calls }));
vi.mock('../../leagues/connect-return', async (original) => ({
  ...(await original<typeof import('../../leagues/connect-return')>()),
  returnedTo: (url: string) => mocks.returnedTo(url),
}));
// The settings' league import asks the BFF for the Yahoo connection as it opens; nothing answers.
vi.mock('../../leagues/league-api', async (original) =>
  Object.fromEntries(
    Object.entries(await original<Record<string, unknown>>()).map(([name, value]) => [
      name,
      typeof value === 'function' ? () => new Promise(() => undefined) : value,
    ]),
  ),
);
vi.mock('../../shared/sync-warning-dialog/sync-warning-dialog', async (original) => {
  const real =
    await original<typeof import('../../shared/sync-warning-dialog/sync-warning-dialog')>();
  return {
    ...real,
    SyncWarningDialog: (props: SyncWarningDialogProps) => {
      mocks.syncWarning.current = props;
      return <real.SyncWarningDialog {...props} />;
    },
  };
});
vi.mock('./draft-roster-panel/draft-roster-panel', async (original) => {
  const real = await original<typeof import('./draft-roster-panel/draft-roster-panel')>();
  return {
    ...real,
    DraftRosterPanel: (props: DraftRosterPanelProps) => {
      mocks.rosterPanel.current = props;
      return <real.DraftRosterPanel {...props} />;
    },
  };
});

const { renderDraftMode } = await import('./render-draft-mode');

type View = ReturnType<typeof renderDraftMode>;

const {
  leagueDraft: leagueDraftCall,
  updateProjection,
  renameProjection,
  createProjection,
  startDraft,
  listAll,
} = mocks.calls;

/** Lets whatever the page asked land, and the page draw it: Angular's `of` answered at once. */
const settle = () => act(async () => {});

/** One of the page's methods, as a press would call it, with what it asks answered. */
async function run(action: () => void): Promise<void> {
  await act(async () => {
    action();
  });
}

/** The clock moved on by `ms`, and whatever came due asked and answered. */
async function elapse(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/**
 * The sync switch as the settings save it: on asks the league for its draft, off stops. The
 * settings' own part in it (the switch, the check, what is locked) is draft-setup.spec.tsx's.
 */
async function toggleSync(page: DraftModePage): Promise<void> {
  await run(() => {
    if (page.following()) {
      page.stopFollowing();
    } else {
      page.requestFollow();
    }
  });
}

/** A reply still on its way, answered when the spec says. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolveWith, rejectWith) => {
    resolve = resolveWith;
    reject = rejectWith;
  });
  return { promise, resolve, reject };
}

/** Angular's `HttpErrorResponse({ status })`; status 0 is a dropped connection. */
const failure = (status: number) => new HttpError(status, '/api/v1/yahoo/leagues/465.l.9/draft');

describe('DraftModeComponent following a Yahoo draft', () => {
  const players: Player[] = [
    {
      id: 6743,
      type: 'skater',
      name: 'McDavid',
      positions: new Set(['C']),
      stats: {} as SkaterStats,
    },
    {
      id: 7109,
      type: 'skater',
      name: 'Makar',
      positions: new Set(['D']),
      stats: {} as SkaterStats,
    },
  ];

  const handEnteredDraft: DraftState = {
    teams: [
      { id: 'team-me', name: 'My Team', mine: true },
      { id: 'team-1', name: 'Team 1', mine: false },
    ],
    order: ['team-me', 'team-1'],
    picks: [],
    settings: {
      scoringType: 'points',
      statWeights: { goals: 1 },
      activeScoringColumns: ['goals'],
      activeUtilityColumns: ['gp'],
      rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 1, util: 1, bn: 1, g: 1 },
      yahooSync: {
        leagueName: 'Beer League',
        leagueKey: '465.l.9',
        syncedAt: '2026-09-01T00:00:00Z',
      },
    },
  };

  const projectionWith = (draft: DraftState | undefined): ProjectionResponse => ({
    id: 'p1',
    kind: 'draft',
    name: 'My Projection',
    season: '20262027',
    autoNamed: false,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    data: {
      settings: {
        scoringType: 'points',
        statWeights: { goals: 1 },
        activeScoringColumns: ['goals'],
        activeUtilityColumns: ['gp'],
        scaleSettings: {},
        decimalSettings: { goals: 0 },
        useDefaultDecimals: false,
        rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 1, util: 1, bn: 1, g: 1 },
      },
      players: [],
      draft,
    },
  });

  const leagueDraft = (
    picks: LeagueDraftResponse['picks'] = [],
    orderKnown = true,
  ): LeagueDraftResponse => ({
    status: 'IN_PROGRESS',
    auction: false,
    teams: [
      { id: '465.l.9.t.2', name: 'Bravo', mine: false },
      { id: '465.l.9.t.1', name: 'Alpha', mine: true },
    ],
    orderKnown,
    picks,
  });

  const firstPick: LeagueDraftResponse['picks'][number] = {
    overall: 1,
    round: 1,
    teamId: '465.l.9.t.2',
    playerId: 6743,
  };

  // Two teams and seven roster slots: fourteen picks fill the board.
  const picksUpTo = (count: number): LeagueDraftResponse['picks'] =>
    Array.from({ length: count }, (_, index) => ({
      overall: index + 1,
      round: Math.floor(index / 2) + 1,
      teamId: index % 2 === 0 ? '465.l.9.t.2' : '465.l.9.t.1',
      playerId: 9000 + index,
    }));

  /** A draft made on the page, whose own address opens a page that is still loading. */
  const madeDraft = (): ProjectionResponse => ({
    ...projectionWith(handEnteredDraft),
    id: 'd1',
    name: 'Beer League',
  });

  let path: string;
  let loaded: ProjectionResponse;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    for (const call of Object.values(mocks.calls)) {
      call.mockReset();
    }
    mocks.returnedTo.mockReset();
    mocks.returnedTo.mockReturnValue(false);
    mocks.syncWarning.current = undefined;
    mocks.rosterPanel.current = undefined;
    renameProjection.mockImplementation((id, name) =>
      Promise.resolve({ id, name } as ProjectionSummaryResponse),
    );
    createProjection.mockImplementation(() => Promise.resolve(madeDraft()));
    path = '/drafts/p1';
    loaded = projectionWith(handEnteredDraft);
    mocks.calls.loadProjection.mockImplementation((id) =>
      id === 'p1' ? Promise.resolve(loaded) : new Promise<ProjectionResponse>(() => undefined),
    );
    mocks.calls.getPlayers.mockImplementation(() => Promise.resolve(players));
    updateProjection.mockImplementation(() => Promise.resolve(loaded));
    vi.spyOn(analytics, 'capture').mockImplementation(() => undefined);
    vi.spyOn(notifications, 'notice').mockImplementation(() => undefined);
    vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderView = async (): Promise<View> => {
    const view = renderDraftMode(path);
    await settle();
    return view;
  };

  const render = async () => (await renderView()).page();

  const savedDraft = () => updateProjection.mock.lastCall?.[1].data?.draft;

  const statusText = (view: View) =>
    view.container.querySelector('.follow-status')?.textContent ?? '';

  it('is offered only where the draft has a Yahoo league', async () => {
    const first = await renderView();
    expect(first.page().canFollow()).toBe(true);
    first.unmount();

    loaded = projectionWith({
      ...handEnteredDraft,
      settings: { ...handEnteredDraft.settings!, yahooSync: undefined },
    });
    expect((await render()).canFollow()).toBe(false);
  });

  const progressText = (view: View) =>
    view.container.querySelector('.draft-progress')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('says your first pick while it waits, where the league has set its order', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const view = await renderView();
    const component = view.page();

    await run(() => component.requestFollow());

    expect(component.awaitingLeagueDraft()).toBe(true);
    expect(component.order()).toEqual(['465.l.9.t.2', '465.l.9.t.1']);
    expect(progressText(view)).toEqual(
      'Waiting for the Yahoo draft to start · your first pick is #2',
    );

    leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
    await elapse(5000);

    expect(component.awaitingLeagueDraft()).toBe(false);
    expect(component.upNextTeam()?.name).toEqual('Alpha');
    await run(() => component.stopFollowing());
  });

  it('says the pick, not a league team, once sync is switched off', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
    const view = await renderView();
    const component = view.page();

    await run(() => component.requestFollow());
    expect(progressText(view)).toContain('Up next: Alpha');

    await run(() => component.stopFollowing());

    expect(component.namesUpNextTeam()).toBe(false);
    expect(progressText(view)).toContain('Up next: pick #2');
    expect(progressText(view)).not.toContain('Alpha');
  });

  // Before a live draft runs, Yahoo lists the league's teams in an order of its own. A seat read
  // off that list is a guess nobody can tell from the real one: it said #6 to a manager whose
  // league had him picking twelfth. The board takes the league's teams all the same, since the
  // league owns them while it is followed, and says the seat comes when the draft starts.
  it("names no seat while the league's order is not known, and takes it with the first pick", async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft([], false));
    const view = await renderView();
    const component = view.page();

    await run(() => component.requestFollow());

    expect(component.following()).toBe(true);
    expect(component.awaitingLeagueDraft()).toBe(true);
    expect(component.leagueFirstPick()).toBeNull();
    expect(progressText(view)).toEqual('Waiting for the Yahoo draft to start');
    expect(statusText(view).replace(/\s+/g, ' ')).toContain('2 teams · 0 of 14 picks');
    expect(savedDraft()?.teams.map((team) => team.name)).toEqual(['Bravo', 'Alpha']);
    expect(savedDraft()?.following).toBe(true);

    leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
    await elapse(5000);

    expect(component.order()).toEqual(['465.l.9.t.2', '465.l.9.t.1']);
    expect(component.picks()).toEqual([{ playerId: 6743, teamId: '465.l.9.t.2' }]);
    expect(savedDraft()?.order).toEqual(['465.l.9.t.2', '465.l.9.t.1']);
    expect(progressText(view)).toContain('Up next: Alpha');
    expect(statusText(view).replace(/\s+/g, ' ')).toContain(
      '2 teams · draft position 2 · 1 of 14 picks',
    );
    await run(() => component.stopFollowing());
  });

  describe('switched off before the league has set its order', () => {
    it('asks for the seat before the board is drafted by hand, and keeps sync saved on till then', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft([], false));
      const component = await render();
      await run(() => component.requestFollow());
      expect(component.phase()).toBe('draft');
      updateProjection.mockClear();

      await toggleSync(component);

      expect(component.following()).toBe(false);
      expect(component.seatRequired()).toBe(true);
      expect(component.phase()).toBe('setup');
      // A reload now picks the league's draft back up rather than open a board on a guessed seat.
      expect(updateProjection).not.toHaveBeenCalled();

      const board = component.draft()!;
      await run(() =>
        component.onSetupConfirmed({
          follow: false,
          draft: { teams: board.teams, order: ['465.l.9.t.1', '465.l.9.t.2'], picks: [] },
          league: component.leagueSettings()!,
        }),
      );

      expect(component.seatRequired()).toBe(false);
      expect(component.phase()).toBe('draft');
      expect(component.upNextTeam()?.name).toBe('Alpha');
      expect(savedDraft()?.following).toBeUndefined();
      expect(savedDraft()?.order).toEqual(['465.l.9.t.1', '465.l.9.t.2']);
    });

    it('goes back to the league from the settings, with syncing switched back on', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft([], false));
      const component = await render();
      await run(() => component.requestFollow());
      await toggleSync(component);
      expect(component.phase()).toBe('setup');

      await run(() =>
        component.onSetupConfirmed({
          follow: true,
          draft: component.draft()!,
          league: component.leagueSettings()!,
        }),
      );

      expect(component.following()).toBe(true);
      expect(component.phase()).toBe('draft');
      await run(() => component.stopFollowing());
    });

    it('asks the same where Yahoo stops the sync', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft([], false));
      const component = await render();
      await run(() => component.requestFollow());
      updateProjection.mockClear();

      leagueDraftCall.mockRejectedValue(failure(424));
      await elapse(5000);

      expect(component.following()).toBe(false);
      expect(component.phase()).toBe('setup');
      expect(component.followNotice()).toBe("Yahoo refused access to this league's draft.");
      expect(updateProjection).not.toHaveBeenCalled();
    });

    it('drafts on at once where the league had set its order', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft([], true));
      const component = await render();
      await run(() => component.requestFollow());

      await toggleSync(component);

      expect(component.seatRequired()).toBe(false);
      expect(component.phase()).toBe('draft');
      expect(savedDraft()?.following).toBeUndefined();
    });
  });

  it('takes the order once the league sets it, before any pick is made', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft([], false));
    const view = await renderView();
    const component = view.page();
    await run(() => component.requestFollow());
    expect(progressText(view)).toEqual('Waiting for the Yahoo draft to start');

    leagueDraftCall.mockResolvedValue(leagueDraft([], true));
    await elapse(5000);

    expect(component.order()).toEqual(['465.l.9.t.2', '465.l.9.t.1']);
    expect(progressText(view)).toEqual(
      'Waiting for the Yahoo draft to start · your first pick is #2',
    );
    await run(() => component.stopFollowing());
  });

  it("takes the league's teams and picks, saves them, and locks pick edits", async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
    const component = await render();

    await run(() => component.requestFollow());

    expect(leagueDraftCall).toHaveBeenCalledWith('465.l.9');
    expect(component.following()).toBe(true);
    expect(component.order()).toEqual(['465.l.9.t.2', '465.l.9.t.1']);
    expect(component.picks()).toEqual([{ playerId: 6743, teamId: '465.l.9.t.2' }]);
    expect(updateProjection).toHaveBeenCalledTimes(1);
    expect(updateProjection.mock.calls[0][1].data.draft?.settings?.yahooSync?.leagueKey).toBe(
      '465.l.9',
    );

    await run(() => {
      component.draftCurrent(7109);
      component.undoLast();
    });
    expect(component.picks()).toHaveLength(1);
    expect(component.canUndo()).toBe(false);
  });

  it('picks up a new pick on the next poll and saves only when something changed', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    await run(() => component.requestFollow());
    expect(updateProjection).toHaveBeenCalledTimes(1);

    await elapse(5000);
    expect(updateProjection).toHaveBeenCalledTimes(1);

    leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
    await elapse(5000);
    expect(component.picks()).toEqual([{ playerId: 6743, teamId: '465.l.9.t.2' }]);
    expect(updateProjection).toHaveBeenCalledTimes(2);

    await run(() => component.stopFollowing());
    await elapse(5000);
    expect(leagueDraftCall).toHaveBeenCalledTimes(3);
    expect(component.following()).toBe(false);
  });

  it('is one switch: on asks Yahoo for the draft, off stops', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();

    await toggleSync(component);
    expect(leagueDraftCall).toHaveBeenCalledTimes(1);
    expect(component.following()).toBe(true);

    await toggleSync(component);
    expect(component.following()).toBe(false);
    await elapse(5000);
    expect(leagueDraftCall).toHaveBeenCalledTimes(1);
  });

  it('says where the picks come from and how far the draft has got', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
    const view = await renderView();
    expect(statusText(view)).toEqual('');

    await run(() => view.page().requestFollow());

    // Two teams with seven slots each: the count is the board's, the name is the league's, and the
    // teams and the seat are the league's to set, so they are shown here rather than edited.
    expect(statusText(view).replace(/\s+/g, ' ')).toContain(
      'Live from Beer League on Yahoo · 2 teams · draft position 2 · 1 of 14 picks',
    );
  });

  it('asks before replacing picks entered by hand', async () => {
    loaded = projectionWith({
      ...handEnteredDraft,
      picks: [{ playerId: 7109, teamId: 'team-me' }],
    });
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();

    await run(() => component.requestFollow());
    expect(component.pendingFollow()).not.toBeNull();
    expect(component.following()).toBe(false);
    await run(() => component.cancelFollow());
    expect(component.picks()).toHaveLength(1);

    await run(() => component.requestFollow());
    await run(() => component.confirmFollow());
    expect(component.following()).toBe(true);
    expect(component.picks()).toEqual([]);
  });

  it("asks before replacing a pick entered by hand on a board that has the league's teams", async () => {
    const leagueBoard = boardFromLeagueDraft(handEnteredDraft, leagueDraft());
    loaded = projectionWith({ ...leagueBoard, picks: [{ playerId: 7109, teamId: '465.l.9.t.2' }] });
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const view = await renderView();
    const component = view.page();

    await run(() => component.requestFollow());
    expect(component.following()).toBe(false);
    expect(component.pendingFollowKeepsTeams()).toBe(true);
    expect(view.container.querySelector('.modal-text')?.textContent).toContain(
      'Your 1 picks here are replaced by the 0 picks made on Yahoo.',
    );
    await run(() => component.cancelFollow());
    expect(component.picks()).toEqual([{ playerId: 7109, teamId: '465.l.9.t.2' }]);
  });

  it("follows without asking when every pick on the board is the league's", async () => {
    const madePicks = [firstPick, { overall: 2, round: 1, teamId: '465.l.9.t.1', playerId: 7109 }];
    loaded = projectionWith(
      boardFromLeagueDraft(handEnteredDraft, leagueDraft(madePicks.slice(0, 1))),
    );
    leagueDraftCall.mockResolvedValue(leagueDraft(madePicks));
    const component = await render();

    await run(() => component.requestFollow());
    expect(component.pendingFollow()).toBeNull();
    expect(component.following()).toBe(true);
    expect(component.picks()).toHaveLength(2);
    await run(() => component.stopFollowing());
  });

  it('asks Yahoo at once when the tab comes back into view, and not while it is hidden', async () => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    try {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      await run(() => component.requestFollow());
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);

      hidden = true;
      await elapse(15000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);

      hidden = false;
      await run(() => document.dispatchEvent(new Event('visibilitychange')));
      await elapse(0);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);

      // The clock also runs in real time here, so the count is read well clear of the 5 s mark.
      await elapse(4000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);
      await elapse(1000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(3);
      await run(() => component.stopFollowing());
    } finally {
      delete (document as unknown as { hidden?: boolean }).hidden;
    }
  });

  it('saves the switch with the board, on when it starts and cleared when it is switched off', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();

    await toggleSync(component);
    expect(savedDraft()?.following).toBe(true);

    await toggleSync(component);
    expect(component.following()).toBe(false);
    expect(savedDraft()?.following).toBeUndefined();
  });

  it("picks the league's draft back up when a board left following is opened again", async () => {
    loaded = projectionWith({
      ...boardFromLeagueDraft(handEnteredDraft, leagueDraft()),
      following: true,
    });
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();

    expect(leagueDraftCall).toHaveBeenCalledWith('465.l.9');
    expect(component.following()).toBe(true);
    expect(component.pendingFollow()).toBeNull();
    await run(() => component.stopFollowing());
  });

  it('does not pick a finished board back up', async () => {
    loaded = projectionWith({
      ...boardFromLeagueDraft(handEnteredDraft, leagueDraft()),
      following: true,
      finishedAt: '2026-09-24T09:15:06Z',
    });
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();

    // Asked once, to say where the picks came from, and not polled after.
    expect(leagueDraftCall).toHaveBeenCalledTimes(1);
    expect(component.following()).toBe(false);
    await elapse(15000);
    expect(leagueDraftCall).toHaveBeenCalledTimes(1);
  });

  describe('a finished board says which league its picks came from', () => {
    const leaguePicks: LeagueDraftResponse['picks'] = [
      firstPick,
      { overall: 2, round: 1, teamId: '465.l.9.t.1', playerId: 7109 },
    ];
    const finishedLeague: LeagueDraftResponse = { ...leagueDraft(leaguePicks), status: 'FINISHED' };
    const finishedBoard: DraftState = {
      ...boardFromLeagueDraft(handEnteredDraft, finishedLeague),
      finishedAt: '2026-09-24T09:15:06Z',
    };

    const source = (view: View) => view.container.querySelector('.draft-tag--source');

    it("names the league when the board is the league's draft", async () => {
      loaded = projectionWith(finishedBoard);
      leagueDraftCall.mockResolvedValue(finishedLeague);
      const view = await renderView();

      expect(source(view)?.textContent).toContain('Synced from Yahoo · Beer League');
      expect(source(view)?.querySelector('.sync-dot')).not.toBeNull();
      expect(updateProjection).not.toHaveBeenCalled();
    });

    it('names it as soon as the followed draft finishes, without asking again', async () => {
      leagueDraftCall.mockResolvedValue(finishedLeague);
      const view = await renderView();
      await run(() => view.page().requestFollow());

      expect(source(view)?.textContent).toContain('Beer League');
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);
    });

    it("says nothing of a board whose picks are not the league's", async () => {
      loaded = projectionWith({
        ...finishedBoard,
        picks: [finishedBoard.picks[0], { playerId: 9001, teamId: '465.l.9.t.1' }],
      });
      leagueDraftCall.mockResolvedValue(finishedLeague);

      expect(source(await renderView())).toBeNull();
    });

    it('stops naming it once a pick is changed by hand', async () => {
      loaded = projectionWith(finishedBoard);
      leagueDraftCall.mockResolvedValue(finishedLeague);
      const view = await renderView();
      expect(source(view)).not.toBeNull();

      const component = view.page();
      await run(() => component.undoLast());
      await run(() => component.confirmSyncBreak());

      expect(source(view)).toBeNull();
    });

    describe('warns before a pick is changed on it', () => {
      const warning = (view: View) => view.container.querySelector('app-sync-warning-dialog');

      it('holds back undoing the last pick until told, naming the league', async () => {
        loaded = projectionWith(finishedBoard);
        leagueDraftCall.mockResolvedValue(finishedLeague);
        const view = await renderView();
        const component = view.page();

        await run(() => component.undoLast());

        expect(warning(view)).not.toBeNull();
        expect(mocks.syncWarning.current?.leagueName).toEqual('Beer League');
        expect(component.picks().length).toEqual(2);

        await run(() => component.confirmSyncBreak());

        expect(warning(view)).toBeNull();
        expect(component.picks().length).toEqual(1);
      });

      it('leaves the board as it was when cancelled, still named', async () => {
        loaded = projectionWith(finishedBoard);
        leagueDraftCall.mockResolvedValue(finishedLeague);
        const view = await renderView();
        const component = view.page();

        await run(() => component.requestRemovePick(1));
        expect(warning(view)).not.toBeNull();
        await run(() => component.cancelSyncBreak());

        expect(warning(view)).toBeNull();
        expect(component.pendingRemoval()).toBeNull();
        expect(component.picks().length).toEqual(2);
        expect(source(view)).not.toBeNull();
      });

      it('asks before editing a pick or removing one, then goes on as before', async () => {
        loaded = projectionWith(finishedBoard);
        leagueDraftCall.mockResolvedValue(finishedLeague);
        const component = await render();

        await run(() => component.startEditPick(2));
        expect(component.editingPick()).toBeNull();
        await run(() => component.confirmSyncBreak());
        expect(component.editingPick()).toEqual(2);
        await run(() => component.cancelEditPick());

        await run(() => component.requestRemovePick(1));
        expect(component.pendingRemoval()).toBeNull();
        await run(() => component.confirmSyncBreak());
        // Not the last pick, so the removal still shows what moves before it goes.
        expect(component.pendingRemoval()).toEqual(1);
      });

      it('lets Escape take the warning down', async () => {
        loaded = projectionWith(finishedBoard);
        leagueDraftCall.mockResolvedValue(finishedLeague);
        const component = await render();
        await run(() => component.undoLast());

        await run(() => component.onEscape());

        expect(component.pendingSyncBreak()).toBeNull();
        expect(component.picks().length).toEqual(2);
      });

      it("says nothing on a board that is not the league's draft", async () => {
        loaded = projectionWith({
          ...finishedBoard,
          picks: [finishedBoard.picks[0], { playerId: 9001, teamId: '465.l.9.t.1' }],
        });
        leagueDraftCall.mockResolvedValue(finishedLeague);
        const view = await renderView();
        const component = view.page();

        await run(() => component.undoLast());

        expect(warning(view)).toBeNull();
        expect(component.picks().length).toEqual(1);
      });
    });

    it('says nothing when the league does not answer, and asks only once', async () => {
      loaded = projectionWith(finishedBoard);
      leagueDraftCall.mockRejectedValue(failure(424));
      const view = await renderView();

      expect(source(view)).toBeNull();
      expect(view.page().followNotice()).toBeNull();
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);
    });

    it('says nothing of a board in progress', async () => {
      loaded = projectionWith({ ...finishedBoard, finishedAt: undefined });
      leagueDraftCall.mockResolvedValue(finishedLeague);
      expect(source(await renderView())).toBeNull();
      expect(leagueDraftCall).not.toHaveBeenCalled();
    });
  });

  it('forgets the switch when the user declines to replace picks entered by hand', async () => {
    loaded = projectionWith({
      ...boardFromLeagueDraft(handEnteredDraft, leagueDraft()),
      picks: [{ playerId: 7109, teamId: '465.l.9.t.2' }],
      following: true,
    });
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    expect(component.pendingFollow()).not.toBeNull();

    await run(() => component.cancelFollow());
    expect(component.following()).toBe(false);
    expect(savedDraft()?.following).toBeUndefined();
    expect(savedDraft()?.picks).toEqual([{ playerId: 7109, teamId: '465.l.9.t.2' }]);
  });

  it('offers no Finish draft while following, and offers it again once sync is off', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const view = await renderView();
    const component = view.page();
    const finishButton = () =>
      [...view.container.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Finish draft',
      );
    expect(finishButton()).toBeDefined();

    await run(() => component.requestFollow());
    expect(finishButton()).toBeUndefined();
    await run(() => component.requestFinishDraft());
    expect(component.confirmingFinish()).toBe(false);

    await toggleSync(component);
    expect(finishButton()).toBeDefined();
  });

  it('counts every player the user drafted, including one the roster has no slot for', async () => {
    leagueDraftCall.mockResolvedValue(
      leagueDraft([
        { overall: 1, round: 1, teamId: '465.l.9.t.2', playerId: 7109 },
        { overall: 2, round: 1, teamId: '465.l.9.t.1', playerId: 6743 },
        { overall: 3, round: 2, teamId: '465.l.9.t.1', playerId: 99999 },
      ]),
    );
    const view = await renderView();
    const component = view.page();
    await run(() => component.requestFollow());

    expect(component.roster().unplaced).toEqual([99999]);
    expect(component.draftedCount()).toBe(2);
    expect(mocks.rosterPanel.current?.draftedCount).toBe(2);
    expect(view.container.querySelector('app-draft-roster-panel')?.textContent).toContain('2 / 7');
    await run(() => component.stopFollowing());
  });

  it('does not follow an auction draft', async () => {
    leagueDraftCall.mockResolvedValue({ ...leagueDraft(), auction: true });
    const component = await render();

    await run(() => component.requestFollow());

    expect(component.following()).toBe(false);
    expect(component.followNotice()).toBe("Draft Mode can't follow an auction draft.");
    expect(updateProjection).not.toHaveBeenCalled();
  });

  it('stops when the league draft finishes, and finishes the board with it', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    await run(() => component.requestFollow());
    expect(component.finished()).toBe(false);

    leagueDraftCall.mockResolvedValue({ ...leagueDraft([firstPick]), status: 'FINISHED' });
    await elapse(5000);

    expect(component.picks()).toHaveLength(1);
    expect(component.following()).toBe(false);
    expect(component.finished()).toBe(true);
    expect(component.followNotice()).toBeNull();
    expect(updateProjection.mock.lastCall?.[1].data.draft?.finishedAt).toBeTruthy();
    // Nothing is left to follow, so the poll is over.
    leagueDraftCall.mockClear();
    await elapse(15000);
    expect(leagueDraftCall).not.toHaveBeenCalled();
  });

  // Yahoo reports the draft over half a minute to a minute after its last pick; the board does
  // not wait for it, or it sat on "Draft complete" with no way on and no way to finish.
  describe('the last pick, before the league reports the draft over', () => {
    it('finishes the board and stops following', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const view = await renderView();
      const component = view.page();
      await run(() => component.requestFollow());

      leagueDraftCall.mockResolvedValue(leagueDraft(picksUpTo(14)));
      await elapse(5000);

      expect(component.picks()).toHaveLength(14);
      expect(component.following()).toBe(false);
      expect(component.finished()).toBe(true);
      expect(updateProjection.mock.lastCall?.[1].data.draft?.finishedAt).toBeTruthy();
      expect(updateProjection.mock.lastCall?.[1].data.draft?.following).toBeFalsy();
      expect(view.container.textContent).toContain('Power Rankings');
      expect(component.rankingsParams()).toEqual({ draft: 'p1' });
      leagueDraftCall.mockClear();
      await elapse(15000);
      expect(leagueDraftCall).not.toHaveBeenCalled();
    });

    // The league's own count wins where the board has fewer slots than the league has rounds.
    it('keeps following past a full board while the league lists more picks', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      await run(() => component.requestFollow());

      leagueDraftCall.mockResolvedValue({ ...leagueDraft(picksUpTo(14)), totalPicks: 16 });
      await elapse(5000);
      expect(component.following()).toBe(true);
      expect(component.finished()).toBe(false);

      leagueDraftCall.mockResolvedValue({ ...leagueDraft(picksUpTo(16)), totalPicks: 16 });
      await elapse(5000);
      expect(component.picks()).toHaveLength(16);
      expect(component.following()).toBe(false);
      expect(component.finished()).toBe(true);
    });

    it('keeps following while a pick is still to come', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      await run(() => component.requestFollow());

      leagueDraftCall.mockResolvedValue(leagueDraft(picksUpTo(13)));
      await elapse(5000);

      expect(component.picks()).toHaveLength(13);
      expect(component.following()).toBe(true);
      expect(component.finished()).toBe(false);
      await run(() => component.stopFollowing());
    });
  });

  // Switching sync on for a draft Yahoo has already finished takes the whole board over in one
  // go and then has nothing left to follow. The board is finished with it, so the switch goes
  // away rather than sitting there off again, which read as a switch that refused to turn on.
  it('brings a finished draft over whole as a finished board, with no switch left', async () => {
    leagueDraftCall.mockResolvedValue({ ...leagueDraft([firstPick]), status: 'FINISHED' });
    const view = await renderView();
    const component = view.page();

    await run(() => component.requestFollow());
    await run(() => component.confirmFollow());

    expect(component.picks()).toHaveLength(1);
    expect(component.following()).toBe(false);
    expect(component.finished()).toBe(true);
    expect(updateProjection).toHaveBeenCalledTimes(1);
    expect(updateProjection.mock.calls[0][1].data.draft?.finishedAt).toBeTruthy();
    const element = view.container;
    expect(element.querySelector('.sync-group')).toBeNull();
    expect(element.querySelector('.draft-tag--done')?.textContent).toContain('Finished');
    expect(element.textContent).toContain('Power Rankings');
    expect(component.rankingsParams()).toEqual({ draft: 'p1' });
    expect(statusText(view)).toEqual('');
  });

  // The switch is in the settings, so the board says what stopped and where to switch it back on.
  it('says over the board why syncing stopped, and that the settings switch it back on', async () => {
    leagueDraftCall.mockResolvedValue({ ...leagueDraft(), auction: true });
    const view = await renderView();
    const component = view.page();

    await run(() => component.requestFollow());

    const element = view.container;
    expect(element.querySelector('.sync-control')).toBeNull();
    const notice = element.querySelector('.follow-status--warn')?.textContent ?? '';
    expect(notice).toContain("Draft Mode can't follow an auction draft.");
    expect(notice).toContain('Settings');
  });

  it('opens the settings of a board that is following, locked to what the league answered', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    await run(() => component.requestFollow());

    await run(() => component.editTeams());

    expect(component.setupShown()).toBe(true);
    expect(component.setupCheck()).toEqual({ state: 'ok', league: leagueDraft() });
    // Still following under the settings: nothing stops until they are saved with it off.
    expect(component.following()).toBe(true);
    await run(() => component.stopFollowing());
  });

  it('stops following when the settings are saved with syncing switched off', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    await run(() => component.requestFollow());
    await run(() => component.editTeams());

    await run(() =>
      component.onSetupConfirmed({
        follow: false,
        draft: { teams: component.teams(), order: component.order(), picks: [] },
        league: component.leagueSettings()!,
      }),
    );

    expect(component.following()).toBe(false);
    expect(component.phase()).toBe('draft');
    expect(savedDraft()?.following).toBeUndefined();
    expect(component.canUndo()).toBe(false);
  });

  it('keeps following, and saves the league, when the settings are saved with syncing on', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    await run(() => component.requestFollow());
    await run(() => component.editTeams());
    leagueDraftCall.mockClear();

    await run(() =>
      component.onSetupConfirmed({
        follow: true,
        draft: component.draft()!,
        league: { ...component.leagueSettings()!, statWeights: { goals: 3 } },
      }),
    );

    expect(component.following()).toBe(true);
    expect(component.setupShown()).toBe(false);
    expect(leagueDraftCall).not.toHaveBeenCalled();
    expect(savedDraft()?.settings?.statWeights).toEqual({ goals: 3 });
    expect(savedDraft()?.following).toBe(true);
    await run(() => component.stopFollowing());
  });

  describe('a draft set up without a league', () => {
    const withoutLeague = () =>
      projectionWith({
        ...handEnteredDraft,
        settings: { ...handEnteredDraft.settings!, yahooSync: undefined },
      });

    beforeEach(() => {
      loaded = withoutLeague();
    });

    // A mock draft's picks are nowhere but here, so its rankings are read from the draft itself.
    it('sends a finished one to the power rankings of the draft itself', async () => {
      loaded = projectionWith({
        ...withoutLeague().data.draft!,
        finishedAt: '2026-09-28T10:00:00Z',
      });
      const view = await renderView();
      const component = view.page();

      expect(component.rankingsParams()).toEqual({ draft: 'p1' });
      expect(view.container.textContent).toContain('Power Rankings');
    });

    it('offers no power rankings before it is finished', async () => {
      const component = await render();

      expect(component.rankingsParams()).toBeNull();
    });

    it('offers syncing in its settings, and follows nothing until a league is imported', async () => {
      const component = await render();

      expect(component.canFollow()).toBe(false);
      expect(component.syncAvailable()).toBe(true);

      await toggleSync(component);

      expect(component.following()).toBe(false);
      expect(leagueDraftCall).not.toHaveBeenCalled();
    });

    it('follows the league imported in its settings once they are saved with syncing on', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      await run(() => component.editTeams());
      const league = { platform: 'Yahoo' as const, id: '465.l.9', name: 'Beer League' };

      await run(() => component.checkSetupSync(league));

      // Asked, and answered, without anything following or being saved yet.
      expect(component.setupCheck().state).toBe('ok');
      expect(component.following()).toBe(false);
      expect(updateProjection).not.toHaveBeenCalled();

      await run(() =>
        component.onSetupConfirmed({
          follow: true,
          draft: component.draft()!,
          league: {
            ...component.leagueSettings()!,
            yahooSync: { leagueName: 'Beer League', leagueKey: '465.l.9', syncedAt: 'now' },
          },
        }),
      );

      expect(component.following()).toBe(true);
      expect(component.phase()).toBe('draft');
      expect(component.order()).toEqual(['465.l.9.t.2', '465.l.9.t.1']);
      expect(savedDraft()?.settings?.yahooSync?.leagueKey).toBe('465.l.9');
      expect(renameProjection).toHaveBeenCalledWith('p1', 'Beer League', true);
      await run(() => component.stopFollowing());
    });

    it('says in the settings why a league cannot be synced, and leaves the board by hand', async () => {
      leagueDraftCall.mockResolvedValue({ ...leagueDraft(), auction: true });
      const component = await render();
      await run(() => component.editTeams());

      await run(() =>
        component.checkSetupSync({ platform: 'Yahoo', id: '465.l.9', name: 'Beer League' }),
      );

      expect(component.setupCheck()).toEqual({
        state: 'failed',
        notice: "Draft Mode can't follow an auction draft.",
      });
      expect(component.following()).toBe(false);
    });

    it("reopens the settings, and the import in them, on the way back from Yahoo's consent", async () => {
      mocks.returnedTo.mockReturnValue(true);

      const component = await render();

      expect(mocks.returnedTo).toHaveBeenCalledWith('/drafts/p1');
      expect(component.setupShown()).toBe(true);
      expect(component.backFromYahoo()).toBe(true);

      await run(() => component.cancelSetup());
      expect(component.backFromYahoo()).toBe(false);
    });
  });

  describe('a new draft against a linked league', () => {
    const { settings, ...setup } = handEnteredDraft;

    beforeEach(() => {
      startDraft.mockReset();
      startDraft.mockImplementation(() => Promise.resolve(madeDraft()));
      listAll.mockReset();
      listAll.mockResolvedValue([]);
    });

    /** A board imported from the Yahoo league, which a new draft against it then follows. */
    const startAgainstBoard = () => {
      path = '/draft/new/board/p1';
      const board = projectionWith(handEnteredDraft);
      loaded = {
        ...board,
        kind: 'projection',
        data: {
          ...board.data,
          settings: { ...board.data.settings, yahooSync: settings!.yahooSync },
        },
      };
    };

    // The league owns the teams and the order while it is followed, so there is nothing to set up.
    it("is made from the league's own board and follows it, with no setup", async () => {
      startAgainstBoard();
      leagueDraftCall.mockResolvedValue(leagueDraft([], false));

      await render();

      expect(leagueDraftCall).toHaveBeenCalledWith('465.l.9');
      const created = startDraft.mock.calls[0][1].draft!;
      expect(created.following).toBe(true);
      expect(created.teams.map((team: { name: string }) => team.name)).toEqual(['Bravo', 'Alpha']);
      expect(created.picks).toEqual([]);
      expect(created.settings?.yahooSync?.leagueKey).toBe('465.l.9');
    });

    it('brings the picks already made in a draft that has started', async () => {
      startAgainstBoard();
      leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));

      await render();

      expect(startDraft.mock.calls[0][1].draft?.picks).toEqual([
        { playerId: 6743, teamId: '465.l.9.t.2' },
      ]);
    });

    it("goes to the setup, saying why, where the league's draft can't be followed", async () => {
      startAgainstBoard();
      leagueDraftCall.mockResolvedValue({ ...leagueDraft(), auction: true });

      const component = await render();

      expect(startDraft).not.toHaveBeenCalled();
      expect(component.startingFromLeague()).toBe(false);
      expect(component.phase()).toBe('setup');
      expect(component.followNotice()).toBe("Draft Mode can't follow an auction draft.");
      expect(component.setupCheck()).toEqual({
        state: 'failed',
        notice: "Draft Mode can't follow an auction draft.",
      });

      // The settings offer the league again: the switch asks it, and saving follows it.
      leagueDraftCall.mockResolvedValue(leagueDraft());
      await run(() =>
        component.checkSetupSync({ platform: 'Yahoo', id: '465.l.9', name: 'Beer League' }),
      );
      expect(component.setupCheck().state).toBe('ok');
      await run(() =>
        component.onSetupConfirmed({
          follow: true,
          draft: setup,
          league: component.leagueSettings()!,
        }),
      );

      expect(startDraft.mock.calls[0][1].draft?.following).toBe(true);
    });

    it("goes to the setup where the league's draft can't be read", async () => {
      startAgainstBoard();
      leagueDraftCall.mockRejectedValue(failure(424));

      const component = await render();

      expect(component.phase()).toBe('setup');
      expect(component.followNotice()).toBe("Yahoo refused access to this league's draft.");
      // Set up by hand, with syncing off, it is drafted by hand: the league stays linked for the
      // settings to switch syncing back on.
      await run(() =>
        component.onSetupConfirmed({
          follow: false,
          draft: setup,
          league: component.leagueSettings()!,
        }),
      );
      expect(startDraft.mock.calls[0][1].draft?.following).toBeUndefined();
      expect(startDraft.mock.calls[0][1].draft?.settings?.yahooSync?.leagueKey).toBe('465.l.9');
    });

    it('follows at once when the setup is confirmed on the page', async () => {
      loaded = { ...projectionWith(handEnteredDraft), data: { ...loaded.data, draft: undefined } };
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      expect(component.phase()).toBe('setup');

      await run(() =>
        component.onSetupConfirmed({ follow: true, draft: setup, league: settings! }),
      );

      expect(leagueDraftCall).toHaveBeenCalledWith('465.l.9');
      expect(component.following()).toBe(true);
      expect(savedDraft()?.following).toBe(true);
      await run(() => component.stopFollowing());
    });

    it('is set up by hand where its settings import the league with syncing switched off', async () => {
      path = '/draft/new/preset/model';
      const component = await render();

      await run(() =>
        component.onSetupConfirmed({
          follow: false,
          draft: setup,
          league: { ...component.leagueSettings()!, yahooSync: settings!.yahooSync },
        }),
      );
      await elapse(0);

      expect(leagueDraftCall).not.toHaveBeenCalled();
      const created = createProjection.mock.calls[0][0].data.draft!;
      expect(created.following).toBeUndefined();
      expect(created.order).toEqual(['team-me', 'team-1']);
      expect(created.settings?.yahooSync?.leagueKey).toBe('465.l.9');
    });

    // The settings are where a new draft's league is set, import included: a Yahoo league
    // imported there with syncing on is one to follow, so the league's board replaces the teams.
    it("is made from the league's board when its settings import the league", async () => {
      path = '/draft/new/preset/model';
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      expect(component.phase()).toBe('setup');

      await run(() =>
        component.onSetupConfirmed({
          follow: true,
          draft: setup,
          league: { ...component.leagueSettings()!, yahooSync: settings!.yahooSync },
        }),
      );

      expect(leagueDraftCall).toHaveBeenCalledWith('465.l.9');
      const created = createProjection.mock.calls[0][0].data.draft!;
      expect(created.following).toBe(true);
      expect(created.order).toEqual(['465.l.9.t.2', '465.l.9.t.1']);
      expect(created.settings?.yahooSync?.leagueKey).toBe('465.l.9');
    });

    it('leaves sync off where no league is linked', async () => {
      path = '/draft/new/preset/model';
      const component = await render();

      await run(() =>
        component.onSetupConfirmed({
          follow: false,
          draft: setup,
          league: component.leagueSettings()!,
        }),
      );

      expect(createProjection.mock.calls[0][0].data.draft?.following).toBeUndefined();
    });

    it('leaves the switch alone when the teams of a started draft are edited', async () => {
      const component = await render();

      await run(() =>
        component.onSetupConfirmed({
          follow: false,
          draft: setup,
          league: component.leagueSettings()!,
        }),
      );

      expect(leagueDraftCall).not.toHaveBeenCalled();
      expect(savedDraft()?.following).toBeUndefined();
    });
  });

  it('keeps trying through a dropped connection but stops when Yahoo refuses', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    await run(() => component.requestFollow());

    leagueDraftCall.mockRejectedValue(failure(0));
    await elapse(5000);
    expect(component.following()).toBe(true);
    expect(component.followNotice()).toBe('Sync unavailable at the moment.');

    leagueDraftCall.mockResolvedValue(leagueDraft());
    await elapse(5000);
    expect(component.followNotice()).toBeNull();

    leagueDraftCall.mockRejectedValue(failure(424));
    await elapse(5000);
    expect(component.following()).toBe(false);
    expect(component.followNotice()).toBe("Yahoo refused access to this league's draft.");
  });

  it('stops when the BFF rejects the request, which it would again next time', async () => {
    leagueDraftCall.mockResolvedValue(leagueDraft());
    const component = await render();
    await run(() => component.requestFollow());

    leagueDraftCall.mockRejectedValue(failure(400));
    await elapse(5000);
    expect(component.following()).toBe(false);
    expect(component.followNotice()).toBe("Couldn't load the Yahoo draft.");
  });

  it('follows nothing for an ESPN league, whose draft shows its picks only once it is over', async () => {
    // Saved following while ESPN drafts were followed: the board opens drafted by hand.
    loaded = projectionWith({
      ...handEnteredDraft,
      settings: {
        ...handEnteredDraft.settings!,
        yahooSync: undefined,
        espnSync: { leagueName: 'Pond League', leagueId: '123', syncedAt: 'then' },
      },
      following: true,
    });
    const component = await render();

    expect(component.followedLeague()).toBeNull();
    expect(component.canFollow()).toBe(false);
    expect(component.following()).toBe(false);
    expect(component.namesUpNextTeam()).toBe(true);
    expect(leagueDraftCall).not.toHaveBeenCalled();
  });

  // React only from here: what Angular's `takeUntilDestroyed`, `timer` and `exhaustMap` gave the
  // poll for free is the page model's own timers and listener now (`startFollowing`), so it is
  // pinned here.

  describe('leaving the page while following', () => {
    it('stops polling: nothing is asked once the page is gone', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const view = await renderView();
      await run(() => view.page().requestFollow());
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);

      view.unmount();
      await elapse(30000);

      expect(leagueDraftCall).toHaveBeenCalledTimes(1);
    });

    it('drops an answer still on its way: nothing on the board changes and nothing is saved', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const view = await renderView();
      const component = view.page();
      await run(() => component.requestFollow());
      const slow = deferred<LeagueDraftResponse>();
      leagueDraftCall.mockReturnValue(slow.promise);
      await elapse(5000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);
      const saves = updateProjection.mock.calls.length;

      view.unmount();
      await act(async () => slow.resolve({ ...leagueDraft([firstPick]), status: 'FINISHED' }));

      expect(component.picks()).toEqual([]);
      expect(component.finished()).toBe(false);
      expect(updateProjection).toHaveBeenCalledTimes(saves);
      await elapse(30000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);
    });

    it('drops a failure still on its way: no notice, and following is not saved off', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const view = await renderView();
      const component = view.page();
      await run(() => component.requestFollow());
      const slow = deferred<LeagueDraftResponse>();
      leagueDraftCall.mockReturnValue(slow.promise);
      await elapse(5000);
      const saves = updateProjection.mock.calls.length;

      view.unmount();
      await act(async () => slow.reject(failure(424)));

      expect(component.followNotice()).toBeNull();
      expect(updateProjection).toHaveBeenCalledTimes(saves);
      expect(savedDraft()?.following).toBe(true);
    });

    it('no longer asks when the tab comes back into view', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const view = await renderView();
      await run(() => view.page().requestFollow());

      view.unmount();
      await run(() => document.dispatchEvent(new Event('visibilitychange')));
      await elapse(0);

      expect(leagueDraftCall).toHaveBeenCalledTimes(1);
    });
  });

  describe('what the BFF answers a poll with', () => {
    it.each([
      {
        status: 404,
        why: 'following switched off on the server',
        notice: "Couldn't load the Yahoo draft.",
      },
      {
        status: 424,
        why: 'Yahoo refusing the league',
        notice: "Yahoo refused access to this league's draft.",
      },
      { status: 400, why: 'a request the BFF rejects', notice: "Couldn't load the Yahoo draft." },
    ])(
      'stops following on a $status ($why), says so, and asks no more',
      async ({ status, notice }) => {
        leagueDraftCall.mockResolvedValue(leagueDraft());
        const view = await renderView();
        const component = view.page();
        await run(() => component.requestFollow());

        leagueDraftCall.mockRejectedValue(failure(status));
        await elapse(5000);

        expect(component.following()).toBe(false);
        expect(component.followNotice()).toBe(notice);
        expect(view.container.querySelector('.follow-status--warn')?.textContent).toContain(notice);
        expect(leagueDraftCall).toHaveBeenCalledTimes(2);
        await elapse(30000);
        expect(leagueDraftCall).toHaveBeenCalledTimes(2);
      },
    );

    it.each([
      { status: 500, why: 'a fault on the server' },
      { status: 0, why: 'a dropped connection' },
    ])(
      'keeps polling through a $status ($why), saying sync is unavailable for now',
      async ({ status }) => {
        leagueDraftCall.mockResolvedValue(leagueDraft());
        const component = await render();
        await run(() => component.requestFollow());

        leagueDraftCall.mockRejectedValue(failure(status));
        await elapse(5000);
        expect(component.following()).toBe(true);
        expect(component.followNotice()).toBe('Sync unavailable at the moment.');
        await elapse(5000);
        expect(leagueDraftCall).toHaveBeenCalledTimes(3);

        leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
        await elapse(5000);
        expect(leagueDraftCall).toHaveBeenCalledTimes(4);
        expect(component.followNotice()).toBeNull();
        expect(component.picks()).toHaveLength(1);
        await run(() => component.stopFollowing());
      },
    );
  });

  describe('following stops on its own', () => {
    it('when a poll finds the league has finished, with no pick new, and asks nothing after', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
      const component = await render();
      await run(() => component.requestFollow());

      leagueDraftCall.mockResolvedValue({ ...leagueDraft([firstPick]), status: 'FINISHED' });
      await elapse(5000);

      expect(component.following()).toBe(false);
      expect(component.finished()).toBe(true);
      expect(savedDraft()?.finishedAt).toBeTruthy();
      expect(savedDraft()?.following).toBeUndefined();
      await elapse(30000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);
    });

    it('when the first answer already holds every pick: no poll is started', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft(picksUpTo(14)));
      const component = await render();

      await run(() => component.requestFollow());

      expect(component.picks()).toHaveLength(14);
      expect(component.following()).toBe(false);
      expect(component.finished()).toBe(true);
      await elapse(30000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);
    });

    it.each<{ what: string; change: Partial<LeagueDraftResponse>; notice: string }>([
      {
        what: 'an auction draft',
        change: { auction: true },
        notice: "Draft Mode can't follow an auction draft.",
      },
      {
        what: "no team of the user's",
        change: {
          teams: [
            { id: '465.l.9.t.2', name: 'Bravo', mine: false },
            { id: '465.l.9.t.1', name: 'Alpha', mine: false },
          ],
        },
        notice: "Couldn't find your team in this Yahoo league.",
      },
      {
        what: 'fewer than two teams',
        change: { teams: [{ id: '465.l.9.t.1', name: 'Alpha', mine: true }] },
        notice: "Couldn't find the teams in this Yahoo league.",
      },
    ])(
      'when a poll answers with $what, saying why and asking nothing after',
      async ({ change, notice }) => {
        leagueDraftCall.mockResolvedValue(leagueDraft());
        const component = await render();
        await run(() => component.requestFollow());

        leagueDraftCall.mockResolvedValue({ ...leagueDraft(), ...change });
        await elapse(5000);

        expect(component.following()).toBe(false);
        expect(component.followNotice()).toBe(notice);
        // The board stays the league's as it last stood.
        expect(component.teams().map((team) => team.name)).toEqual(['Bravo', 'Alpha']);
        expect(savedDraft()?.following).toBeUndefined();
        await elapse(30000);
        expect(leagueDraftCall).toHaveBeenCalledTimes(2);
      },
    );
  });

  describe("the poll's timing", () => {
    it('asks first 5 s after following starts, then every 5 s', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      await run(() => component.requestFollow());
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);

      // The clock also runs in real time here, so each count is read well clear of its mark.
      await elapse(4000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(1);
      await elapse(1000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);
      await elapse(5000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(3);
      await elapse(5000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(4);
      await run(() => component.stopFollowing());
    });

    it('never overtakes a slow answer: nothing more is asked while one is on its way', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      await run(() => component.requestFollow());
      const slow = deferred<LeagueDraftResponse>();
      leagueDraftCall.mockReturnValue(slow.promise);

      await elapse(5000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);
      await elapse(15000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);

      leagueDraftCall.mockResolvedValue(leagueDraft([firstPick]));
      await act(async () => slow.resolve(leagueDraft([firstPick])));
      expect(component.picks()).toHaveLength(1);

      // The count went on meanwhile; the turn after the answer asks again.
      await elapse(5000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(3);
      await run(() => component.stopFollowing());
    });

    it('asks nothing more when the tab comes back while an answer is on its way, and asks 5 s after', async () => {
      leagueDraftCall.mockResolvedValue(leagueDraft());
      const component = await render();
      await run(() => component.requestFollow());
      const slow = deferred<LeagueDraftResponse>();
      leagueDraftCall.mockReturnValue(slow.promise);
      await elapse(5000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);

      await run(() => document.dispatchEvent(new Event('visibilitychange')));
      await elapse(0);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);

      leagueDraftCall.mockResolvedValue(leagueDraft());
      await act(async () => slow.resolve(leagueDraft()));
      // Coming back into view started the count again.
      await elapse(4000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(2);
      await elapse(1000);
      expect(leagueDraftCall).toHaveBeenCalledTimes(3);
      await run(() => component.stopFollowing());
    });
  });
});
