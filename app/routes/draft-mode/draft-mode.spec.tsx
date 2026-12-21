import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useImperativeHandle } from 'react';
import {
  createRoutesStub,
  type NavigateFunction,
  type NavigationType,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { CreateProjectionRequest } from '../../../src/app/api/models/create-projection-request';
import type { DraftState } from '../../../src/app/api/models/draft-state';
import type { ProjectionData } from '../../../src/app/api/models/projection-data';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { UpdateProjectionRequest } from '../../../src/app/api/models/update-projection-request';
import type { Player } from '../../../src/app/models/player.model';
import type { SkaterStats } from '../../../src/app/models/projection.model';
import { buildFlags } from '../../features/build-flags';
import { HttpError } from '../../http/http-error';
import { analytics, reporter } from '../../reporting/reporting';
import { notifications } from '../../shared/toast/notifications';
import type { DraftModePage } from './draft-mode-page';
import type { DraftSetupHandle, DraftSetupProps } from './draft-setup/draft-setup';

/** The calls the page makes (`draft-mode-api.ts`): Angular's mocked services, answering with Promises. */
const calls = vi.hoisted(() => ({
  loadProjection: vi.fn<(id: string) => Promise<unknown>>(),
  getPlayers: vi.fn<() => Promise<unknown>>(),
  listAll: vi.fn<() => Promise<unknown>>(),
  createProjection: vi.fn<(request: CreateProjectionRequest) => Promise<unknown>>(),
  startDraft: vi.fn<(boardId: string, data: ProjectionData, name?: string) => Promise<unknown>>(),
  renameProjection: vi.fn<(id: string, name: string, derived?: boolean) => Promise<unknown>>(),
  updateProjection: vi.fn<(id: string, request: UpdateProjectionRequest) => Promise<unknown>>(),
  leagueDraft: vi.fn<(leagueKey: string) => Promise<unknown>>(),
}));
vi.mock('./draft-mode-api', () => ({ draftModeCalls: calls }));

// The settings are a child Angular's spec mocked (`MockBuilder`), and none of these tests reads
// them: the page's own methods are called instead. Their handle answers the page's Escape as
// settings with no warning open do.
vi.mock('./draft-setup/draft-setup', () => {
  function DraftSetupStub({ ref }: DraftSetupProps) {
    useImperativeHandle(ref, (): DraftSetupHandle => ({
      syncWarning: () => null,
      cancelSyncBreak: () => undefined,
    }));
    return <app-draft-setup />;
  }
  return { DraftSetup: DraftSetupStub };
});

const { DraftModeView } = await import('./draft-mode');
const { useDraftMode } = await import('./use-draft-mode');

/**
 * `render-draft-mode.tsx`, with what these tests also ask of the router: how it got where it is
 * (`replaceUrl` in Angular's `navigate` is a REPLACE here, and no navigation at all leaves the
 * opening POP), and a way to leave the page as a user would.
 */
function renderDraftMode(path: string) {
  let page: DraftModePage | null = null;
  let where = path;
  let how: NavigationType | null = null;
  let go: NavigateFunction | null = null;
  function useRouterSeen() {
    const location = useLocation();
    where = location.pathname + location.search + location.hash;
    how = useNavigationType();
    go = useNavigate();
  }
  function Visit() {
    useRouterSeen();
    const visit = useDraftMode();
    page = visit;
    return <DraftModeView page={visit} />;
  }
  function Elsewhere() {
    useRouterSeen();
    return null;
  }
  const Stub = createRoutesStub([
    { path: '/draft/new/preset/:preset', Component: Visit },
    { path: '/draft/new/board/:board', Component: Visit },
    { path: '/drafts/:id', Component: Visit },
    { path: '*', Component: Elsewhere },
  ]);
  return {
    ...render(<Stub initialEntries={[path]} />),
    /** The page model drawn last: Angular's `fixture.point.componentInstance`. */
    page: (): DraftModePage => {
      if (!page) {
        throw new Error('Draft Mode has not drawn yet');
      }
      return page;
    },
    where: () => where,
    how: () => how,
    leave: async (to: string) => {
      await act(async () => {
        await go?.(to);
      });
    },
  };
}

type Opened = ReturnType<typeof renderDraftMode>;

/** Lets every reply already on its way land, and React draw it: Angular's `whenStable`. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/**
 * Does what Angular's test did to the component, and lets the replies it caused land, as
 * Angular's mocked services answered at once with `of(…)`.
 */
async function doing(action: () => void): Promise<void> {
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The page at `path`, once what it asked for on opening has come back. */
async function open(path: string): Promise<Opened> {
  const view = renderDraftMode(path);
  await settle();
  return view;
}

/** Angular's `expect(navigate).not.toHaveBeenCalled()`: still where it opened, never moved. */
function expectNoNavigation(view: Opened, path: string): void {
  expect(view.where()).toBe(path);
  expect(view.how()).toBe('POP');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** A reply that never comes: what an address the test does not open is answered with. */
const never = () => new Promise<never>(() => undefined);

/** `environment.tiersEnabled`, which the page reads as it is made. */
const flags = buildFlags as { tiersEnabled: boolean };

let notifyError: MockInstance<(message: string) => void>;
let notifyNotice: MockInstance<(message: string) => void>;

beforeEach(() => {
  for (const call of Object.values(calls)) {
    call.mockReset();
  }
  notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
  notifyNotice = vi.spyOn(notifications, 'notice').mockImplementation(() => undefined);
  vi.spyOn(analytics, 'capture').mockImplementation(() => undefined);
});

const draft: DraftState = {
  teams: [
    { id: 'team-me', name: 'My Team', mine: true },
    { id: 'team-1', name: 'Team 1', mine: false },
  ],
  order: ['team-me', 'team-1'],
  picks: [],
};

describe('Draft Mode', () => {
  const players: Player[] = [
    { id: 1, type: 'skater', name: 'McDavid', positions: new Set(['C']), stats: {} as SkaterStats },
    { id: 2, type: 'skater', name: 'Makar', positions: new Set(['D']), stats: {} as SkaterStats },
  ];

  const projection: ProjectionResponse = {
    id: 'p1',
    kind: 'draft',
    name: 'My Projection',
    season: '20262027',
    autoNamed: true,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    data: {
      settings: {
        scoringType: 'category',
        statWeights: { goals: 5 },
        activeScoringColumns: ['goals'],
        activeUtilityColumns: ['gp'],
        scaleSettings: {},
        decimalSettings: { goals: 0 },
        useDefaultDecimals: false,
        leagueSize: 12,
        rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 1, util: 1, bn: 1, g: 1 },
        minGoalieGames: 25,
      },
      players: [
        {
          playerId: 1,
          type: 'skater',
          stats: {
            utility: { gp: 82 },
            scoring: {
              stpg: 0,
              stpa: 0,
              stp: 0,
              hatTricks: 0,
              defPoints: 0,
              shifts: 0,
              toi: 0,
              goals: 60,
            },
          },
        },
        {
          playerId: 2,
          type: 'skater',
          stats: {
            utility: { gp: 82 },
            scoring: {
              stpg: 0,
              stpa: 0,
              stp: 0,
              hatTricks: 0,
              defPoints: 0,
              shifts: 0,
              toi: 0,
              goals: 20,
            },
          },
        },
      ],
    },
  };

  let loadedProjection: ProjectionResponse = projection;
  let loadFailure: Error | null = null;

  beforeEach(() => {
    loadedProjection = projection;
    loadFailure = null;
    calls.loadProjection.mockImplementation(() =>
      loadFailure ? Promise.reject(loadFailure) : Promise.resolve(loadedProjection),
    );
    calls.getPlayers.mockResolvedValue(players);
    calls.listAll.mockResolvedValue([]);
    calls.updateProjection.mockResolvedValue(projection);
    calls.renameProjection.mockImplementation((id, name) => Promise.resolve({ id, name }));
    calls.startDraft.mockResolvedValue({ id: 'd1', name: 'Projection p1' });
  });

  // A draft's address opened by an account that does not hold it (deleted, or someone else's) is
  // answered 404. That is not a fault to report, and "try again" would never work.
  it('says a draft is not in this account, without reporting it, when the server has none', async () => {
    loadFailure = new HttpError(404, '/api/v1/projections/p1');

    const view = await open('/drafts/p1');

    expect(notifyNotice).toHaveBeenCalledWith(expect.stringContaining("isn't in this account"));
    expect(notifyError).not.toHaveBeenCalled();
    expect(view.where()).toBe('/projections');
    expect(view.how()).toBe('PUSH');
    expect(view.page().loaded()).toBe(false);
  });

  it('reports a draft that fails to load for any other reason', async () => {
    loadFailure = new HttpError(500, '/api/v1/projections/p1');

    await open('/drafts/p1');

    expect(notifyError).toHaveBeenCalledWith("Couldn't load the draft. Please try again.");
    expect(notifyNotice).not.toHaveBeenCalled();
  });

  /**
   * The tier strip answers the question a manager is actually asking mid-draft: how much of the
   * best tier left at each position is still on the board. What matters is that it counts only
   * undrafted players and that it goes quiet when the feature is off.
   */
  it('renames the draft to what its owner typed, which no sync may then overwrite', async () => {
    const page = (await open('/drafts/p1')).page();

    await doing(() => page.startRename());
    await doing(() => page.renameValue.set('  Mock #3  '));
    await doing(() => page.saveRename());

    // Not derived: a name the user typed is theirs, and a clash is reported rather than numbered.
    expect(calls.renameProjection).toHaveBeenCalledWith('p1', 'Mock #3');
    expect(page.draftName()).toEqual('Mock #3');
    expect(page.isRenaming()).toBe(false);
  });

  it('says when another draft holds that name, and keeps the input open', async () => {
    calls.renameProjection.mockRejectedValueOnce(new HttpError(409, '/api/v1/projections/p1/name'));
    const page = (await open('/drafts/p1')).page();

    await doing(() => page.startRename());
    await doing(() => page.renameValue.set('Taken'));
    await doing(() => page.saveRename());

    expect(page.renameError()).toEqual('You already have a draft with that name.');
    expect(page.isRenaming()).toBe(true);
  });

  describe('tiers', () => {
    const originalFlag = buildFlags.tiersEnabled;

    beforeEach(() => {
      flags.tiersEnabled = true;
    });

    afterEach(() => {
      flags.tiersEnabled = originalFlag;
    });

    it('reports nothing while the feature is off', async () => {
      flags.tiersEnabled = false;
      const page = (await open('/drafts/p1')).page();
      await doing(() => page.applySetup(draft));

      expect(page.tierStrip()).toEqual([]);
      expect(page.tierBadges().size).toBe(0);
    });

    it('counts the best tier left at each position', async () => {
      const page = (await open('/drafts/p1')).page();
      await doing(() => page.applySetup(draft));

      const byPosition = new Map(page.tierStrip().map((entry) => [entry.position, entry]));
      expect(byPosition.get('C')?.remaining).toBe(1);
      expect(byPosition.get('D')?.remaining).toBe(1);
    });

    it('drops a drafted player out of the count', async () => {
      const page = (await open('/drafts/p1')).page();
      await doing(() => page.applySetup(draft));

      await doing(() => page.draftCurrent(2));

      expect(page.tierStrip().some((entry) => entry.position === 'D')).toBe(false);
    });

    it('marks a position the roster has no room for', async () => {
      const page = (await open('/drafts/p1')).page();
      await doing(() =>
        page.onSetupConfirmed({
          follow: false,
          draft,
          league: {
            ...page.leagueSettings()!,
            rosterSlots: { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, util: 0, bn: 0, g: 0 },
          },
        }),
      );

      const defense = page.tierStrip().find((entry) => entry.position === 'D');
      expect(defense?.needed).toBe(false);
    });

    it('counts a forward flex slot as room for a centre but not for a defenceman', async () => {
      const page = (await open('/drafts/p1')).page();
      await doing(() =>
        page.onSetupConfirmed({
          follow: false,
          draft,
          league: {
            ...page.leagueSettings()!,
            rosterSlots: { c: 0, lw: 0, rw: 0, w: 0, f: 1, d: 0, util: 0, bn: 0, g: 0 },
          },
        }),
      );

      const byPosition = new Map(page.tierStrip().map((entry) => [entry.position, entry]));
      expect(byPosition.get('C')?.needed).toBe(true);
      expect(byPosition.get('D')?.needed).toBe(false);
    });
  });

  it('shows the projected stats in the available list until they are switched off', async () => {
    const page = (await open('/drafts/p1')).page();

    expect(page.showStats()).toBe(true);
  });

  it('starts in setup when the projection has no draft', async () => {
    const page = (await open('/drafts/p1')).page();

    expect(page.phase()).toEqual('setup');
  });

  // The setup is a popup over the board. Once there is a board to play, it closes onto it.
  it('closes the setup onto a board that can be played, changing nothing', async () => {
    const view = await open('/drafts/p1');
    const page = view.page();
    await doing(() => page.applySetup(draft));
    calls.updateProjection.mockClear();

    await doing(() => page.editTeams());
    expect(page.setupShown()).toBe(true);
    await doing(() => page.dismissSetup());
    expect(page.setupShown()).toBe(false);

    await doing(() => page.editTeams());
    await doing(() => page.cancelSetup());
    expect(page.setupShown()).toBe(false);
    expectNoNavigation(view, '/drafts/p1');
    expect(calls.updateProjection).not.toHaveBeenCalled();
  });

  it('applies a setup, enters the draft phase and persists', async () => {
    const page = (await open('/drafts/p1')).page();

    await doing(() => page.applySetup(draft));

    expect(page.phase()).toEqual('draft');
    expect(page.isMyPick()).toBe(true);
    expect(calls.updateProjection).toHaveBeenCalled();
  });

  // Draft mode never edits a player's stats, so re-uploading ~0.5 MB of rows on every pick was
  // pure waste — and the upload that fails on a slow connection.
  it('persists the draft without re-sending the player rows', async () => {
    const page = (await open('/drafts/p1')).page();

    await doing(() => page.applySetup(draft));

    const sent = calls.updateProjection.mock.calls[0][1];
    expect(sent.data.players).toBeUndefined();
    expect(sent.data.settings).toBeDefined();
  });

  it('applies the roster slots chosen in setup', async () => {
    const page = (await open('/drafts/p1')).page();

    await doing(() =>
      page.onSetupConfirmed({
        follow: false,
        draft,
        league: {
          ...page.leagueSettings()!,
          rosterSlots: { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, util: 0, bn: 0, g: 0 },
        },
      }),
    );

    expect(page.rosterSlots()).toEqual({
      c: 1,
      lw: 0,
      rw: 0,
      w: 0,
      f: 0,
      d: 0,
      util: 0,
      bn: 0,
      g: 0,
    });
    expect(page.totalSlots()).toEqual(1);
    expect(page.phase()).toEqual('draft');
  });

  it("ranks a draft by the league it holds rather than the projection's", async () => {
    const withLeague: ProjectionResponse = {
      ...projection,
      data: {
        ...projection.data,
        draft: {
          ...draft,
          settings: {
            scoringType: 'category',
            statWeights: {},
            activeScoringColumns: ['goals'],
            activeUtilityColumns: ['gp'],
            leagueSize: 6,
            rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 2, util: 0, bn: 1, g: 1 },
          },
        },
      },
    };
    loadedProjection = withLeague;
    const page = (await open('/drafts/p1')).page();

    expect(page.scoringType()).toEqual('category');
    expect(page.leagueSize()).toEqual(6);
    expect(page.scoreHeading()).toEqual('Z-Score');
  });

  it('confirms before finishing, and stays on the board', async () => {
    const view = await open('/drafts/p1');
    const page = view.page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.requestFinishDraft());
    expect(page.confirmingFinish()).toBe(true);
    expectNoNavigation(view, '/drafts/p1');

    await doing(() => page.cancelFinish());
    expect(page.confirmingFinish()).toBe(false);
    expectNoNavigation(view, '/drafts/p1');

    await doing(() => page.requestFinishDraft());
    await doing(() => page.finishDraft());
    expect(page.confirmingFinish()).toBe(false);
    expect(page.finished()).toBe(true);
    expectNoNavigation(view, '/drafts/p1');
  });

  it('says so when saving the finished draft fails', async () => {
    const view = await open('/drafts/p1');
    const page = view.page();
    await doing(() => page.applySetup(draft));
    calls.updateProjection.mockRejectedValueOnce(new Error('offline'));

    await doing(() => page.requestFinishDraft());
    await doing(() => page.finishDraft());

    expectNoNavigation(view, '/drafts/p1');
    expect(page.saveStatus()).toEqual('error');
  });

  it('stamps finishedAt and marks the draft finished on finish', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    expect(page.finished()).toBe(false);

    await doing(() => page.requestFinishDraft());
    await doing(() => page.finishDraft());

    expect(page.draft()?.finishedAt).toEqual(expect.any(String));
    expect(page.finished()).toBe(true);
  });

  it('confirms before finishing even when the board is complete', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() =>
      page.onSetupConfirmed({
        follow: false,
        draft,
        league: {
          ...page.leagueSettings()!,
          rosterSlots: { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, util: 0, bn: 0, g: 0 },
        },
      }),
    );

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));
    expect(page.isComplete()).toBe(true);

    await doing(() => page.requestFinishDraft());
    expect(page.confirmingFinish()).toBe(true);
    expect(page.finished()).toBe(false);

    await doing(() => page.finishDraft());
    expect(page.confirmingFinish()).toBe(false);
    expect(page.finished()).toBe(true);
  });

  it('reopens a finished draft on any pick edit, including a swap that stays full', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() =>
      page.onSetupConfirmed({
        follow: false,
        draft,
        league: {
          ...page.leagueSettings()!,
          rosterSlots: { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, util: 0, bn: 0, g: 0 },
        },
      }),
    );
    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));
    await doing(() => page.finishDraft());
    expect(page.finished()).toBe(true);

    // Even a swap that leaves every slot filled reopens the draft.
    await doing(() => page.startEditPick(1));
    await doing(() => page.replacePick(99));
    expect(page.isComplete()).toBe(true);
    expect(page.finished()).toBe(false);
    expect(page.draft()?.finishedAt).toBeFalsy();
  });

  it('drafts the next pick, removes them from available and advances the order', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));

    expect(page.roster().slots.find((slot) => slot.playerId === 1)?.slotKey).toEqual('c');
    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([2]);
    expect(page.draftedCount()).toEqual(1);
    expect(page.pickNumber()).toEqual(2);
    expect(page.upNextTeam()?.id).toEqual('team-1');
    expect(page.isMyPick()).toBe(false);
  });

  it('filters on several positions at once and falls back to all when none are left', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.togglePositionFilter('C'));

    expect(page.selectedPositions()).toEqual(['C']);
    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([1]);

    await doing(() => page.togglePositionFilter('D'));

    expect(page.selectedPositions()).toEqual(['C', 'D']);
    expect(
      page
        .available()
        .map((sp) => sp.projection.playerId)
        .sort((first, second) => first - second),
    ).toEqual([1, 2]);

    await doing(() => page.togglePositionFilter('C'));

    expect(page.selectedPositions()).toEqual(['D']);
    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([2]);

    await doing(() => page.togglePositionFilter('D'));

    expect(page.selectedPositions()).toEqual(['ALL']);
    expect(
      page
        .available()
        .map((sp) => sp.projection.playerId)
        .sort((first, second) => first - second),
    ).toEqual([1, 2]);
  });

  it('picks every skater position with "All skaters", each of them removable after', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.togglePositionFilter('SKATER'));

    expect(page.selectedPositions()).toEqual(['C', 'LW', 'RW', 'D']);
    expect(page.available()).toHaveLength(2);

    await doing(() => page.togglePositionFilter('C'));

    expect(page.selectedPositions()).toEqual(['LW', 'RW', 'D']);
    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([2]);

    // Not every skater is picked any more, so the shortcut picks them all again.
    await doing(() => page.togglePositionFilter('SKATER'));

    expect(page.selectedPositions()).toEqual(['C', 'LW', 'RW', 'D']);

    await doing(() => page.togglePositionFilter('SKATER'));

    expect(page.selectedPositions()).toEqual(['ALL']);
  });

  /**
   * The number beside a row is the player's place on the whole board. It used to be his place in
   * the list on screen, so Porter Martone read 1 when searched for and 157 when scrolled to.
   */
  it('keeps a searched player at his place on the board', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.searchTerm.set('makar'));

    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([2]);
    expect(page.boardRanks().get(2)).toEqual(2);
  });

  it("keeps a player's place on the board under the position chips", async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.togglePositionFilter('D'));

    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([2]);
    expect(page.boardRanks().get(2)).toEqual(2);
  });

  it("keeps a player's place on the board once the players above him are drafted", async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));

    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([2]);
    expect(page.boardRanks().get(2)).toEqual(2);
  });

  it('drops the other positions when All is picked', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.togglePositionFilter('C'));
    await doing(() => page.togglePositionFilter('D'));
    await doing(() => page.togglePositionFilter('ALL'));

    expect(page.selectedPositions()).toEqual(['ALL']);
  });

  it('attributes a pick to the next team and undoes the last pick', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));

    expect(page.available().length).toEqual(0);
    expect(page.draftedCount()).toEqual(1);
    expect(page.roster().slots.find((slot) => slot.playerId === 2)).toBeUndefined();

    await doing(() => page.undoLast());

    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([2]);
    expect(page.pickNumber()).toEqual(2);
  });

  it('names the team up next when the board is not following a league', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    expect(page.awaitingLeagueDraft()).toBe(false);
    expect(page.upNextTeam()?.name).toEqual('My Team');
  });

  it('shows only my own roster', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));

    expect(page.roster().slots.find((slot) => slot.playerId === 1)).toBeDefined();
    expect(page.roster().slots.find((slot) => slot.playerId === 2)).toBeUndefined();
  });

  it('groups picks into rounds, newest round and pick first', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));
    await doing(() => page.draftCurrent(3));

    const rounds = page.pickRounds();
    expect(rounds.map((round) => round.round)).toEqual([2, 1]);
    expect(rounds[0].picks.map((entry) => entry.overall)).toEqual([3]);
    expect(rounds[1].picks.map((entry) => entry.overall)).toEqual([2, 1]);
    expect(rounds[1].picks[0].mine).toBe(false);
    expect(rounds[1].picks[1].mine).toBe(true);
  });

  it('replaces a player at a specific pick and frees the old one', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));

    await doing(() => page.startEditPick(1));
    await doing(() => page.replacePick(99));

    expect(page.picks()[0]).toEqual({ playerId: 99, teamId: 'team-me' });
    expect(page.picks()[1]).toEqual({ playerId: 2, teamId: 'team-1' });
    expect(page.editingPick()).toBeNull();
    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([1]);
  });

  it('removes a pick and shifts later picks up, re-attributing by position', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));
    await doing(() => page.draftCurrent(3));

    await doing(() => page.removePick(1));

    expect(page.picks()).toEqual([
      { playerId: 2, teamId: 'team-me' },
      { playerId: 3, teamId: 'team-1' },
    ]);
    expect(page.available().map((sp) => sp.projection.playerId)).toEqual([1]);
  });

  it('asks before removing an earlier pick and lists the shifts', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));
    await doing(() => page.draftCurrent(3));

    await doing(() => page.requestRemovePick(1));

    expect(page.pendingRemoval()).toEqual(1);
    expect(page.picks().length).toEqual(3);
    const preview = page.removalPreview();
    expect(preview?.changes.length).toEqual(2);
    expect(preview?.changes[0].playerId).toEqual(2);
    expect(preview?.changes[0].oldOverall).toEqual(2);
    expect(preview?.changes[0].newOverall).toEqual(1);
    expect(preview?.changes[0].oldTeamName).toEqual('Team 1');
    expect(preview?.changes[0].newTeamName).toEqual('My Team');
    expect(preview?.changes[0].affectsMine).toBe(true);
    expect(preview?.changes[1].affectsMine).toBe(false);

    await doing(() => page.confirmRemovePick());

    expect(page.pendingRemoval()).toBeNull();
    expect(page.picks()).toEqual([
      { playerId: 2, teamId: 'team-me' },
      { playerId: 3, teamId: 'team-1' },
    ]);
  });

  it('removes the last pick directly without confirmation', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));
    await doing(() => page.draftCurrent(3));

    await doing(() => page.requestRemovePick(3));

    expect(page.pendingRemoval()).toBeNull();
    expect(page.picks().length).toEqual(2);
  });

  it('shows my roster even when I am not first in the order', async () => {
    const page = (await open('/drafts/p1')).page();
    await doing(() =>
      page.applySetup({
        teams: [
          { id: 'team-1', name: 'Team 1', mine: false },
          { id: 'team-me', name: 'My Team', mine: true },
        ],
        order: ['team-1', 'team-me'],
        picks: [],
      }),
    );

    await doing(() => page.draftCurrent(1));
    await doing(() => page.draftCurrent(2));

    expect(page.roster().slots.find((slot) => slot.playerId === 2)).toBeDefined();
    expect(page.roster().slots.find((slot) => slot.playerId === 1)).toBeUndefined();
  });

  /**
   * What the port to React had to build again, which Angular's spec could not see: a field and a
   * dialog given the focus by hand, the document's Escape, and replies dropped once the page is
   * left (`takeUntilDestroyed` in Angular).
   */
  describe('as React draws it', () => {
    it('opens a saved draft on its board, and drafts the player whose Draft is pressed', async () => {
      loadedProjection = { ...projection, data: { ...projection.data, draft } };
      const user = userEvent.setup();
      const view = await open('/drafts/p1');

      expect(screen.getByRole('button', { name: 'Rename draft' }).textContent).toContain(
        'My Projection',
      );
      expect(screen.getByText('My Team')).toBeTruthy();
      expect(view.page().phase()).toBe('draft');

      await user.click(screen.getByRole('button', { name: 'Draft: McDavid' }));
      await settle();

      expect(view.page().picks()).toEqual([{ playerId: 1, teamId: 'team-me' }]);
      expect(calls.updateProjection).toHaveBeenCalledOnce();
      expect(view.page().saveStatus()).toBe('saved');
      expect(screen.getByText('Saved')).toBeTruthy();
    });

    it('gives the rename field the focus as it appears, holding the name to edit', async () => {
      const user = userEvent.setup();
      const page = (await open('/drafts/p1')).page();
      await doing(() => page.applySetup(draft));

      await user.click(screen.getByRole('button', { name: 'Rename draft' }));

      const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Draft name' });
      expect(document.activeElement).toBe(field);
      expect(field.value).toBe('My Projection');
    });

    it('gives the setup the focus as it opens over the board', async () => {
      const user = userEvent.setup();
      const page = (await open('/drafts/p1')).page();
      await doing(() => page.applySetup(draft));
      expect(screen.queryByRole('dialog')).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Settings' }));

      expect(page.setupShown()).toBe(true);
      expect(document.activeElement).toBe(screen.getByRole('dialog'));
    });

    it('closes what is open on Escape pressed anywhere on the page', async () => {
      const user = userEvent.setup();
      const page = (await open('/drafts/p1')).page();
      await doing(() => page.applySetup(draft));

      await doing(() => page.editTeams());
      await user.keyboard('{Escape}');
      expect(page.setupShown()).toBe(false);

      await doing(() => page.requestFinishDraft());
      await user.keyboard('{Escape}');
      expect(page.confirmingFinish()).toBe(false);
    });

    it('leaves an Escape pressed with a modifier held alone, as keydown.escape does', async () => {
      const user = userEvent.setup();
      const page = (await open('/drafts/p1')).page();
      await doing(() => page.applySetup(draft));

      await doing(() => page.requestFinishDraft());
      await user.keyboard('{Shift>}{Escape}{/Shift}');
      expect(page.confirmingFinish()).toBe(true);

      await doing(() => page.editTeams());
      await user.keyboard('{Shift>}{Escape}{/Shift}');
      expect(page.setupShown()).toBe(true);
    });

    it('drops a reply that lands after the page has been left: no toast, no navigation', async () => {
      const slow = deferred<ProjectionResponse>();
      calls.loadProjection.mockReturnValue(slow.promise);
      const view = await open('/drafts/p1');

      await view.leave('/elsewhere');
      expect(view.where()).toBe('/elsewhere');
      await doing(() => slow.reject(new HttpError(404, '/api/v1/projections/p1')));

      expect(view.where()).toBe('/elsewhere');
      expect(notifyNotice).not.toHaveBeenCalled();
      expect(notifyError).not.toHaveBeenCalled();
    });

    it('drops a load that lands after the page is gone, drawing and saving nothing', async () => {
      const slow = deferred<ProjectionResponse>();
      calls.loadProjection.mockReturnValue(slow.promise);
      const view = await open('/drafts/p1');
      const page = view.page();

      view.unmount();
      await doing(() => slow.resolve({ ...projection, data: { ...projection.data, draft } }));

      expect(page.loaded()).toBe(false);
      expect(page.draft()).toBeNull();
      expect(calls.updateProjection).not.toHaveBeenCalled();
    });
  });
});

