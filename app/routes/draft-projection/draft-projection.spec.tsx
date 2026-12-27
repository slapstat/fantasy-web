import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, type RenderResult, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createRoutesStub, useLocation } from 'react-router';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { ShareLinkResponse } from '../../../src/app/api/models/share-link-response';
import type { SharedPlayer } from '../../../src/app/api/models/shared-player';
import type { UpdateProjectionRequest } from '../../../src/app/api/models/update-projection-request';
import { renameOnOpenExtras } from '../../../src/app/draft-projection/rename-intent';
import type { Goalie, Player, Skater } from '../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../src/app/models/position.model';
import type { Projection, SkaterProjection } from '../../../src/app/models/projection.model';
import type { StatKey } from '../../../src/app/models/stat-key.model';
import { STAT_LABELS } from '../../../src/app/pipes/stat-names';
import type { rowsToPublish } from '../../../src/app/services/projection-share-rows';
import { account } from '../../app-services';
import { beforeLeavingForAngular } from '../../coexistence/before-leaving';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import { resetReturnForTests } from '../../leagues/connect-return';
import type { LeagueSyncProps } from '../../shared/league-sync/league-sync';
import type {
  PlayerProjectionsTableHandle,
  PlayerProjectionsTableProps,
} from '../../shared/player-projections-table/player-projections-table';
import { loadPopovers } from '../../shared/popover/popover';
import { notifications } from '../../shared/toast/notifications';
import type { Where } from '../../testing/render-at';

// Angular's draft-projection.spec.ts, describe for describe and case for case. Angular's spec
// mocks the services and pokes the component (`component.leagueSize.set(14)`, `startRename()`,
// `applyEspnSettings(…)`); React's page has no instance, so each case drives the same scenario
// through the page as a reader would: the league size typed into League setup, a stat typed into
// its cell, a position ticked in a row's menu, the rename button, Share and Create link, "Got it"
// on the notice, Create a copy. What Angular reads off the component is read off the page: the
// DOM where the page shows it, the props the page hands the table (Angular's signals bound to the
// table's inputs), and otherwise what the page sends (`updateProjection`), which is its state
// serialized. Where a case had to be proved another way, a comment beside it says why.
//
// Mocked as Angular's spec mocks them: the API modules (Angular's `PlayerService`,
// `ProjectionStorageService` and `ProjectionShareService`, `rowsToPublish` included and answering
// `[]` as its mock did), and `LeagueSync`, which ng-mocks mocked: the real one asks Yahoo and ESPN
// for leagues, and Angular's spec called the page's handlers for its outputs directly. Here the
// stub records the props the page gives it, and a case calls those (`onYahooSynced`, …) with the
// dialog open. The table and the import button are real; the table is wrapped to record its props
// (`ngMocks.input`), the rows it reports, and the calls on its handle (Angular's spy on
// `applyFullSeasonGames`), and still draws the real one.
//
// Angular waits out the autosave on the real clock. These run on Vitest's fake clock, advancing
// with the real one so React and the queries settle, and jump `AUTOSAVE_DEBOUNCE_MS` where
// Angular slept it.

const mocks = vi.hoisted(() => ({
  loadProjection: vi.fn<(id: string) => Promise<ProjectionResponse>>(),
  updateProjection:
    vi.fn<(id: string, request: UpdateProjectionRequest) => Promise<ProjectionResponse>>(),
  getPlayers: vi.fn<() => Promise<Player[]>>(),
  getShare: vi.fn<(id: string) => Promise<ShareLinkResponse>>(),
  shareProjection: vi.fn<(id: string, players: SharedPlayer[]) => Promise<ShareLinkResponse>>(),
  copyFromShare: vi.fn<(token: string) => Promise<ProjectionResponse>>(),
  rowsToPublish: vi.fn<(...args: Parameters<typeof rowsToPublish>) => SharedPlayer[]>(),
  applyFullSeasonGames: vi.fn<PlayerProjectionsTableHandle['applyFullSeasonGames']>(),
  /** What the page last handed its children, kept once each render is in. */
  seen: {
    table: undefined as PlayerProjectionsTableProps | undefined,
    tableRows: undefined as Projection[] | undefined,
    leagueSync: undefined as LeagueSyncProps | undefined,
  },
}));

vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  loadProjection: (id: string) => mocks.loadProjection(id),
  updateProjection: (id: string, request: UpdateProjectionRequest) =>
    mocks.updateProjection(id, request),
  getPlayers: () => mocks.getPlayers(),
  getShare: (id: string) => mocks.getShare(id),
  shareProjection: (id: string, players: SharedPlayer[]) => mocks.shareProjection(id, players),
  copyFromShare: (token: string) => mocks.copyFromShare(token),
}));
// The table's rookie and injury reads, which Angular's mocked `PlayerService` answered with
// nothing: no marker, no filter.
vi.mock('../../projections/projection-model-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-model-api')>()),
  getRookieIds: () => Promise.resolve(null),
  getInjuries: () => Promise.resolve(null),
}));
vi.mock('../../../src/app/services/projection-share-rows', async (original) => ({
  ...(await original<typeof import('../../../src/app/services/projection-share-rows')>()),
  rowsToPublish: (...args: Parameters<typeof rowsToPublish>) => mocks.rowsToPublish(...args),
}));
// The import itself, as ng-mocks mocked it: its host, and the props the page gave it.
vi.mock('../../shared/league-sync/league-sync', async (original) => {
  const real = await original<typeof import('../../shared/league-sync/league-sync')>();
  const { useEffect } = await import('react');
  function RecordedLeagueSync(props: LeagueSyncProps) {
    useEffect(() => {
      mocks.seen.leagueSync = props;
      return () => {
        mocks.seen.leagueSync = undefined;
      };
    });
    return <app-league-sync />;
  }
  return { ...real, LeagueSync: RecordedLeagueSync };
});
// The real table, its props, its rows and the calls on its handle recorded.
vi.mock('../../shared/player-projections-table/player-projections-table', async (original) => {
  const real =
    await original<
      typeof import('../../shared/player-projections-table/player-projections-table')
    >();
  const { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef } =
    await import('react');
  const RecordedTable = memo(function RecordedTable(props: PlayerProjectionsTableProps) {
    const inner = useRef<PlayerProjectionsTableHandle>(null);
    const given = useRef(props);
    useLayoutEffect(() => {
      given.current = props;
    });
    useEffect(() => {
      mocks.seen.table = props;
    });
    useImperativeHandle(
      props.handle,
      () => ({
        applyFullSeasonGames: (scaleStats, minGamesToScale, scaleGoalies) => {
          mocks.applyFullSeasonGames(scaleStats, minGamesToScale, scaleGoalies);
          inner.current?.applyFullSeasonGames(scaleStats, minGamesToScale, scaleGoalies);
        },
      }),
      [],
    );
    const onRows = useCallback((rows: Projection[]) => {
      mocks.seen.tableRows = rows;
      given.current.onPlayerProjectionsChange?.(rows);
    }, []);
    return (
      <real.PlayerProjectionsTable {...props} handle={inner} onPlayerProjectionsChange={onRows} />
    );
  });
  return { ...real, PlayerProjectionsTable: RecordedTable };
});