describe('Draft Mode — available pagination', () => {
  const manyPlayers: Player[] = Array.from({ length: 120 }, (_, i) => ({
    id: i + 1,
    type: 'skater',
    name: `Player ${i + 1}`,
    positions: new Set(['C']),
    stats: {} as SkaterStats,
  }));

  const bigProjection: ProjectionResponse = {
    id: 'p2',
    kind: 'draft',
    name: 'Big Board',
    season: '20262027',
    autoNamed: true,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    data: {
      settings: {
        scoringType: 'category',
        statWeights: { goals: 5 },
        activeScoringColumns: ['goals'],
        activeUtilityColumns: ['gp'],
        scaleSettings: {},
        decimalSettings: { goals: 0 },
        useDefaultDecimals: false,
        leagueSize: 12,
        rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 1, util: 1, bn: 1, g: 1 },
        minGoalieGames: 25,
      },
      players: manyPlayers.map((player, i) => ({
        playerId: player.id,
        type: 'skater' as const,
        stats: {
          utility: { gp: 82 },
          scoring: {
            stpg: 0,
            stpa: 0,
            stp: 0,
            hatTricks: 0,
            defPoints: 0,
            shifts: 0,
            toi: 0,
            goals: 120 - i,
          },
        },
      })),
    },
  };

  beforeEach(() => {
    calls.getPlayers.mockResolvedValue(manyPlayers);
    calls.loadProjection.mockResolvedValue(bigProjection);
    calls.updateProjection.mockResolvedValue(bigProjection);
  });

  it('defaults to 50 players per page and reveals more on show more', async () => {
    const page = (await open('/drafts/p2')).page();
    await doing(() => page.applySetup(draft));

    expect(page.available().length).toEqual(120);
    expect(page.pageSize()).toEqual(50);
    expect(page.visibleAvailable().length).toEqual(50);
    expect(page.hasMoreAvailable()).toBe(true);

    await doing(() => page.showMore());

    expect(page.visibleAvailable().length).toEqual(100);
    expect(page.hasMoreAvailable()).toBe(true);

    await doing(() => page.showMore());

    expect(page.visibleAvailable().length).toEqual(120);
    expect(page.hasMoreAvailable()).toBe(false);
  });

  it('resets to the first page when the position filter changes', async () => {
    const page = (await open('/drafts/p2')).page();
    await doing(() => page.applySetup(draft));
    await doing(() => page.showMore());
    await doing(() => page.showMore());
    expect(page.visibleAvailable().length).toEqual(120);

    await doing(() => page.togglePositionFilter('C'));

    expect(page.visibleAvailable().length).toEqual(50);
  });

  it('honors a user-chosen page size', async () => {
    const page = (await open('/drafts/p2')).page();
    await doing(() => page.applySetup(draft));

    await doing(() => page.pageSize.set(200));
    expect(page.visibleAvailable().length).toEqual(120);
    expect(page.hasMoreAvailable()).toBe(false);

    await doing(() => page.pageSize.set(50));
    expect(page.visibleAvailable().length).toEqual(50);
    expect(page.hasMoreAvailable()).toBe(true);
  });
});