const { default: DraftProjection, AUTOSAVE_DEBOUNCE_MS } = await import('./draft-projection');

/** The props the page last drew the table with: Angular's `ngMocks.input(table, …)`. */
function table(): PlayerProjectionsTableProps {
  if (!mocks.seen.table) {
    throw new Error('The table has not been drawn');
  }
  return mocks.seen.table;
}

/** The import the open dialog holds, by the props the page gave it. */
function leagueSync(): LeagueSyncProps {
  if (!mocks.seen.leagueSync) {
    throw new Error('The import dialog is not open');
  }
  return mocks.seen.leagueSync;
}

/** Every pending answer and the renders after it, as Angular's `whenStable` waits for them. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 8; turn++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

/** Angular's `setTimeout(resolve, AUTOSAVE_DEBOUNCE_MS + extra)`, on the fake clock. */
async function waitOutDebounce(extra = 200): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS + extra);
  });
  await flush();
}

/** One element the page draws, or a failure naming it. */
function the<E extends Element = HTMLElement>(selector: string): E {
  const found = document.querySelector<E>(selector);
  if (!found) {
    throw new Error(`Nothing matches ${selector}`);
  }
  return found;
}

/** A button by its words, among those `selector` finds. */
function button(label: string, selector = 'button'): HTMLButtonElement {
  const found = [...document.querySelectorAll<HTMLButtonElement>(selector)].find(
    (each) => each.textContent.trim() === label,
  );
  if (!found) {
    throw new Error(`No ${label} button`);
  }
  return found;
}

/** The arguments of the latest save: Angular's `updateSpy.mock.calls.at(-1)`. */
function lastSave(): UpdateProjectionRequest {
  const call = mocks.updateProjection.mock.calls.at(-1);
  if (!call) {
    throw new Error('Nothing was saved');
  }
  return call[1];
}