describe('Draft Mode — finished draft', () => {
  const players: Player[] = [
    { id: 1, type: 'skater', name: 'McDavid', positions: new Set(['C']), stats: {} as SkaterStats },
    { id: 2, type: 'skater', name: 'Makar', positions: new Set(['D']), stats: {} as SkaterStats },
  ];

  const finishedProjection: ProjectionResponse = {
    id: 'p1',
    kind: 'draft',
    name: 'My Projection',
    season: '20262027',
    autoNamed: true,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    data: {
      settings: {
        scoringType: 'category',
        statWeights: { goals: 5 },
        activeScoringColumns: ['goals'],
        activeUtilityColumns: ['gp'],
        scaleSettings: {},
        decimalSettings: { goals: 0 },
        useDefaultDecimals: false,
        leagueSize: 12,
        rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 1, util: 1, bn: 1, g: 1 },
        minGoalieGames: 25,
      },
      players: [
        {
          playerId: 1,
          type: 'skater',
          stats: {
            utility: { gp: 82 },
            scoring: {
              stpg: 0,
              stpa: 0,
              stp: 0,
              hatTricks: 0,
              defPoints: 0,
              shifts: 0,
              toi: 0,
              goals: 60,
            },
          },
        },
        {
          playerId: 2,
          type: 'skater',
          stats: {
            utility: { gp: 82 },
            scoring: {
              stpg: 0,
              stpa: 0,
              stp: 0,
              hatTricks: 0,
              defPoints: 0,
              shifts: 0,
              toi: 0,
              goals: 20,
            },
          },
        },
      ],
      draft: {
        teams: [
          { id: 'team-me', name: 'My Team', mine: true },
          { id: 'team-1', name: 'Team 1', mine: false },
        ],
        order: ['team-me', 'team-1'],
        picks: [{ playerId: 1, teamId: 'team-me' }],
        finishedAt: '2026-07-15T10:00:00.000Z',
      },
    },
  };

  beforeEach(() => {
    calls.getPlayers.mockResolvedValue(players);
    calls.loadProjection.mockResolvedValue(finishedProjection);
    calls.updateProjection.mockResolvedValue(finishedProjection);
  });

  /**
   * The board is the board, whatever state the draft is in. A finished draft opens on it with the
   * picks it was left with.
   */
  it('opens a finished draft on the board, with the picks it was left with', async () => {
    const page = (await open('/drafts/p1')).page();

    expect(page.finished()).toBe(true);
    expect(page.phase()).toEqual('draft');
    expect(page.picks()).toHaveLength(1);
  });

  it('reopens the draft when a pick is removed', async () => {
    const page = (await open('/drafts/p1')).page();

    await doing(() => page.undoLast());

    expect(page.finished()).toBe(false);
    expect(page.draft()?.finishedAt).toBeFalsy();
  });
});

/**
 * A preset draft is not saved until its setup is confirmed. Start used to create the board first,
 * and backing out of the setup left an empty board behind for every press.
 */
describe('Draft Mode — a preset draft not saved yet', () => {
  const players: Player[] = [
    { id: 1, type: 'skater', name: 'McDavid', positions: new Set(['C']), stats: {} as SkaterStats },
  ];

  let presetParam = 'model';
  const openPreset = () => open(`/draft/new/preset/${presetParam}`);

  beforeEach(() => {
    presetParam = 'model';
    calls.getPlayers.mockResolvedValue(players);
    calls.createProjection.mockResolvedValue({ id: 'model1' });
    // The draft once created opens at its own address, as a page of its own whose load these
    // tests do not follow.
    calls.loadProjection.mockImplementation(never);
    calls.renameProjection.mockImplementation((id, name) => Promise.resolve({ id, name }));
    calls.startDraft.mockResolvedValue({ id: 'd1', name: 'Projection p1' });
    calls.listAll.mockResolvedValue([]);
  });

  it('opens on the setup with nothing loaded or saved', async () => {
    const page = (await openPreset()).page();

    expect(page.loaded()).toBe(true);
    expect(page.phase()).toEqual('setup');
    expect(page.draftName()).toEqual('AI Projection');
    // Angular's link is the commands array `['/draft']`; React's is the path.
    expect(page.exitLink).toEqual('/draft');
    expect(calls.loadProjection).not.toHaveBeenCalled();
    expect(calls.createProjection).not.toHaveBeenCalled();
    expect(calls.updateProjection).not.toHaveBeenCalled();
  });

  // There is no board under a new draft's setup yet, so it cannot be closed onto one: Cancel
  // leaves for the drafts, and nothing was saved to leave behind.
  it('keeps the setup up until it is confirmed, and Cancel leaves the page', async () => {
    const view = await openPreset();
    const page = view.page();

    await doing(() => page.dismissSetup());
    expect(page.setupShown()).toBe(true);

    await doing(() => page.cancelSetup());
    expect(view.where()).toBe('/draft');
    expect(view.how()).toBe('PUSH');
    expect(calls.createProjection).not.toHaveBeenCalled();
  });

  // The setup covers the heading, so a draft not saved yet is named in the setup.
  it('creates the draft under the name typed in its setup', async () => {
    const page = (await openPreset()).page();

    await doing(() =>
      page.onSetupConfirmed({
        follow: false,
        draft,
        league: page.leagueSettings()!,
        name: 'Mock #3',
      }),
    );

    expect(calls.createProjection.mock.calls[0][0].name).toEqual('Mock #3');
    expect(page.draftName()).toEqual('Mock #3');
  });

  // The league is set in the setup, which saves nothing until it is confirmed.
  it('creates the board with the league set in its setup', async () => {
    const page = (await openPreset()).page();
    expect(page.scoringType()).toEqual('points');

    await doing(() =>
      page.onSetupConfirmed({
        follow: false,
        draft,
        league: { ...page.leagueSettings()!, scoringType: 'category', leagueSize: 8 },
      }),
    );

    const request = calls.createProjection.mock.calls[0][0];
    expect(request.data.draft?.settings?.scoringType).toEqual('category');
    expect(request.data.draft?.settings?.leagueSize).toEqual(8);
    // The board itself keeps a new projection's defaults.
    expect(request.data.settings.scoringType).toEqual('points');
  });

  it('creates the board with its setup once confirmed, then opens the board', async () => {
    const view = await openPreset();
    const page = view.page();

    await doing(() =>
      page.onSetupConfirmed({
        follow: false,
        draft,
        league: {
          ...page.leagueSettings()!,
          rosterSlots: { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, util: 0, bn: 0, g: 0 },
        },
      }),
    );

    expect(calls.createProjection).toHaveBeenCalledOnce();
    const request = calls.createProjection.mock.calls[0][0];
    expect(request.kind).toEqual('draft');
    expect(request.source).toEqual('model');
    expect(request.data.players).toEqual([]);
    expect(request.data.draft).toEqual({ ...draft, settings: expect.any(Object) });
    expect(request.data.draft?.settings?.rosterSlots).toEqual({
      c: 1,
      lw: 0,
      rw: 0,
      w: 0,
      f: 0,
      d: 0,
      util: 0,
      bn: 0,
      g: 0,
    });
    expect(view.where()).toBe('/drafts/model1');
    expect(view.how()).toBe('REPLACE');
  });

  it('creates one board however often the setup is confirmed while it saves', async () => {
    calls.createProjection.mockImplementation(never);
    const page = (await openPreset()).page();

    await doing(() =>
      page.onSetupConfirmed({ follow: false, draft, league: page.leagueSettings()! }),
    );
    await doing(() =>
      page.onSetupConfirmed({ follow: false, draft, league: page.leagueSettings()! }),
    );

    expect(calls.createProjection).toHaveBeenCalledOnce();
  });

  it('stays on the setup and says so when the board cannot be created', async () => {
    calls.createProjection.mockRejectedValue(new Error('boom'));
    const view = await openPreset();
    const page = view.page();

    await doing(() =>
      page.onSetupConfirmed({ follow: false, draft, league: page.leagueSettings()! }),
    );

    expect(notifyError).toHaveBeenCalledWith("Couldn't start the draft. Please try again.");
    expect(page.phase()).toEqual('setup');
    expect(page.saveStatus()).toEqual('idle');
    expectNoNavigation(view, '/draft/new/preset/model');
  });

  it('says what a refused draft actually needs, rather than telling anyone to retry', async () => {
    calls.createProjection.mockRejectedValue(new HttpError(403, '/api/v1/projections'));
    const page = (await openPreset()).page();

    await doing(() =>
      page.onSetupConfirmed({ follow: false, draft, league: page.leagueSettings()! }),
    );

    expect(notifyError).toHaveBeenCalledWith(expect.stringContaining('part of Premium'));
  });

  it('goes back to the start page for a preset it does not know', async () => {
    presetParam = 'nonsense';
    const view = await openPreset();

    expect(view.where()).toBe('/draft');
    expect(view.how()).toBe('PUSH');
  });
});