describe('DraftProjectionComponent', () => {
  const mockSkaters: Skater[] = [
    {
      id: 1,
      type: 'skater',
      name: 'Connor McDavid',
      positions: new Set(['C']),
      stats: {
        utility: { gp: 82, toiPerGame: 1320 },
        scoring: {
          stpg: 0,
          stpa: 0,
          stp: 0,
          hatTricks: 0,
          defPoints: 0,
          shifts: 0,
          toi: 0,
          goals: 64,
          assists: 89,
          points: 153,
          plusMinus: 33,
          pim: 36,
          ppg: 22,
          ppa: 38,
          ppp: 60,
          shg: 1,
          sha: 0,
          shp: 1,
          gwg: 8,
          sog: 348,
          shPct: 18.4,
          fw: 812,
          fl: 623,
          hits: 42,
          blocks: 28,
        },
      },
    },
  ];
  const mockGoalies: Goalie[] = [];

  const mockProjection: ProjectionResponse = {
    id: 'p1',
    kind: 'projection',
    name: 'My league',
    season: '20262027',
    autoNamed: false,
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
              goals: 64,
            },
          },
        },
      ],
    },
  };

  /**
   * The board with players the server added and the owner has not acknowledged. Angular's spec
   * sets `unacknowledgedNewPlayerIds` on the component and lets a save carry it to the server;
   * nothing on React's page can set it (only the server does), so these cases open a board the
   * server already holds it on, which is where Angular's first save left it.
   */
  const withNewPlayers = (projection: ProjectionResponse): ProjectionResponse => ({
    ...projection,
    data: {
      ...projection.data,
      settings: { ...projection.data.settings, unacknowledgedNewPlayerIds: [1] },
    },
  });

  const link: ShareLinkResponse = {
    token: 'abc',
    shareUrl: 'https://slapstat.test/s/abc',
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
  };

  // Most projections have no link, which the share check answers with a 404.
  const notSharedYet = () => Promise.reject(new HttpError(404, '/api/v1/projections/p1/share'));

  let notifyError: MockInstance<typeof notifications.error>;
  let notifyNotice: MockInstance<typeof notifications.notice>;

  beforeAll(async () => {
    await loadPopovers();
  });

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    for (const mock of [
      mocks.loadProjection,
      mocks.updateProjection,
      mocks.getPlayers,
      mocks.getShare,
      mocks.shareProjection,
      mocks.copyFromShare,
      mocks.rowsToPublish,
      mocks.applyFullSeasonGames,
    ]) {
      mock.mockReset();
    }
    mocks.seen.table = undefined;
    mocks.seen.tableRows = undefined;
    mocks.seen.leagueSync = undefined;
    mocks.getPlayers.mockResolvedValue([...mockSkaters, ...mockGoalies]);
    mocks.loadProjection.mockResolvedValue(mockProjection);
    mocks.updateProjection.mockResolvedValue(mockProjection);
    mocks.getShare.mockImplementation(notSharedYet);
    mocks.shareProjection.mockResolvedValue(link);
    mocks.rowsToPublish.mockReturnValue([]);
    // The share dialog's own read, for the cases that open it.
    vi.spyOn(account, 'load').mockResolvedValue({ email: 'owner@example.com', username: 'alex' });
    notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
    notifyNotice = vi.spyOn(notifications, 'notice').mockImplementation(() => undefined);
    resetReturnForTests();
    window.history.replaceState(null, '');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  interface Opened extends RenderResult {
    /** Where the router went: Angular's `routerStub.navigate`. */
    where: Where;
  }

  /**
   * The page at /projections/p1 under the route React serves it at (`/projections/:id`), beside
   * a catch-all for the pages it leaves for; once drawn (or failed to draw) unless `drawn` is
   * false. `state` is the navigation's state: Angular's `currentNavigation().extras.state`.
   */
  const renderPage = async ({
    state,
    drawn = true,
  }: { state?: unknown; drawn?: boolean } = {}): Promise<Opened> => {
    const where: Where = { current: '/projections/p1', state: null };
    function Tracked({ children }: { readonly children: ReactNode }) {
      const location = useLocation();
      where.current = location.pathname + location.search + location.hash;
      where.state = location.state;
      return children;
    }
    function Editor() {
      return (
        <Tracked>
          <DraftProjection />
        </Tracked>
      );
    }
    function Elsewhere() {
      return (
        <Tracked>
          <p className="elsewhere" />
        </Tracked>
      );
    }
    const Stub = createRoutesStub([
      { path: '/projections/:id', Component: Editor },
      { path: '*', Component: Elsewhere },
    ]);
    const view = render(
      <QueryClientProvider client={createQueryClient()}>
        <Stub initialEntries={[{ pathname: '/projections/p1', state }]} />
      </QueryClientProvider>,
    );
    if (drawn) {
      await waitFor(() =>
        expect(document.querySelector('.draft-projection, app-error-state')).not.toBeNull(),
      );
      await flush();
    }
    return { ...view, where };
  };

  const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

  /** The name as the title shows it, or the field it is being renamed in. */
  const titleText = () => document.querySelector('.projection-title')?.textContent.trim();
  const renameField = () => document.querySelector<HTMLInputElement>('.rename-input');

  /** Angular's `startRename()`, `renameValue.set(name)` and `saveRename()`, pressed. */
  const rename = async (name: string) => {
    fireEvent.click(the('.rename-trigger'));
    fireEvent.change(the('.rename-input'), { target: { value: name } });
    fireEvent.click(button('Save', '.rename-row button'));
    await flush();
  };

  /** Angular's `leagueSize.set(size)`: typed into League setup. */
  const setLeagueSize = async (size: number) => {
    await user().click(button('League setup', '.league-controls button'));
    await waitFor(() => expect(document.querySelector('#league-size-input')).not.toBeNull());
    fireEvent.input(the('#league-size-input'), { target: { value: String(size) } });
    await flush();
  };

  /** The body row drawn for a player. */
  const rowOf = (name: string) => {
    const row = [...document.querySelectorAll('tbody tr[app-player-row]')].find(
      (each) => each.querySelector('.player-name-full')?.textContent === name,
    );
    if (!row) {
      throw new Error(`No row for ${name}`);
    }
    return row;
  };

  /** Angular's table edit (`loadedProjections.set(edited)`): a stat typed into its cell. */
  const typeStat = async (name: string, key: StatKey, raw: string) => {
    const columns = [...document.querySelectorAll('thead tr:first-child th')];
    const index = columns.findIndex(
      (th) => th.querySelector('.th-sort')?.textContent.trim() === STAT_LABELS[key],
    );
    const input = rowOf(name).children[index]?.querySelector('input');
    if (!input) {
      throw new Error(`No ${key} field for ${name}`);
    }
    fireEvent.input(input, { target: { value: raw } });
    await flush();
  };

  /** The positions menu of a player's row, opened. */
  const openPositions = async (name: string) => {
    const trigger = [
      ...document.querySelectorAll<HTMLButtonElement>('button.player-positions'),
    ].find((each) => each.getAttribute('aria-label')?.startsWith('Positions for ' + name));
    if (!trigger) {
      throw new Error(`No positions for ${name}`);
    }
    await user().click(trigger);
    await waitFor(() => expect(document.querySelector('app-position-menu')).not.toBeNull());
  };

  /** One position ticked or unticked in the open menu: one `onPositionsChanged` of Angular's. */
  const togglePosition = async (position: SkaterPosition) => {
    const row = [
      ...document.querySelectorAll<HTMLButtonElement>('app-position-menu [role="checkbox"]'),
    ].find((each) => each.querySelector('.position-key')?.textContent === position);
    if (!row) {
      throw new Error(`No ${position} in the positions menu`);
    }
    fireEvent.click(row);
    await flush();
  };

  /** Angular's `onPositionsChanged({ playerId: 1, positions })`, one tick at a time. */
  const setPositions = async (ticks: SkaterPosition[]) => {
    await openPositions('Connor McDavid');
    for (const position of ticks) {
      await togglePosition(position);
    }
  };

  /** Angular's `showSyncDialog.set(true)`: the toolbar's import button pressed. */
  const openImport = async () => {
    fireEvent.click(the('app-league-import-button button'));
    await flush();
    expect(document.querySelector('app-league-sync')).not.toBeNull();
  };

  /** An import landing: the stub's output, which Angular's spec called as the handler. */
  const land = async (sync: (props: LeagueSyncProps) => void) => {
    act(() => sync(leagueSync()));
    await flush();
  };

  /** Share, then Create link in the dialog, then Close: Angular's `onShared()`. */
  const shareFromDialog = async () => {
    fireEvent.click(button('Share', '.page-header-actions button'));
    await waitFor(() =>
      expect(button('Create link', 'app-share-dialog button').disabled).toBe(false),
    );
    fireEvent.click(button('Create link', 'app-share-dialog button'));
    await flush();
    expect(document.querySelector('app-share-dialog .link-input')).not.toBeNull();
    fireEvent.click(the('app-share-dialog button[aria-label="Close"]'));
    await flush();
  };

  const saveStatus = () => document.querySelector('.save-status')?.textContent.trim() ?? '';

  const rosterSlots = { c: 2, lw: 2, rw: 2, w: 0, f: 0, d: 4, util: 1, bn: 4, g: 2 };

  it('loads the projection named in the route into edit mode', async () => {
    await renderPage();

    expect(mocks.loadProjection).toHaveBeenCalledWith('p1');
    expect(document.querySelector('.rename-trigger')?.textContent.trim()).toEqual('My league');
    expect(table().players).toEqual([...mockSkaters, ...mockGoalies]);
    expect(rowOf('Connor McDavid')).toBeTruthy();
  });

  it('includes the off-season player-data notice', async () => {
    const { container } = await renderPage();

    expect(container.querySelector('app-offseason-data-notice')).not.toBeNull();
  });

  it('shows a Draft Mode link in the header', async () => {
    const { container } = await renderPage();

    const link = container.querySelector('.draft-mode-link');
    expect(link).not.toBeNull();
    expect(link?.textContent).toContain('Draft Mode');
    expect(link?.getAttribute('href')).toEqual('/draft/new/board/p1');
  });

  it('applies the loaded projection settings', async () => {
    await renderPage();

    expect(table().scoringType).toEqual('category');
    expect(button('Category', '.segmented button').getAttribute('aria-pressed')).toEqual('true');
    expect(table().activeScoringColumns?.has('goals')).toEqual(true);
    expect(table().initialProjections?.length).toEqual(1);
  });

  it('renames the projection and persists the new name', async () => {
    await renderPage();

    await rename('Renamed league');

    expect(mocks.updateProjection).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ name: 'Renamed league' }),
    );
    expect(titleText()).toEqual('Renamed league');
    expect(renameField()).toBeNull();
  });

  // The player rows are ~0.5 MB and a rename does not touch them, so the server keeps the
  // stored ones. Re-uploading them is what made saving fail outright on a slow connection.
  it('leaves the player rows out of a save that did not change them', async () => {
    await renderPage();

    await rename('Renamed league');

    expect(mocks.updateProjection.mock.calls[0][1].data.players).toBeUndefined();
    expect(mocks.updateProjection.mock.calls[0][1].data.settings).toBeDefined();
  });

  it('sends the player rows when they have changed', async () => {
    await renderPage();

    // Angular sets the rows on the component; here the table's are edited, which is where they
    // change.
    await typeStat('Connor McDavid', 'goals', '99');
    await rename('Renamed league');

    expect(mocks.updateProjection.mock.calls[0][1].data.players).toHaveLength(1);
    expect(
      mocks.updateProjection.mock.calls[0][1].data.players?.[0].stats.scoring['goals'],
    ).toEqual(99);
  });

  /**
   * The debounced autosave had no cover at all, which is what let the guard test below sit
   * green while asserting on a service instance the component never touched. This is the
   * control for it: the same edit, a pool that loaded, and a save that does happen.
   */
  it('saves a settings edit once the debounce has run out', async () => {
    await renderPage();

    await setLeagueSize(14);
    expect(mocks.updateProjection).not.toHaveBeenCalled();
    await waitOutDebounce();

    expect(mocks.updateProjection).toHaveBeenCalled();
    expect(lastSave().data.settings.leagueSize).toEqual(14);
    expect(saveStatus()).toEqual('Saved');
  });

  describe('sharing', () => {
    /**
     * The edited rows live in the table. The share read the rows the projection was opened
     * with instead, so every stat edited after opening was missing from the link.
     */
    it('publishes the rows the table holds, not the ones the projection was opened with', async () => {
      await renderPage();
      await typeStat('Connor McDavid', 'goals', '70');
      mocks.rowsToPublish.mockClear();

      // Angular reads `sharedPlayers()`, which the dialog's input reads as it opens.
      fireEvent.click(button('Share', '.page-header-actions button'));
      await flush();

      const published = mocks.rowsToPublish.mock.calls.at(-1)![1].playerProjections;
      expect(published).toBe(mocks.seen.tableRows);
      expect((published[0] as SkaterProjection).stats.scoring.goals).toEqual(70);
    });

    it('publishes the board again after a save when the projection has a link', async () => {
      await renderPage();
      mocks.getShare.mockResolvedValue(link);

      await setLeagueSize(14);
      await waitOutDebounce();

      expect(mocks.shareProjection).toHaveBeenCalledWith('p1', []);
      // Ranked under the league as saved, not the one the projection was opened with.
      expect(mocks.rowsToPublish.mock.calls.at(-1)?.[1].leagueSize).toEqual(14);
      expect(saveStatus()).toEqual('Saved');
    });

    it('publishes nothing for a projection that has no link', async () => {
      await renderPage();

      await rename('Renamed league');

      expect(mocks.shareProjection).not.toHaveBeenCalled();
      expect(saveStatus()).not.toContain("Couldn't save");
    });

    it('keeps the link in step from the first share on, without asking the server again', async () => {
      await renderPage();
      // Angular's `onShared()` is the dialog's `published`: the link made in the dialog. The
      // dialog's own reads are its business, so the count starts after it.
      await shareFromDialog();
      mocks.getShare.mockClear();
      mocks.shareProjection.mockClear();

      await rename('Renamed league');

      expect(mocks.getShare).not.toHaveBeenCalled();
      expect(mocks.shareProjection).toHaveBeenCalledWith('p1', []);
    });

    it('says the save failed when the link could not be brought up to date', async () => {
      await renderPage();
      await shareFromDialog();
      mocks.shareProjection.mockRejectedValue(new HttpError(502, '/api/v1/projections/p1/share'));

      await setLeagueSize(14);
      await waitOutDebounce();

      expect(saveStatus()).toEqual("Couldn't save. Your changes are still unsaved.");
    });
  });

  /**
   * The corrections are small and the server replaces what it is sent, so a save that skips the
   * player rows still has to carry them. Leaving them out of this payload is how they would be
   * lost to the next rename.
   */
  it('carries the corrected positions on a save that leaves the player rows out', async () => {
    await renderPage();

    // C to LW and RW, as the menu gets there: LW, RW, then C off.
    await setPositions(['LW', 'RW', 'C']);
    await rename('Renamed league');

    expect(mocks.updateProjection.mock.calls[0][1].data.players).toBeUndefined();
    expect(mocks.updateProjection.mock.calls[0][1].data.positionOverrides).toEqual([
      { playerId: 1, positions: ['LW', 'RW'] },
    ]);
  });

  it('sends an empty list when the owner resets every position, so the server clears them', async () => {
    await renderPage();

    await setPositions(['D', 'C']);
    fireEvent.click(button('Reset all positions', '.position-overrides button'));
    await flush();
    await rename('Renamed league');

    expect(mocks.updateProjection.mock.calls[0][1].data.positionOverrides).toEqual([]);
  });

  it('shows the corrected positions on the player, not the ones the pool reports', async () => {
    await renderPage();

    await setPositions(['D', 'C']);

    const corrected = table().players.find((player) => player.id === 1);
    expect(corrected?.type === 'skater' && [...corrected.positions]).toEqual(['D']);
    expect(rowOf('Connor McDavid').querySelector('button.player-positions')).toHaveProperty(
      'ariaLabel',
      'Positions for Connor McDavid, D',
    );
  });

  it('drops the correction when a position is ticked and then unticked again', async () => {
    await renderPage();

    await setPositions(['LW']);
    expect(table().positionOverrides?.size).toEqual(1);
    expect(document.querySelector('.position-overrides-count')?.textContent).toEqual(
      '1 position changed',
    );

    await togglePosition('LW');
    expect(table().positionOverrides?.size).toEqual(0);
    expect(document.querySelector('.position-overrides-count')).toBeNull();
  });

  it('reports a conflict and keeps the old name when the name is taken', async () => {
    await renderPage();
    mocks.updateProjection.mockRejectedValue(new HttpError(409, '/api/v1/projections/p1'));

    await rename('Taken name');

    expect(document.querySelector('.rename-error')?.textContent).toContain('already exists');
    // Still renaming: the field is up, with what was typed.
    expect(renameField()?.value).toEqual('Taken name');
    // The name the page holds is the old one: what the title shows once the rename is left.
    fireEvent.click(button('Cancel', '.rename-row button'));
    expect(titleText()).toEqual('My league');
  });

  it('rejects an empty name without calling the API', async () => {
    await renderPage();

    fireEvent.click(the('.rename-trigger'));
    fireEvent.change(the('.rename-input'), { target: { value: '   ' } });
    fireEvent.click(button('Save', '.rename-row button'));

    expect(document.querySelector('.rename-error')?.textContent).toContain('empty');
    expect(mocks.updateProjection).not.toHaveBeenCalled();
  });

  it('keeps the league settings as they came when the league is disconnected', async () => {
    await renderPage();

    await openImport();
    await land((sync) =>
      sync.onYahooSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          statWeights: { goals: 5 },
          rosterSlots,
          leagueSize: 12,
          unsupportedStats: [],
          unsupportedRosterCodes: [],
        },
        leagueName: 'HHL',
        leagueKey: 'nhl.l.1',
      }),
    );
    // Disconnect league, in the import the synced league's button opens.
    await openImport();
    await land((sync) => sync.onDisconnected?.('button'));

    // Only the claim goes: what the league set is still what the board is ranked by.
    expect(document.querySelector('app-league-import-button')?.textContent).toContain(
      'Import league',
    );
    expect(table().syncedLeagueName).toBeNull();
    expect(table().leagueSize).toEqual(12);
    expect(table().scoringType).toEqual('category');
    expect(table().statWeights['goals']).toEqual(5);
  });

  it('names the ESPN league it synced from, and stops naming the Yahoo one', async () => {
    await renderPage();
    const settings: LeagueProjectionSettingsResponse = {
      scoringType: 'category' as const,
      activeScoringColumns: ['goals'],
      activeUtilityColumns: ['gp'],
      statWeights: { goals: 5 },
      rosterSlots,
      leagueSize: 12,
      unsupportedStats: [],
      unsupportedRosterCodes: [],
    };

    await openImport();
    await land((sync) =>
      sync.onYahooSynced?.({ settings, leagueName: 'HHL', leagueKey: 'nhl.l.1' }),
    );
    expect(table().syncedLeagueName).toEqual('HHL');

    await openImport();
    await land((sync) =>
      sync.onEspnSynced?.({
        settings: { ...settings, leagueName: 'Puck Luck Dynasty' },
        leagueId: '123456',
        leagueName: 'Puck Luck Dynasty',
      }),
    );

    expect(table().syncedLeagueName).toEqual('Puck Luck Dynasty');
    // These settings are ESPN's now — a leftover Yahoo stamp would mislabel them. The two stamps
    // are read where the page keeps them: in the board it saves.
    await waitOutDebounce();
    expect(lastSave().data.settings.yahooSync).toBeUndefined();
    expect(lastSave().data.settings.espnSync?.leagueId).toEqual('123456');
  });

  it('turns the import action into a report of which league is synced', async () => {
    const { container } = await renderPage();

    expect(container.textContent).toContain('Import league');

    await openImport();
    await land((sync) =>
      sync.onEspnSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          rosterSlots,
          unsupportedStats: [],
          unsupportedRosterCodes: [],
        },
        leagueId: '123456',
        leagueName: 'Puck Luck Dynasty',
      }),
    );

    expect(container.textContent).toContain('Synced with Puck Luck Dynasty');
    // Same slot, same dialog behind it — the import is still one click away.
    expect(container.textContent).not.toContain('Import league');
    expect(container.querySelector('.synced-league .sync-dot')).toBeTruthy();
    // The platform's mark says where the league lives, without spending width on its name.
    expect(container.querySelector('.synced-mark--espn')).toBeTruthy();
    expect(container.querySelector('app-yahoo-mark')).toBeNull();
  });

  it('wears the Yahoo mark for a league synced from Yahoo', async () => {
    const { container } = await renderPage();

    await openImport();
    await land((sync) =>
      sync.onYahooSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          rosterSlots,
          unsupportedStats: [],
          unsupportedRosterCodes: [],
        },
        leagueName: 'HHL',
        leagueKey: 'nhl.l.1',
      }),
    );

    expect(container.querySelector('app-yahoo-mark')).toBeTruthy();
    expect(container.querySelector('.synced-mark--espn')).toBeNull();
  });

  it('locks the table to the ESPN league until it is disconnected', async () => {
    await renderPage();
    // The table holds every league setting to the league it is handed; null lets go of them.
    const lockedTo = () => table().syncedLeagueName;

    await openImport();
    await land((sync) =>
      sync.onEspnSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          statWeights: { goals: 5 },
          rosterSlots,
          leagueSize: 12,
          unsupportedStats: [],
          unsupportedRosterCodes: [],
        },
        leagueId: '123456',
        leagueName: 'Puck Luck Dynasty',
      }),
    );

    expect(lockedTo()).toEqual('Puck Luck Dynasty');
    // What the lock does on screen: the league type the league did not set cannot be picked.
    expect(button('Points', '.segmented button').disabled).toBe(true);

    // Disconnected, the settings are the user's, and the toolbar stops claiming a league.
    await openImport();
    await land((sync) => sync.onDisconnected?.('button'));

    expect(lockedTo()).toBeNull();
    expect(button('Points', '.segmented button').disabled).toBe(false);
    expect(document.querySelector('app-league-import-button')?.textContent).toContain(
      'Import league',
    );
    expect(document.querySelector('app-league-import-button')?.textContent).not.toContain(
      'Synced with',
    );
  });

  it('keeps the league to import from after the league is disconnected', async () => {
    await renderPage();

    await openImport();
    await land((sync) =>
      sync.onEspnSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          rosterSlots,
          unsupportedStats: [],
          unsupportedRosterCodes: [],
        },
        leagueId: '1052312029',
        leagueName: 'My 2027 League',
      }),
    );

    await openImport();
    await land((sync) => sync.onDisconnected?.('button'));

    // The claim is gone — the toolbar asks to import again...
    expect(document.querySelector('app-league-import-button')?.textContent).toContain(
      'Import league',
    );
    expect(table().syncedLeagueName).toBeNull();
    // ...but the id is not something the user can look up from in here, so the form keeps it.
    await openImport();
    expect(leagueSync().lastEspnLeagueId).toEqual('1052312029');
    expect(leagueSync().lastEspnSyncedAt).toBeNull();
  });

  it('closes the import dialog once a sync lands with nothing to report', async () => {
    await renderPage();
    await openImport();

    await land((sync) =>
      sync.onEspnSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          rosterSlots,
          unsupportedStats: [],
          unsupportedRosterCodes: [],
        },
        leagueId: '123456',
        leagueName: 'Puck Luck Dynasty',
      }),
    );

    expect(document.querySelector('app-league-sync-dialog')).toBeNull();
  });

  it('keeps the dialog open when the league scores something we cannot map', async () => {
    await renderPage();
    await openImport();

    await land((sync) =>
      sync.onEspnSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          rosterSlots,
          unsupportedStats: ['Defensive Points'],
          unsupportedRosterCodes: [],
        },
        leagueId: '123456',
        leagueName: 'Puck Luck Dynasty',
      }),
    );

    // That list is the only place this is said, so closing over it would swallow it.
    expect(document.querySelector('app-league-sync-dialog')).not.toBeNull();
  });

  it('falls back to the id when ESPN returns a league with no name', async () => {
    await renderPage();
    await openImport();

    await land((sync) =>
      sync.onEspnSynced?.({
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: ['gp'],
          rosterSlots,
          unsupportedStats: [],
          unsupportedRosterCodes: [],
        },
        leagueId: '123456',
      }),
    );

    expect(table().syncedLeagueName).toEqual('123456');
    expect(document.querySelector('app-league-import-button')?.textContent).toContain(
      'Synced with 123456',
    );
  });

  describe('full-season bulk action', () => {
    /** Angular's `openFullSeasonDialog()`: the GP column's menu, "Set a full 84-game season". */
    const openFullSeasonDialog = async () => {
      await user().click(the('.th-menu[aria-label="Column settings for GP"]'));
      await waitFor(() => expect(document.querySelector('.column-menu')).not.toBeNull());
      fireEvent.click(button('Set a full 84-game season', '.column-menu .menu-item'));
      await flush();
    };
    const fullSeasonDialog = () => document.querySelector('app-full-season-dialog');

    // Angular's table was a mock, so its `applyFullSeasonGames` never ran. Here the real one
    // does, and it scales by the board's GP scale setting, which every board the app creates
    // carries; the spec's board, saved with `scaleSettings: {}`, has none, and the real table
    // throws on it (as Angular's would: both run `ProjectionUpdateRules`). So these cases open
    // the board with the GP setting a created board has.
    beforeEach(() => {
      mocks.loadProjection.mockResolvedValue({
        ...mockProjection,
        data: {
          ...mockProjection.data,
          settings: {
            ...mockProjection.data.settings,
            scaleSettings: { gp: { scale: true, scalableStats: ['goals'] } },
          },
        },
      });
    });

    it('opens and cancels the confirmation dialog', async () => {
      await renderPage();

      expect(fullSeasonDialog()).toBeNull();
      await openFullSeasonDialog();
      expect(fullSeasonDialog()).not.toBeNull();
      fireEvent.click(button('Cancel', 'app-full-season-dialog button'));
      await flush();
      expect(fullSeasonDialog()).toBeNull();
    });

    it('applies the full season to the table and closes the dialog on confirm', async () => {
      await renderPage();

      await openFullSeasonDialog();
      // The dialog's defaults: scale, from 20 games, goalies left alone.
      fireEvent.click(button('Set to 84 games', 'app-full-season-dialog button'));
      await flush();

      expect(mocks.applyFullSeasonGames).toHaveBeenCalledWith(true, 20, false);
      expect(fullSeasonDialog()).toBeNull();
      // And the table took it: the row's games are a full season now.
      expect(
        (mocks.seen.tableRows?.find((row) => row.playerId === 1) as SkaterProjection).stats.utility
          .gp,
      ).toEqual(84);
    });

    it("passes the dialog's goalie choice through to the table", async () => {
      await renderPage();

      await openFullSeasonDialog();
      fireEvent.click(
        the<HTMLInputElement>('app-full-season-dialog input[type="checkbox"]:not(:checked)'),
      );
      fireEvent.click(button('Set to 84 games', 'app-full-season-dialog button'));
      await flush();

      expect(mocks.applyFullSeasonGames).toHaveBeenCalledWith(true, 20, true);
    });

    it('renders the confirmation dialog only while it is open', async () => {
      const { container } = await renderPage();
      expect(container.querySelector('app-full-season-dialog')).toBeNull();

      await openFullSeasonDialog();

      expect(container.querySelector('app-full-season-dialog')).not.toBeNull();
    });
  });

  /**
   * A 200 carrying an empty list is not an error, so it walks past the error effect and leaves the
   * resource holding its `defaultValue`. Rendering the editor on that made a loaded projection look
   * like an empty one, and autosaving the result is how a real one was destroyed.
   */
  describe('when the player pool comes back empty', () => {
    beforeEach(() => {
      mocks.getPlayers.mockResolvedValue([]);
    });

    it('shows the error state instead of the table', async () => {
      const { container } = await renderPage();

      expect(container.querySelector('app-error-state')).not.toBeNull();
      expect(container.querySelector('app-player-projections-table')).toBeNull();
    });

    it('never writes the projection back, even after an edit that would normally autosave', async () => {
      const { container, unmount } = await renderPage();

      // Without the guard this is exactly the sequence that emptied a real projection: a change
      // to a setting, and an autosave that carries the table's (absent) rows with it. Angular's
      // spec sets the league size on the component; React's page offers no control in this
      // state (the error state is all it draws), so nothing can be edited. What stays to prove is
      // that no write goes out, whatever leaves: the debounce run out, a move to a page Angular
      // serves, and the page left.
      expect(container.querySelector('#league-size-input, .league-controls')).toBeNull();
      await waitOutDebounce();
      await beforeLeavingForAngular.finish();
      unmount();

      expect(mocks.updateProjection).not.toHaveBeenCalled();
      // Angular's `saveStatus()` stays idle: no status is drawn.
      expect(container.querySelector('.save-status')).toBeNull();
    });
  });

  /**
   * The acknowledgement is the one edit whose next move is almost always to leave the page, and
   * the debounce it used to wait for is cancelled when the page goes. Dismissing the notice and
   * navigating away brought it straight back on the next open.
   */
  it('saves the acknowledgement before the page can be left', async () => {
    mocks.loadProjection.mockResolvedValue(withNewPlayers(mockProjection));
    const { unmount } = await renderPage();
    await waitOutDebounce(300);
    // The server holds the list (see `withNewPlayers`), so the debounce had nothing to send.
    expect(mocks.updateProjection).not.toHaveBeenCalled();

    fireEvent.click(button('Got it', 'app-player-pool-notice button'));
    // Sent on the press, not left to the debounce the page is about to take with it.
    expect(mocks.updateProjection).toHaveBeenCalledTimes(1);
    unmount();

    expect(lastSave().data.settings.unacknowledgedNewPlayerIds).toBeUndefined();
  });

  /** The save it makes is one save: the debounce that follows must not send the same board again. */
  it('leaves the debounced save nothing to do once the new players are acknowledged', async () => {
    mocks.loadProjection.mockResolvedValue(withNewPlayers(mockProjection));
    await renderPage();
    await waitOutDebounce(300);
    const savesBefore = mocks.updateProjection.mock.calls.length;

    fireEvent.click(button('Got it', 'app-player-pool-notice button'));
    await flush();
    await waitOutDebounce(300);

    expect(mocks.updateProjection.mock.calls.length).toEqual(savesBefore + 1);
  });

  /**
   * The debounce cannot survive the page being left, and the last edit before leaving is the
   * likeliest one there is: a stat typed, a column ticked, a setting changed, and then away.
   */
  it('sends the last edit when the page is left inside the debounce', async () => {
    const { unmount } = await renderPage();

    await setLeagueSize(14);
    unmount();

    expect(mocks.updateProjection).toHaveBeenCalledTimes(1);
    expect(mocks.updateProjection.mock.calls[0][1].data.settings.leagueSize).toEqual(14);
  });

  /**
   * Angular's case for a page React serves; React's page leaves for the pages Angular serves
   * (Draft Mode) by a page load, which ends this page without unmounting it. The last edit goes
   * out before it, and the tab waits for the answer, since leaving would cut the request off.
   */
  it('sends the last edit before the tab moves to a page React serves, and waits for it', async () => {
    await renderPage();
    const answer = Promise.withResolvers<ProjectionResponse>();
    mocks.updateProjection.mockReturnValue(answer.promise);

    await setLeagueSize(14);
    let finished = false;
    void beforeLeavingForAngular.finish()?.then(() => (finished = true));

    expect(mocks.updateProjection).toHaveBeenCalledTimes(1);
    expect(mocks.updateProjection.mock.calls[0][1].data.settings.leagueSize).toEqual(14);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(finished).toBe(false);
    answer.resolve(mockProjection);
    await vi.waitFor(() => expect(finished).toBe(true));
  });

  /** The state on the way out is the one the debounce was armed with, not one saved over since. */
  it('does not put an older state back over an acknowledgement saved on its own', async () => {
    mocks.loadProjection.mockResolvedValue(withNewPlayers(mockProjection));
    const { unmount } = await renderPage();
    await waitOutDebounce(300);
    mocks.updateProjection.mockClear();

    fireEvent.click(button('Got it', 'app-player-pool-notice button'));
    unmount();

    expect(mocks.updateProjection).toHaveBeenCalledTimes(1);
    expect(lastSave().data.settings.unacknowledgedNewPlayerIds).toBeUndefined();
  });

  /** Nothing to save is nothing to send: leaving a page that was only read must not write. */
  it('writes nothing on the way out when nothing changed', async () => {
    const { unmount } = await renderPage();

    unmount();

    expect(mocks.updateProjection).not.toHaveBeenCalled();
  });

  /**
   * A copy is named by the server after the share it came from ("Copy of Alex's league"), which
   * names the projection it was taken from rather than the one the user is about to build. The
   * two places that take a copy therefore ask for the editor to open with the rename waiting.
   */
  describe('opening ready to be renamed', () => {
    it('starts the rename on the server-given name, selected, when the navigation asked for it', async () => {
      await renderPage({ state: { renameOnOpen: true } });

      const input = renameField();
      expect(input).not.toBeNull();
      expect(input?.value).toEqual('My league');
      expect(document.activeElement).toBe(input);
      expect(input?.selectionStart).toEqual(0);
      expect(input?.selectionEnd).toEqual('My league'.length);
    });

    /** Escape leaves the name the server chose in place rather than an empty or half-typed one. */
    it('keeps the server-given name when the rename is cancelled', async () => {
      await renderPage({ state: { renameOnOpen: true } });

      fireEvent.change(the('.rename-input'), { target: { value: '' } });
      fireEvent.keyDown(the('.rename-input'), { key: 'Escape' });

      expect(renameField()).toBeNull();
      expect(titleText()).toEqual('My league');
    });

    /**
     * Navigation state is restored with the history entry, so without spending it the rename
     * would reopen on every reload of the copy's URL. React Router keeps a navigation's state in
     * the history entry's `usr`, beside its key and place; the spec's memory router does not touch
     * the window's history, so the entry the browser router would have written is put there by
     * hand, and Angular's `Location.replaceState` is the window's.
     */
    it('spends the intent so a reload does not reopen the rename', async () => {
      window.history.replaceState({ usr: { renameOnOpen: true }, key: 'k1', idx: 0 }, '');
      const address = window.location.href;
      const replaceState = vi.spyOn(window.history, 'replaceState');

      await renderPage({ state: { renameOnOpen: true } });

      expect(replaceState).toHaveBeenCalledTimes(1);
      expect(window.history.state).toEqual({ usr: null, key: 'k1', idx: 0 });
      expect(window.location.href).toEqual(address);
    });

    it('leaves the rename closed when nothing asked for it', async () => {
      const replaceState = vi.spyOn(window.history, 'replaceState');

      await renderPage();

      expect(renameField()).toBeNull();
      expect(replaceState).not.toHaveBeenCalled();
    });
  });

  /**
   * A followed projection is a mirror of somebody else's: the server rewrites it whenever they
   * share it again and keeps nothing this page could send but the draft. So the page offers no
   * control that would change it, and offers a copy instead.
   */
  describe('a followed projection', () => {
    const followed: ProjectionResponse = {
      ...mockProjection,
      kind: 'imported',
      name: "Alex's league",
      origin: { authorUsername: 'alex', shareToken: 'tok123' },
    };

    beforeEach(() => {
      mocks.loadProjection.mockResolvedValue(followed);
      mocks.updateProjection.mockResolvedValue(followed);
      mocks.copyFromShare.mockResolvedValue({
        ...mockProjection,
        id: 'copy9',
        name: "Copy of Alex's league",
      });
    });

    it('offers no rename and no Share, and says whose projection it is', async () => {
      const { container } = await renderPage();

      // Angular's `isFollow()`: the copy is offered where Share was.
      expect(container.querySelector('[data-testid="copy-follow"]')).not.toBeNull();
      expect(container.querySelector('.rename-trigger')).toBeNull();
      expect(container.textContent).not.toContain('Share');
      expect(container.querySelector('[data-testid="follow-note"]')?.textContent).toContain('alex');
    });

    /** Drafting against a follow is the point of having one, so that link stays. */
    it('still offers Draft Mode', async () => {
      const { container } = await renderPage();

      expect(container.querySelector('.draft-mode-link')).not.toBeNull();
    });

    it('renders the table as something to read, with no settings or column controls', async () => {
      const { container } = await renderPage();

      expect(table().readOnly).toEqual(true);
      expect(table().columnControls).toEqual(false);
      expect(table().positionControls).toEqual(false);
      expect(table().rankingControls).toEqual(false);
      // As drawn: no stat fields, no toolbar, no positions to correct.
      expect(container.querySelector('tbody input')).toBeNull();
      expect(container.querySelector('.league-controls')).toBeNull();
      expect(container.querySelector('button.player-positions')).toBeNull();
    });

    /** Nothing here can change it, and the server would keep only the draft out of a save anyway. */
    it('never writes it back', async () => {
      // Angular's spec sets the acknowledgement list on the component and leaves. The one edit
      // React's page still offers on a follow is that same list's "Got it", so the follow is
      // opened with new players to acknowledge, and both the press's own save and the way out
      // are covered.
      mocks.loadProjection.mockResolvedValue(withNewPlayers(followed));
      const { unmount } = await renderPage();

      fireEvent.click(button('Got it', 'app-player-pool-notice button'));
      await waitOutDebounce();
      unmount();

      expect(mocks.updateProjection).not.toHaveBeenCalled();
    });

    it('copies from the share token and opens the copy ready to be renamed', async () => {
      const { where } = await renderPage();

      fireEvent.click(the('[data-testid="copy-follow"]'));
      await flush();

      expect(mocks.copyFromShare).toHaveBeenCalledWith('tok123');
      expect(where.current).toEqual('/projections/copy9');
      expect(where.state).toEqual(renameOnOpenExtras.state);
    });

    // Angular's page stayed on the follow, since its router keeps a page whose id alone changed.
    describe('once copied', () => {
      const copied: ProjectionResponse = {
        ...mockProjection,
        id: 'copy9',
        name: "Copy of Alex's league",
      };

      const copyIt = async () => {
        mocks.loadProjection.mockImplementation((id) =>
          Promise.resolve(id === 'copy9' ? copied : followed),
        );
        const view = await renderPage();
        fireEvent.click(the('[data-testid="copy-follow"]'));
        await waitFor(() => expect(renameField()).not.toBeNull());
        await flush();
        return view;
      };

      it('shows the copy, editable, with its name waiting to be changed', async () => {
        const { container } = await copyIt();

        expect(renameField()?.value).toEqual("Copy of Alex's league");
        expect(document.activeElement).toBe(renameField());
        expect(container.querySelector('[data-testid="copy-follow"]')).toBeNull();
        expect(container.querySelector('[data-testid="follow-note"]')).toBeNull();
        expect(table().readOnly).toEqual(false);
      });

      it('saves an edit to the copy, and never to the follow', async () => {
        await copyIt();
        expect(mocks.updateProjection).not.toHaveBeenCalled();

        await setLeagueSize(14);
        await waitOutDebounce();

        expect(mocks.updateProjection.mock.calls.map(([id]) => id)).toEqual(['copy9']);
      });
    });
  });

  // A board's address opened by an account that does not hold it is answered 404: not a fault to
  // report, and not something trying again would fix.
  describe('a projection this account does not hold', () => {
    beforeEach(() => {
      mocks.getPlayers.mockResolvedValue([]);
      mocks.loadProjection.mockRejectedValue(new HttpError(404, '/api/v1/projections/p1'));
    });

    it('says so without reporting it, and goes back to the list', async () => {
      const { where } = await renderPage({ drawn: false });
      await waitFor(() => expect(where.current).toEqual('/projections'));

      expect(notifyNotice).toHaveBeenCalledWith(expect.stringContaining("isn't in this account"));
      expect(notifyError).not.toHaveBeenCalled();
    });
  });
});