/**
 * A draft against one of the user's own boards, before anything is saved for it. The board is
 * read for its numbers and its settings and is never written to; the draft is created — as a
 * copy, on the server — once the setup is confirmed, so a board can be drafted against as often
 * as its owner likes and a setup someone backs out of leaves nothing behind.
 */
describe('Draft Mode — a draft against a board, not saved yet', () => {
  const players: Player[] = [
    { id: 1, type: 'skater', name: 'McDavid', positions: new Set(['C']), stats: {} as SkaterStats },
  ];

  const board: ProjectionResponse = {
    id: 'p1',
    kind: 'projection',
    name: 'My league',
    season: '20262027',
    autoNamed: false,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    data: {
      settings: {
        scoringType: 'points',
        statWeights: { goals: 4 },
        activeScoringColumns: ['goals'],
        activeUtilityColumns: ['gp'],
        scaleSettings: {},
        decimalSettings: { goals: 0 },
        useDefaultDecimals: true,
        leagueSize: 12,
      },
      players: [
        { playerId: 1, type: 'skater', stats: { utility: { gp: 82 }, scoring: { goals: 60 } } },
      ],
    },
  };

  const openBoard = () => open('/draft/new/board/p1');

  beforeEach(() => {
    // The board; the draft once created opens at its own address, as a page of its own whose
    // load these tests do not follow.
    calls.loadProjection.mockImplementation((id) =>
      id === 'p1' ? Promise.resolve(board) : never(),
    );
    calls.getPlayers.mockResolvedValue(players);
    calls.updateProjection.mockImplementation((id) => Promise.resolve({ ...board, id }));
    calls.startDraft.mockResolvedValue({
      ...board,
      id: 'd1',
      kind: 'draft',
      name: 'My league (2)',
    });
    calls.renameProjection.mockImplementation((id, name) => Promise.resolve({ id, name }));
    calls.listAll.mockResolvedValue([]);
  });

  it('says the board is not in this account, without reporting it, when the server has none', async () => {
    calls.loadProjection.mockRejectedValue(new HttpError(404, '/api/v1/projections/p1'));

    const view = await openBoard();

    expect(notifyNotice).toHaveBeenCalledWith(expect.stringContaining("isn't in this account"));
    expect(notifyError).not.toHaveBeenCalled();
    expect(view.where()).toBe('/draft');
    expect(view.how()).toBe('PUSH');
  });

  it('opens the setup on the board without writing anything', async () => {
    const page = (await openBoard()).page();

    expect(page.loaded()).toBe(true);
    expect(page.phase()).toEqual('setup');
    expect(page.draftName()).toEqual('My league');
    expect(page.draftId()).toBeNull();
    expect(calls.updateProjection).not.toHaveBeenCalled();
    expect(calls.startDraft).not.toHaveBeenCalled();
  });

  /**
   * The heading has to say what the draft will be called before it exists, numbering included —
   * otherwise the setup reads "AI Projection" and the draft that comes out of it is called
   * "AI Projection (2)". The server still settles the real name; this only stops the page
   * promising one it will not get.
   */
  it('proposes the name the draft will actually be saved under', async () => {
    calls.listAll.mockResolvedValue([
      { id: 'd9', kind: 'draft', name: 'My league', draftStatus: 'in_progress' },
      { id: 'p1', kind: 'projection', name: 'My league', draftStatus: 'none' },
    ]);

    const page = (await openBoard()).page();

    // The board of the same name is in the other namespace, so it takes nothing from the draft.
    expect(page.draftName()).toEqual('My league (2)');
  });

  // Angular subscribes to the drafts with `next` alone, so RxJS rethrows a failure to Sentry.
  it('keeps the plain name and reports it when the drafts cannot be read', async () => {
    const failure = new HttpError(500, '/api/v1/projections');
    calls.listAll.mockRejectedValue(failure);
    const report = vi.spyOn(reporter, 'report').mockImplementation(() => undefined);

    const page = (await openBoard()).page();

    expect(page.draftName()).toEqual('My league');
    expect(report).toHaveBeenCalledWith(failure);
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('sends the name on screen when the setup is confirmed', async () => {
    calls.listAll.mockResolvedValue([
      { id: 'd9', kind: 'draft', name: 'My league', draftStatus: 'in_progress' },
    ]);
    const page = (await openBoard()).page();

    await doing(() =>
      page.onSetupConfirmed({ follow: false, draft, league: page.leagueSettings()! }),
    );

    expect(calls.startDraft).toHaveBeenCalledWith('p1', expect.anything(), 'My league (2)');
  });

  /** Naming a mock before starting it: nothing is saved, the name travels with the setup. */
  it('takes a name typed during the setup, and sends that instead', async () => {
    const page = (await openBoard()).page();

    await doing(() => page.startRename());
    await doing(() => page.renameValue.set('  Mock #3  '));
    await doing(() => page.saveRename());

    expect(page.draftName()).toEqual('Mock #3');
    // Nothing exists to rename yet, so nothing is sent until the setup is confirmed.
    expect(calls.renameProjection).not.toHaveBeenCalled();

    await doing(() =>
      page.onSetupConfirmed({ follow: false, draft, league: page.leagueSettings()! }),
    );

    expect(calls.startDraft).toHaveBeenCalledWith('p1', expect.anything(), 'Mock #3');
  });

  /** A name its owner typed is not overwritten by a proposal that lands after they typed it. */
  it('leaves a typed name alone when the drafts list arrives late', async () => {
    const late = deferred<unknown[]>();
    calls.listAll.mockReturnValue(late.promise);
    const page = (await openBoard()).page();

    await doing(() => page.startRename());
    await doing(() => page.renameValue.set('Mock #3'));
    await doing(() => page.saveRename());
    await doing(() =>
      late.resolve([{ id: 'd9', kind: 'draft', name: 'My league', draftStatus: 'in_progress' }]),
    );

    expect(page.draftName()).toEqual('Mock #3');
  });

  it('starts the draft once the setup is confirmed, leaving the board alone', async () => {
    const view = await openBoard();
    const page = view.page();

    await doing(() =>
      page.onSetupConfirmed({
        follow: false,
        draft,
        league: {
          ...page.leagueSettings()!,
          rosterSlots: { c: 1, lw: 0, rw: 0, w: 0, f: 0, d: 0, util: 0, bn: 0, g: 0 },
        },
      }),
    );

    expect(calls.startDraft).toHaveBeenCalledOnce();
    const [boardId, data] = calls.startDraft.mock.calls[0];
    expect(boardId).toEqual('p1');
    // The rows are the server's to copy; sending them back is the half megabyte this avoids.
    expect(data.players).toEqual([]);
    expect(data.draft).toEqual({ ...draft, settings: expect.any(Object) });
    expect(calls.updateProjection).not.toHaveBeenCalled();
    expect(view.where()).toBe('/drafts/d1');
    expect(view.how()).toBe('REPLACE');
  });

  it('stays on the setup and says so when the draft cannot be created', async () => {
    calls.startDraft.mockRejectedValue(new Error('boom'));
    const view = await openBoard();
    const page = view.page();

    await doing(() =>
      page.onSetupConfirmed({ follow: false, draft, league: page.leagueSettings()! }),
    );

    expect(notifyError).toHaveBeenCalledWith("Couldn't start the draft. Please try again.");
    expect(page.phase()).toEqual('setup');
    expectNoNavigation(view, '/draft/new/board/p1');
  });
});
