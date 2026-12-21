import { QueryClientProvider } from '@tanstack/react-query';
import { act, type RenderResult } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { ModelBoardResponse } from '../../../src/app/api/models/model-board-response';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { SeededProjectionResponse } from '../../../src/app/api/models/seeded-projection-response';
import type { Goalie, Player, Skater } from '../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../src/app/models/position.model';
import type {
  GoalieScoringStats,
  SkaterScoringStats,
} from '../../../src/app/models/projection.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  SKATER_SCORING_STAT_KEYS,
} from '../../../src/app/models/stat-key.model';
import type { EntitlementSnapshot } from '../../account/entitlement-store';
import { api, entitlements, features } from '../../app-services';
import { NO_FEATURES } from '../../features/features';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import { analytics } from '../../reporting/reporting';
import type {
  StartingPointPreviewModel,
  StartingPointPreviewProps,
} from '../../shared/starting-point-preview/starting-point-preview';
import { notifications } from '../../shared/toast/notifications';
import { renderAt, type Where } from '../../testing/render-at';
import type { ProjectionCreateModel } from './projection-create-state';

// Angular's projection-create.spec.ts, case for case. Its `fixture.point.componentInstance` is the
// state `useProjectionCreate` returns, read after each step as `page()`, and its `previewOf(fixture)`
// the state the real preview inside it holds, read as `preview()`. Its mocked storage, player and
// model services are the API modules' functions, stubbed by what each is asked (Angular's one
// `getPlayers(limits?)` is React's `getPlayerSlice(limits)` and `getPlayers()`, answered by one
// stub as Angular's was); its mocked feature, season and entitlement services are the runtime
// flags, the season's status as the BFF answers it, and the plan. Its router's `navigate` is where
// the page's router went (`where.current`). Angular's mocked board cache returned the board at
// once, so a create from a copy was sent by the time `create()` returned; here the board is a
// promise, and a case waits for it (`flush`) before reading what was sent.

const mocks = vi.hoisted(() => ({
  listEditable: vi.fn<() => Promise<ProjectionSummaryResponse[]>>(),
  createProjection: vi.fn(),
  loadProjection: vi.fn<(id: string) => Promise<ProjectionResponse>>(),
  getPlayers: vi.fn<(limits?: unknown) => Promise<Player[]>>(),
  seed: vi.fn(),
  modelBoard: vi.fn(),
  seen: recorded(),
}));

/** Where the page and its preview are kept after each render, for the steps to read. */
function recorded(): { page?: ProjectionCreateModel; preview?: StartingPointPreviewModel } {
  return {};
}

vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  listEditable: () => mocks.listEditable(),
  createProjection: (request: unknown) => mocks.createProjection(request),
  loadProjection: (id: string) => mocks.loadProjection(id),
  getPlayers: () => mocks.getPlayers(),
}));
vi.mock('../../projections/projection-model-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-model-api')>()),
  seed: (params: unknown) => mocks.seed(params),
  // The source only, as Angular's `board(source)` was asked; the abort signal is React's own.
  modelBoard: (source: unknown) => mocks.modelBoard(source),
  getPlayerSlice: (limits: unknown) => mocks.getPlayers(limits),
  getRookieIds: () => Promise.resolve(new Set([3])),
}));
// The preview is kept real: these tests read the page through the table it draws, which is what
// the page is for. Its own contract is covered in starting-point-preview.spec.tsx. Its state is
// recorded, as ng-mocks finds the component instance.
vi.mock('../../shared/starting-point-preview/starting-point-preview', async (original) => {
  const real =
    await original<typeof import('../../shared/starting-point-preview/starting-point-preview')>();
  function RecordedPreview(props: StartingPointPreviewProps) {
    const preview = real.useStartingPointPreview(props);
    useEffect(() => {
      mocks.seen.preview = preview;
    });
    return <real.StartingPointPreviewView preview={preview} />;
  }
  return { ...real, StartingPointPreview: RecordedPreview };
});
// The icon stands in for itself, as ng-mocks mocks it: which one was asked for.
vi.mock('../../shared/icon/icon', () => ({
  Icon: ({ name }: { name: string }) => <app-icon data-name={name} />,
}));

const { ProjectionCreateView } = await import('./projection-create');
const { CREATE_PRESETS, requestedPreset, useProjectionCreate } =
  await import('./projection-create-state');

const FREE: EntitlementSnapshot = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
  loadState: 'loaded',
};

function Probe() {
  const page = useProjectionCreate();
  // Kept once the render is in, as `act` waits for, so a step reads what the reader would see.
  useEffect(() => {
    mocks.seen.page = page;
  });
  return <ProjectionCreateView page={page} />;
}

/** The page as it stands now: Angular's `fixture.point.componentInstance`. */
function page(): ProjectionCreateModel {
  if (!mocks.seen.page) {
    throw new Error('The page has not been drawn');
  }
  return mocks.seen.page;
}

/** The preview the page draws, read where these tests used to read the page itself. */
function preview(): StartingPointPreviewModel {
  if (!mocks.seen.preview) {
    throw new Error('The preview has not been drawn');
  }
  return mocks.seen.preview;
}

/** One step of the spec's, and the render it causes. */
function step(run: (page: ProjectionCreateModel) => void): void {
  act(() => run(page()));
}

/** Every pending answer and the renders after it, as Angular's `whenStable` waits for them. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 8; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

describe('ProjectionCreateComponent', () => {
  const created: ProjectionResponse = {
    id: 'new-id',
    kind: 'projection',
    name: 'Dynasty',
    season: '20262027',
    autoNamed: false,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
    data: { settings: {} as never, players: [] },
  };

  const source: ProjectionResponse = {
    id: 'src',
    kind: 'projection',
    name: 'Source',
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
        leagueSize: 10,
        rosterSlots: { c: 1, lw: 1, rw: 1, w: 0, f: 0, d: 2, util: 1, bn: 2, g: 2 },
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
              goals: 64,
            },
          },
        },
      ],
    },
  };

  const summary: ProjectionSummaryResponse = {
    id: 'p1',
    kind: 'projection',
    name: 'My Projection',
    draftStatus: 'none',
    season: '20262027',
    autoNamed: false,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
  };

  const skater = (id: number, name: string, goals: number): Skater => ({
    type: 'skater',
    id,
    name,
    teamAbbrev: 'TOR',
    positions: new Set<SkaterPosition>(['C']),
    stats: {
      utility: { gp: 82, toiPerGame: 1200 },
      scoring: {
        ...(Object.fromEntries(
          SKATER_SCORING_STAT_KEYS.map((key) => [key, 0]),
        ) as SkaterScoringStats),
        goals,
        assists: 40,
        // Inverse to the goals, so sorting by hits is a different five in a different order.
        hits: 100 - goals,
      },
    },
  });

  // Enough games to be a qualified starter, but a modest enough season to rank below every
  // skater — which is what makes the reserved goalie row worth having.
  const goalie: Goalie = {
    type: 'goalie',
    id: 7,
    name: 'Only Goalie',
    teamAbbrev: 'WPG',
    stats: {
      utility: { gp: 40 },
      scoring: {
        ...(Object.fromEntries(
          GOALIE_SCORING_STAT_KEYS.map((key) => [key, 0]),
        ) as GoalieScoringStats),
        w: 1,
        sv: 10,
        ga: 5,
      },
    },
  };

  const skaters = [
    skater(1, 'Best Player', 60),
    skater(2, 'Second Player', 50),
    skater(3, 'Third Player', 40),
    skater(4, 'Fourth Player', 30),
    skater(5, 'Fifth Player', 20),
    skater(6, 'Sixth Player', 10),
  ];

  const players = [...skaters, goalie];

  // The model reaches three of the six skaters and none of the goalie, and rates them in the
  // opposite order to last season — so a preview drawn from it cannot be mistaken for the
  // last-season one.
  const seeded: SeededProjectionResponse = {
    season: 2026,
    modelVersion: 'test-1',
    skaters: 3,
    goalies: 0,
    unmapped: 0,
    goaliesWithoutWorkload: 2,
    players: [4, 5, 6].map((id) => ({
      playerId: id,
      type: 'skater' as const,
      stats: {
        utility: { gp: 82, toiPerGame: 1200 },
        scoring: {
          ...(Object.fromEntries(SKATER_SCORING_STAT_KEYS.map((key) => [key, 0])) as Record<
            string,
            number
          >),
          goals: id * 10,
          assists: 40,
          hits: 0,
        },
      },
    })),
  };

  /**
   * What Create writes from the AI preset: the model's lines, and last season's for everyone the
   * model does not reach — the BFF's reconciliation, done by hand.
   */
  const reached = new Set(seeded.players.map((row) => row.playerId));
  const createdBoard: ModelBoardResponse = {
    players: [
      ...seeded.players,
      ...players
        .filter((player) => !reached.has(player.id))
        .map((player) => ({
          playerId: player.id,
          type: player.type,
          stats: player.stats,
        })),
    ],
  };

  const { listEditable, createProjection, loadProjection, getPlayers, seed } = mocks;
  const board = mocks.modelBoard;

  /** The query string the page opened with. */
  let search: string;
  /** A subscriber unless a test says otherwise, so the AI projection is open to the page. */
  let premium: boolean;
  let aiProjection: boolean;
  /** A season under way unless a test says otherwise, so the rest of it is on the page. */
  let restOfSeasonAvailable: boolean;
  let view: (RenderResult & { where: Where }) | undefined;
  let notifyError: MockInstance<typeof notifications.error>;

  const setFeatures = () =>
    features.snapshot.set({
      settled: true,
      flags: { ...NO_FEATURES, aiProjection, restOfSeasonPreset: true },
    });

  beforeEach(() => {
    search = '';
    premium = true;
    aiProjection = true;
    restOfSeasonAvailable = true;
    for (const mock of [listEditable, createProjection, loadProjection, getPlayers, seed, board]) {
      mock.mockReset();
    }
    listEditable.mockResolvedValue([]);
    createProjection.mockResolvedValue(created);
    loadProjection.mockResolvedValue(source);
    getPlayers.mockResolvedValue(players);
    seed.mockResolvedValue(seeded);
    board.mockResolvedValue(createdBoard);
    notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
    vi.spyOn(analytics, 'capture').mockImplementation(() => undefined);
    // The season's status, as Angular's mocked `RestOfSeasonService.available` gives it.
    vi.spyOn(api, 'GET').mockImplementation(((path: string) =>
      path === '/api/v1/projection-model/rest-of-season/status'
        ? Promise.resolve({
            data: { available: restOfSeasonAvailable },
            response: new Response(null, { status: 200 }),
          })
        : Promise.reject(new Error(`Unexpected GET ${path}`))) as never);
    mocks.seen.page = undefined;
    mocks.seen.preview = undefined;
  });

  afterEach(() => {
    view?.unmount();
    view = undefined;
  });

  /** Drawn with what each test set, as `MockRender`: a page of its own, its answers landed. */
  async function render(): Promise<RenderResult & { where: Where }> {
    view?.unmount();
    setFeatures();
    entitlements.snapshot.set({ ...FREE, premium });
    view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <Probe />
      </QueryClientProvider>,
      `/projections/new${search}`,
    );
    await flush();
    return view;
  }

  const root = () => view!.container;

  const texts = (selector: string) =>
    Array.from(root().querySelectorAll<HTMLElement>(selector)).map((element) =>
      element.textContent?.trim(),
    );

  /** Where the router went, as Angular's spec reads its mocked `navigate`. */
  const went = () => view!.where.current;

  /** What the page asked the server to create, call by call. */
  const sent = (call = 0) =>
    createProjection.mock.calls[call][0] as {
      name: string;
      source?: string;
      data: { players: unknown[]; draft?: unknown; settings: Record<string, never> };
    };

  describe('the preset a link asks for', () => {
    it.each([
      ['the AI projection', 'model'],
      ['the rest of the season', 'rest_of_season'],
    ])('opens on %s when the link says so', async (_name, preset) => {
      search = `?start=${preset}`;
      await render();

      expect(page().startingPoint).toEqual({ kind: 'preset', source: preset });
    });

    /**
     * The AI preset is offered only once the BFF has said it serves the model, and the page
     * falls back to the first card whenever the picked one is not offered. The pick has to
     * wait for the answer, or the answer would undo it.
     */
    it('waits for the environment to offer the preset before picking it', async () => {
      search = '?start=model';
      aiProjection = false;
      await render();
      expect(page().startingPoint).toEqual({ kind: 'preset', source: 'default' });

      aiProjection = true;
      act(() => setFeatures());
      expect(page().startingPoint).toEqual({ kind: 'preset', source: 'model' });
    });

    it('ignores a value that names no preset', async () => {
      search = '?start=own1';
      await render();

      expect(page().startingPoint).toEqual({ kind: 'preset', source: 'default' });
    });

    it('only knows the presets the page has', () => {
      expect(requestedPreset('model')).toEqual('model');
      expect(requestedPreset('blank')).toEqual('blank');
      expect(requestedPreset('copy')).toBeNull();
      expect(requestedPreset(undefined)).toBeNull();
    });
  });

  it('loads the existing projections', async () => {
    await render();
    expect(page().isLoading).toEqual(false);
  });

  it('prefills the name with a suggestion and requires one to create', async () => {
    await render();

    expect(page().name).toEqual('My Projection');
    expect(page().canCreate).toEqual(true);
    step((component) => component.setName('   '));
    expect(page().canCreate).toEqual(false);
  });

  it('suffixes the suggested name when it is already taken', async () => {
    listEditable.mockResolvedValue([
      { ...summary, id: 'p1', name: 'My Projection' },
      { ...summary, id: 'p2', name: 'My Projection 2' },
    ]);

    await render();

    expect(page().name).toEqual('My Projection 3');
  });

  // An imported board takes a name as surely as one of the user's own does: they are listed
  // together, and the server keeps them in one namespace.
  it('skips a name an imported board is already using', async () => {
    listEditable.mockResolvedValue([
      { ...summary, id: 'p1', name: 'My Projection' },
      { ...summary, id: 's1', kind: 'imported' as const, name: 'My Projection 2' },
    ]);

    await render();

    expect(page().name).toEqual('My Projection 3');
  });

  // The server refuses it either way; this is about hearing so on the field rather than in a
  // toast after the round trip.
  it('blocks a name already taken, and says so on the field', async () => {
    listEditable.mockResolvedValue([
      { ...summary, id: 's1', kind: 'imported' as const, name: "Erik's board" },
    ]);

    await render();

    step((component) => component.setName("  Erik's board  "));

    expect(page().nameTaken).toBe(true);
    expect(page().canCreate).toEqual(false);
    expect(root().querySelector('.field-error')!.textContent).toContain(
      'A projection with that name already exists',
    );

    step((component) => component.setName('Something else'));
    expect(page().nameTaken).toBe(false);
    expect(page().canCreate).toEqual(true);
  });

  it('creates a projection and navigates to edit mode', async () => {
    await render();

    step((component) => component.setName('Dynasty'));
    step((component) => component.create());
    await flush();

    expect(createProjection).toHaveBeenCalledOnce();
    expect(went()).toBe('/projections/new-id');
  });

  // Names are unique per user, and the name is a field on this page, so a clash is something to
  // say here rather than a reason to leave.
  it('says the name is taken when the server rejects it (409), and stays put', async () => {
    createProjection.mockRejectedValueOnce(new HttpError(409, '/api/v1/projections'));
    await render();

    step((component) => component.setName('Dynasty'));
    step((component) => component.create());
    await flush();

    expect(notifyError).toHaveBeenCalledWith('A projection with that name already exists.');
    expect(went()).toBe('/projections/new');
    expect(page().isCreating).toEqual(false);
  });

  // The toast is all the user sees; the report behind it is all we see, so it carries what the
  // BFF answered rather than the sentence alone.
  it('reports what the server answered when it refuses for a reason the page has no words for', async () => {
    createProjection.mockRejectedValueOnce(
      new HttpError(400, '/api/v1/projections', {
        code: 'BAD_REQUEST',
        message: 'source=rest_of_season is unavailable',
      }),
    );
    await render();

    step((component) => component.setName('Dynasty'));
    step((component) => component.create());
    await flush();

    expect(notifyError).toHaveBeenCalledWith("Couldn't create the projection. Please try again.", {
      status: 400,
      code: 'BAD_REQUEST',
      message: 'source=rest_of_season is unavailable',
    });
    expect(went()).toBe('/projections/new');
    expect(page().isCreating).toEqual(false);
  });

  describe('the three groups of starting points', () => {
    const listed: ProjectionSummaryResponse[] = [
      { ...summary, id: 'own1', kind: 'projection' as const, name: 'Dynasty' },
      {
        ...summary,
        id: 'shared1',
        kind: 'imported' as const,
        name: "Alex's board",
        origin: { shareToken: 'tok', authorUsername: 'alex' },
      },
    ];

    /** A spreadsheet upload: the same `imported` kind, and none of somebody else's ownership. */
    const fromSheet: ProjectionSummaryResponse = {
      ...summary,
      id: 'sheet1',
      kind: 'imported' as const,
      name: 'My sheet',
    };

    /**
     * The split is who owns the board, not how it arrived. A spreadsheet the user uploaded is
     * theirs, so it is a starting point among their own rather than among what they follow.
     */
    it("counts a spreadsheet upload among the user's own starting points", async () => {
      listEditable.mockResolvedValue([...listed, fromSheet]);

      await render();

      expect(page().ownProjections.map((row) => row.id)).toEqual(['own1', 'sheet1']);
      expect(page().followedBoards.map((row) => row.id)).toEqual(['shared1']);
      expect(page().sourceLabel(fromSheet)).toEqual('From a spreadsheet');
    });

    /** The door to a spreadsheet stands in the group the upload lands in, not beside the link. */
    it("puts the upload with the user's own boards and the follow field with the followed", async () => {
      listEditable.mockResolvedValue([...listed, fromSheet]);

      await render();

      step((component) => component.setSourceKind('projection'));
      expect(root().querySelector('app-spreadsheet-import-button')).not.toBeNull();
      expect(root().querySelector('app-share-import')).toBeNull();

      step((component) => component.setSourceKind('following'));
      expect(root().querySelector('app-share-import')).not.toBeNull();
      expect(root().querySelector('app-spreadsheet-import-button')).toBeNull();
    });

    it("picks a spreadsheet upload among the user's own boards", async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      step((component) => component.onUploaded({ id: 'sheet9' } as ProjectionResponse));
      await flush();

      expect(page().sourceKind).toEqual('projection');
      expect(page().isCopyOf('sheet9')).toBe(true);
      expect(listEditable).toHaveBeenCalledTimes(2);
    });

    it('splits what the user has into their own and what was shared with them', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      expect(page().ownProjections.map((row) => row.id)).toEqual(['own1']);
      expect(page().followedBoards.map((row) => row.id)).toEqual(['shared1']);
      expect(page().sourceLabel(listed[1])).toEqual('Following alex');
    });

    it('opens with last season picked, so there is always an answer', async () => {
      await render();

      expect(page().startingPoint).toEqual({ kind: 'preset', source: 'default' });
      expect(page().canCreate).toEqual(true);
    });

    // The three groups were tabs, and a tab holds an answer of its own: a copy picked under one
    // and a preset under another were both live at once, and pressing Create used whichever tab
    // happened to be open. One value cannot do that — picking either replaces the other.
    it('holds one starting point, so picking a preset drops a copy', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      step((component) => component.selectCopyFrom('shared1'));
      expect(page().isCopyOf('shared1')).toBe(true);

      step((component) => component.selectPreset('model'));
      expect(page().isCopyOf('shared1')).toBe(false);
      expect(page().isPreset('model')).toBe(true);

      step((component) => component.create());
      expect(sent().source).toEqual('model');
    });

    // Four cards, each with an icon and what picking it means. The boards used to be radio rows
    // under the presets, all on the page at once, so a user with a few projections faced ten
    // radios before the question had registered.
    // The same shape as the draft picker: a segment per kind carrying its count, and the cards
    // of the open kind under it. The page opens on the presets, so the boards are one press away.
    it('asks for the kind with a segmented control, and cards for the open kind', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      expect(texts('.kind-name')).toEqual(['Preset', 'Your projection', 'Following']);
      expect(texts('.kind-count')).toEqual([`${CREATE_PRESETS.length}`, '1', '1']);
      expect(
        Array.from(root().querySelectorAll<HTMLElement>('.segmented .kind')).map((segment) =>
          segment.getAttribute('aria-pressed'),
        ),
      ).toEqual(['true', 'false', 'false']);

      // The presets are the open kind, one card each, with the first checked.
      expect(texts('.row-name')).toEqual(CREATE_PRESETS.map((preset) => preset.name));
      expect(root().querySelectorAll('.row-icon app-icon')).toHaveLength(CREATE_PRESETS.length);
      expect(root().querySelector('.row')?.classList.contains('row--selected')).toBe(true);
      // Folded, not gone: the segments say how many boards there are, one press away.
      expect(root().querySelector('app-projection-import')).toBeNull();
    });

    // Switching to a kind checks its first card, so Create is never a press away from nothing.
    it('checks the first card of the kind that is opened', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      step((component) => component.setSourceKind('projection'));
      expect(page().startingPoint).toEqual({ kind: 'copy', id: 'own1' });
      expect(page().canCreate).toEqual(true);
      expect(texts('.row-name')).toEqual(['Dynasty']);

      step((component) => component.setSourceKind('following'));
      expect(page().startingPoint).toEqual({ kind: 'copy', id: 'shared1' });
      expect(root().querySelector('.row-meta')?.textContent?.trim()).toContain('Following alex');
      // The paste field belongs to the followed kind, where such a board comes from.
      expect(root().querySelector('app-share-import')).not.toBeNull();

      // A pick the user made is kept when the kind is left and come back to.
      step((component) => {
        component.setSourceKind('preset');
        component.setSourceKind('following');
      });
      expect(page().startingPoint).toEqual({ kind: 'copy', id: 'shared1' });
    });

    // An empty kind is still an answer to "what kind", so its segment stays; only Create waits.
    it('holds Create back on a kind with nothing in it', async () => {
      await render();

      step((component) => component.setSourceKind('projection'));

      expect(page().startingPoint).toEqual({ kind: 'copy', id: null });
      expect(page().copiedBoard).toBeNull();
      expect(page().canCreate).toEqual(false);
      expect(root().querySelector('.group-empty')?.textContent).toContain(
        'No saved projections yet',
      );
      expect(root().querySelector('.row')).toBeNull();
      expect(root().querySelector('.preview-note')?.textContent).toContain('Nothing to copy');

      step((component) => component.setSourceKind('preset'));
      expect(page().canCreate).toEqual(true);
    });

    // A copy is previewed out of the board it would copy — its rows, its numbers, its columns.
    // It used to be a sentence naming the board, because the page never downloaded one.
    it('previews the board a copy would be made of', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      expect(page().copiedBoard).toBeNull();

      step((component) => component.selectCopyFrom('shared1'));
      await flush();

      expect(page().copiedBoard?.id).toEqual('shared1');
      // The board's own row, with the board's own number on it — not the 60 goals last season
      // gave the same player, which is what every preset preview would show.
      const rows = preview().previewRows;
      expect(rows.map((row) => row.player.name)).toEqual(['Best Player']);
      expect((rows[0].projection.stats.scoring as SkaterScoringStats).goals).toEqual(64);
      expect(root().querySelector('.preview-card')).not.toBeNull();
    });

    // The board is scored and drawn the way it will open in the editor: a category board is not
    // previewed as a points one, and the columns are the ones it keeps.
    it("previews a copy with the board's own settings", async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      step((component) => component.selectCopyFrom('own1'));
      await flush();

      expect(preview().previewScoringType).toEqual('category');
      expect([...preview().previewActiveColumns.scoring]).toEqual(['goals']);
      expect([...preview().previewActiveColumns.utility]).toEqual(['gp']);
      expect(preview().previewDecimalSettings.goals).toEqual(0);
    });

    // Half a megabyte a board, so the preview's copy is the one Create sends — and picking a
    // board again after wandering off it does not fetch it a second time.
    it('downloads a board once, however often it is picked or created from', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      step((component) => component.selectCopyFrom('own1'));
      await flush();
      step((component) => component.selectPreset('default'));
      step((component) => component.selectCopyFrom('own1'));
      await flush();
      step((component) => component.create());
      await flush();

      expect(loadProjection).toHaveBeenCalledOnce();
      expect(createProjection).toHaveBeenCalledWith(
        expect.objectContaining({ data: source.data, source: undefined }),
      );
    });

    // The preview is decoration: a board that will not download costs the page the table, not
    // the sentence that was there before there was one, and not the Create button.
    it('names the board when its rows cannot be downloaded', async () => {
      listEditable.mockResolvedValue(listed);
      loadProjection.mockRejectedValue(new HttpError(502, '/api/v1/projections/shared1'));

      await render();

      step((component) => component.selectCopyFrom('shared1'));
      await flush();

      expect(preview().hasFailed).toEqual(true);
      expect(page().canCreate).toEqual(true);
      expect(root().querySelector('.preview-note')!.textContent).toContain('exact copy of');
      expect(root().querySelector('.preview-card')).toBeNull();
    });

    // A copy carries rows only the client has, whoever made them — the same path the user's own
    // projections take, which is the point of listing both as starting points.
    it('copies a shared board verbatim, sending no source', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      step((component) => component.selectCopyFrom('shared1'));
      step((component) => component.create());
      await flush();

      expect(createProjection).toHaveBeenCalledWith(
        expect.objectContaining({ data: source.data, source: undefined }),
      );
    });

    it('picks a board the moment it is followed, and re-reads the list it belongs in', async () => {
      listEditable.mockResolvedValue(listed);

      await render();

      step((component) => component.onFollowed({ id: 'fresh1' } as ProjectionResponse));
      await flush();

      // A followed board is the Following kind's, so the page opens it and checks the new card.
      expect(page().sourceKind).toEqual('following');
      expect(page().isCopyOf('fresh1')).toBe(true);
      expect(listEditable).toHaveBeenCalledTimes(2);
    });
  });

  it('creates from scratch with default (points) settings', async () => {
    await render();

    step((component) => component.create());

    expect(createProjection).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          settings: expect.objectContaining({ scoringType: 'points' }),
        }),
      }),
    );
  });

  // The player rows are ~0.5 MB the client had just downloaded, and uploading them back was
  // failing outright for at least one user in production. The server derives them from source.
  it('asks the server to fill in the players instead of uploading them', async () => {
    await render();

    step((component) => component.create());

    const request = sent();
    expect(request.source).toEqual('default');
    expect(request.data.players).toEqual([]);
  });

  it('asks for zeroed players when creating a blank projection', async () => {
    await render();

    step((component) => component.selectPreset('blank'));
    step((component) => component.create());

    expect(sent().source).toEqual('blank');
  });

  // A copy carries rows that only the client has, so it must keep sending them.
  it('sends no source when copying an existing projection', async () => {
    await render();

    step((component) => component.selectCopyFrom('src'));
    step((component) => component.create());
    await flush();

    expect(sent().source).toBeUndefined();
  });

  it('copies the source projection data (settings and players) verbatim', async () => {
    await render();

    step((component) => component.selectCopyFrom('src'));
    step((component) => component.create());
    await flush();

    expect(createProjection).toHaveBeenCalledWith(expect.objectContaining({ data: source.data }));
  });

  describe('league settings', () => {
    it('opens a preset on the league a new projection has, and a copy on its own', async () => {
      await render();

      expect(page().leagueSettings?.scoringType).toEqual('points');

      step((component) => component.selectCopyFrom('src'));
      await flush();

      expect(page().leagueSettings?.scoringType).toEqual('category');
      expect(page().leagueSettings?.minGoalieGames).toEqual(25);
    });

    it('scores the preview by the league set here', async () => {
      await render();

      step((component) =>
        component.setLeagueSettings({ ...component.leagueSettings!, scoringType: 'category' }),
      );

      expect(preview().leagueSettings?.scoringType).toEqual('category');
    });

    it('creates a preset with the league set here', async () => {
      await render();

      step((component) =>
        component.setLeagueSettings({ ...component.leagueSettings!, scoringType: 'category' }),
      );
      step((component) =>
        component.setStatWeights({ ...component.leagueSettings!.statWeights, goals: 9 }),
      );
      step((component) => component.create());

      const request = sent();
      expect(request.source).toEqual('default');
      expect(request.data.settings['scoringType']).toEqual('category');
      expect(request.data.settings['statWeights']['goals']).toEqual(9);
    });

    it('lays the league set here over a copy, and keeps its rows', async () => {
      await render();

      step((component) => component.selectCopyFrom('src'));
      await flush();
      step((component) =>
        component.setLeagueSettings({ ...component.leagueSettings!, scoringType: 'points' }),
      );
      step((component) => component.create());
      await flush();

      const request = sent();
      expect(request.data.settings['scoringType']).toEqual('points');
      expect(request.data.settings['decimalSettings']['goals']).toEqual(0);
      expect(request.data.players).toHaveLength(1);
      expect(request.data.draft).toBeUndefined();
    });

    // The presets differ only in their numbers, so a league set with one picked stays with the
    // others: an imported league falling back to the defaults on a preset switch read as lost.
    it('keeps the league set for one preset when another is picked', async () => {
      await render();

      step((component) =>
        component.setLeagueSettings({
          ...component.leagueSettings!,
          leagueSize: 14,
          yahooSync: {
            leagueName: 'My league',
            leagueKey: '465.l.1',
            syncedAt: '2026-09-17T00:00:00Z',
          },
        }),
      );
      step((component) => component.selectPreset('blank'));

      expect(page().leagueSettings?.leagueSize).toEqual(14);
      expect(page().leagueSettings?.yahooSync?.leagueName).toEqual('My league');
      step((component) => component.create());
      expect(sent().data.settings['yahooSync']?.['leagueName']).toEqual('My league');
    });

    // A board carries a league of its own: the presets' league is not laid over it, and is still
    // there on the way back.
    it('keeps a board on its own league and the presets on theirs', async () => {
      await render();

      step((component) =>
        component.setLeagueSettings({ ...component.leagueSettings!, leagueSize: 14 }),
      );
      step((component) => component.selectCopyFrom('src'));
      await flush();
      expect(page().leagueSettings?.leagueSize).not.toEqual(14);

      step((component) => component.selectPreset('default'));
      expect(page().leagueSettings?.leagueSize).toEqual(14);
    });

    // An import says which league the user plays in, which is as true of a copy as of a preset.
    it('creates a copy with the league imported while a preset was picked', async () => {
      await render();

      step((component) =>
        component.setLeagueSettings({
          ...component.leagueSettings!,
          scoringType: 'points',
          yahooSync: {
            leagueName: 'My league',
            leagueKey: '465.l.1',
            syncedAt: '2026-09-17T00:00:00Z',
          },
        }),
      );
      step((component) => component.selectCopyFrom('src'));
      await flush();

      expect(page().leagueSettings?.yahooSync?.leagueName).toEqual('My league');
      expect(page().leagueSettings?.scoringType).toEqual('points');
      // Not something an import sets, so the board's own stays.
      expect(page().leagueSettings?.minGoalieGames).toEqual(25);
      step((component) => component.create());
      await flush();
      const request = sent();
      expect(request.data.settings['yahooSync']?.['leagueName']).toEqual('My league');
      expect(request.data.settings['scoringType']).toEqual('points');
      expect(request.data.players).toHaveLength(1);
    });

    it('says the settings can be changed later', async () => {
      await render();

      expect(root().querySelector('.league .field-hint')!.textContent).toContain(
        'change these later',
      );
    });

    // The import's label under the cards is deliberately not among them: it is a way into the
    // starting-point section, and as a fourth heading it made the page read as five steps.
    it('heads its three sections, and only those, with a heading', async () => {
      await render();

      expect(texts('h2')).toEqual(['Starting point', 'League settings', 'Preview']);
    });
  });

  // The board's own top five, whoever they turn out to be. Under these stats that is all
  // skaters — the goalie ranks below them and is not lifted into the last seat.
  const topFive = ['Best Player', 'Second Player', 'Third Player', 'Fourth Player', 'Fifth Player'];

  it('previews the top players with the stats last season gave them', async () => {
    await render();

    const rows = preview().previewRows;
    expect(rows.map((row) => row.player.name)).toEqual(topFive);
    // Numbered by their place in the preview, the way the editor numbers its own view.
    expect(rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(rows[0].projection.stats.scoring).toEqual(
      expect.objectContaining({ goals: 60, assists: 40 }),
    );
    expect(rows[0].projection.stats.utility.gp).toEqual(82);
    expect(rows[0].score.fantasyPoints).toBeGreaterThan(0);
    expect(rows.every((row) => row.player.type === 'skater')).toBe(true);
  });

  // The goalie minimum is a category-league rule (see ProjectionRanking.isQualified), and a new
  // projection opens in points mode — so the preview must not put the editor's "Below league
  // minimum" marker on a goalie who would never carry one there.
  it('leaves a barely-played goalie unmarked, as points scoring does', async () => {
    // A board short enough that the goalie is in the preview on its own merits — there is no
    // reserved seat lifting it in any more.
    getPlayers.mockResolvedValue([
      ...skaters.slice(0, 3),
      { ...goalie, stats: { ...goalie.stats, utility: { gp: 5 } } },
    ]);

    await render();

    const goalieRow = preview().previewRows.find((row) => row.player.name === 'Only Goalie');
    expect(goalieRow).toBeDefined();
    expect(goalieRow?.belowMinGames).toEqual(false);
  });

  // The preview shows the columns the editor opens with — the goalie ones included, so they read
  // as the editor's empty cells rather than being quietly left out.
  it('previews the columns a new projection opens with', async () => {
    await render();

    expect([...preview().previewActiveColumns.utility]).toEqual(['gp']);
    expect([...preview().previewActiveColumns.scoring]).toEqual([
      'goals',
      'assists',
      'ppp',
      'hits',
      'blocks',
      'w',
      'sv',
      'ga',
    ]);
  });

  // Same players in the same rows, emptied — the point of the preview is that only the numbers
  // change, so the score has to go to zero with the stats that produced it.
  it('zeroes every previewed stat and score when starting from scratch', async () => {
    await render();

    step((component) => component.selectPreset('blank'));

    const rows = preview().previewRows;
    expect(rows.map((row) => row.player.name)).toEqual(topFive);
    const values = rows.flatMap((row) => [
      ...Object.values(row.projection.stats.scoring),
      ...Object.values(row.projection.stats.utility),
      row.score.fantasyPoints,
      row.score.zScore,
    ]);
    expect(values.every((value) => value === 0)).toEqual(true);
    // Nobody is projected for any games yet, so nobody is called short of them either.
    expect(rows.some((row) => row.belowMinGames)).toEqual(false);
  });

  // Five rows do not need the pool. Asking for it was half a megabyte to draw them.
  it('downloads only the top of the board', async () => {
    await render();

    expect(getPlayers).toHaveBeenCalledWith({ skaters: 25, goalies: 10 });
    expect(preview().previewRows).toHaveLength(5);
  });

  // The preview is the editor's table in a card, so it takes the same scroll shell: its stat
  // columns run off the right edge here exactly as they do there, and the card is 760px wide.
  it("gives the preview table the editor's scroll shell", async () => {
    await render();

    const wrapper = root().querySelector('.preview-card > .table-scroll > .table-wrapper');
    expect(wrapper).not.toBeNull();
    expect(wrapper!.getAttribute('appTableScroll')).toEqual('Preview');
  });

  it('marks the rookies the editor would mark', async () => {
    await render();

    const rows = preview().previewRows;
    expect(rows.filter((row) => row.rookie).map((row) => row.player.name)).toEqual([
      'Third Player',
    ]);
  });

  // A failed player read model is not a reason to block the form: the preview is decoration.
  it('still lets you create when the preview cannot load', async () => {
    getPlayers.mockRejectedValue(new HttpError(502, '/api/v1/players/skaters'));

    await render();

    expect(preview().hasFailed).toEqual(true);
    expect(page().loadError).toEqual(false);
    expect(page().canCreate).toEqual(true);
  });

  // The preset list is the whole of this page's offer, so an environment whose BFF does not serve
  // the AI projection must not list it, and 'default' is still what the page opens on.
  it('drops the AI preset where the BFF does not serve the AI projection', async () => {
    aiProjection = false;
    await render();

    expect(page().presets.map((preset) => preset.source)).toEqual(['default', 'blank']);
    expect(page().isPreset('default')).toBe(true);
    expect(seed).not.toHaveBeenCalled();
  });

  // The answer is a request, so it can land after the page is drawn. The card joins the list
  // then, without moving the pick the page opened on.
  it('offers the AI preset once the BFF says it serves it', async () => {
    aiProjection = false;
    await render();

    aiProjection = true;
    act(() => setFeatures());
    // The season's status is asked for only once the model is served, and lands a turn later.
    await flush();

    expect(page().presets.map((preset) => preset.source)).toEqual([
      'default',
      'model',
      'rest_of_season',
      'blank',
    ]);
    expect(page().isPreset('default')).toBe(true);
  });

  it('leaves the rest of the season out between seasons', async () => {
    restOfSeasonAvailable = false;
    await render();

    expect(page().presets.map((preset) => preset.source)).toEqual(['default', 'model', 'blank']);
  });

  it('creates from the rest of the season, filled in by the server like the AI projection', async () => {
    await render();

    step((component) => component.setName('From here on'));
    step((component) => component.selectPreset('rest_of_season'));
    await flush();
    step((component) => component.create());
    await flush();

    expect(sent().source).toEqual('rest_of_season');
    expect(sent().data.players).toEqual([]);
    expect(went()).toBe(`/projections/${created.id}`);
  });

  /** The names say it: "AI Projection" and "AI Rest of Season" need no line under them. */
  it('puts no line under a preset name', async () => {
    await render();

    expect(texts('.row-meta')).toEqual([]);
  });

  it("asks the server for the model's lines when the AI preset is picked", async () => {
    await render();

    step((component) => component.setName('Dynasty'));
    step((component) => component.selectPreset('model'));
    await flush();
    step((component) => component.create());

    expect(sent().source).toEqual('model');
  });

  /**
   * The model projects a season in fractions. Shown at the defaults, which were written for last
   * season's counted stats, every one of them would be printed as a whole number and the preview
   * of the AI projection would be indistinguishable from the preview of last season.
   */
  it("shows the model's fractions rather than rounding them to whole numbers", async () => {
    board.mockResolvedValueOnce({
      players: seeded.players.map((player) => ({
        ...player,
        stats: {
          utility: { ...player.stats.utility, gp: 78.6 },
          scoring: { ...player.stats.scoring, goals: 49.43, assists: 40 },
        },
      })),
    });
    await render();

    step((component) => component.selectPreset('model'));
    await flush();

    const decimals = preview().previewDecimalSettings;
    expect(decimals.goals).toEqual(1);
    expect(decimals.gp).toEqual(1);
    // Whole in every row the model returned, so it is still written as one.
    expect(decimals.assists).toEqual(0);
  });

  // Where nothing is sold every account reads the whole board, so the preview is the board
  // Create writes rather than the free teaser's slice of the model.
  it('asks for the board Create would write, not a slice of the model', async () => {
    await render();

    step((component) => component.selectPreset('model'));
    await flush();

    expect(board).toHaveBeenCalledOnce();
    expect(seed).not.toHaveBeenCalled();
  });

  it('does not download the model until the AI preset is picked', async () => {
    await render();

    expect(board).not.toHaveBeenCalled();

    step((component) => component.selectPreset('model'));
    await flush();

    expect(board).toHaveBeenCalledOnce();
  });

  // The server fills everyone the model does not reach with last season's line, so the preview
  // ranks them too: leaving them out is what put a goalie third on a board that opens with him
  // seventh.
  it('previews the board Create writes, last-season rows for the players the model misses included', async () => {
    await render();

    step((component) => component.selectPreset('model'));
    await flush();

    expect(preview().previewRows.map((row) => row.player.name)).toEqual([
      'Best Player',
      'Sixth Player',
      'Second Player',
      'Fifth Player',
      'Third Player',
    ]);
  });

  it("scores the preview on the model's numbers, not last season's", async () => {
    await render();

    const lastSeason = preview().previewRows.find((row) => row.player.id === 6);
    step((component) => component.selectPreset('model'));
    await flush();
    const projected = preview().previewRows.find((row) => row.player.id === 6);

    expect(lastSeason).toBeUndefined();
    expect(projected?.projection.type).toEqual('skater');
    expect((projected?.projection.stats.scoring as SkaterScoringStats).goals).toEqual(60);
    expect(projected?.score.fantasyPoints).toBeGreaterThan(0);
  });

  /** MoneyPuck's terms require the credit, so it has to travel with the model's own numbers. */
  it('says what the model is made of, under the model and nowhere else', async () => {
    await render();

    expect(root().textContent).not.toContain('MoneyPuck');

    step((component) => component.selectPreset('model'));
    await flush();

    const note = root().querySelector('.preview-note')!;
    expect(note.textContent).toContain('advanced stats from MoneyPuck');
    expect(note.textContent).toContain('Data © MoneyPuck.com');
  });

  /**
   * Locked, not hidden: someone who cannot see the AI projection has no reason to buy it. The
   * card stays pickable, the preview draws the model's own top five for anyone, and the page's
   * one button becomes the way to Premium.
   */
  describe('when the AI projection is behind a subscription', () => {
    beforeEach(() => {
      premium = false;
    });

    it('marks the card locked but leaves it on the page and pickable', async () => {
      await render();

      step((component) => component.selectPreset('model'));
      await flush();

      expect(page().aiProjectionLocked).toBe(true);
      expect(page().isPreset('model')).toBe(true);
      expect(root().querySelectorAll('.row--locked')).toHaveLength(2);
    });

    /** The rest of the season is the model's lines too: locked with them, never a way around them. */
    it('locks the rest of the season with the AI projection', async () => {
      await render();

      step((component) => component.setName('From here on'));
      step((component) => component.selectPreset('rest_of_season'));
      await flush();

      expect(page().aiProjectionLocked).toBe(true);
      expect(page().canCreate).toBe(false);
      step((component) => component.create());
      expect(createProjection).not.toHaveBeenCalled();
    });

    /**
     * The teaser. A request this narrow is the preview the BFF serves to everyone, so a free
     * account sees the model's own top skaters rather than a description of them.
     */
    it('previews the top of the model even while it is locked', async () => {
      await render();

      step((component) => component.selectPreset('model'));
      await flush();

      expect(seed).toHaveBeenCalledWith({ skaterLimit: 25, goalieLimit: 1, source: 'model' });
      expect(board).not.toHaveBeenCalled();
      expect(preview().previewRows.length).toBeGreaterThan(0);
      expect(root().querySelector('.preview-card')).not.toBeNull();
    });

    it('offers the way to Premium where the Create button would be', async () => {
      await render();

      step((component) => component.selectPreset('model'));
      await flush();

      const action = root().querySelector('a.create-button');
      expect(action).not.toBeNull();
      expect(action!.textContent.trim()).toEqual('Unlock with Premium');
      // Angular's spec read the mocked `routerLink`; a React link writes where it goes as `href`.
      expect(action!.getAttribute('href')).toEqual('/premium');
    });

    /** A Create button that can only be refused is worse than one that is plainly not offered. */
    it('stands the Create button down while the locked starting point is picked', async () => {
      await render();

      step((component) => component.selectPreset('model'));
      await flush();

      expect(page().canCreate).toBe(false);
      expect(root().querySelector('button.create-button')).toBeNull();

      step((component) => component.selectPreset('default'));
      await flush();

      expect(page().canCreate).toBe(true);
      expect(root().querySelector('button.create-button')).not.toBeNull();
      expect(root().querySelector('a.create-button')).toBeNull();
    });

    it('previews the board Create would write for a subscriber', async () => {
      premium = true;
      await render();

      step((component) => component.selectPreset('model'));
      await flush();

      expect(board).toHaveBeenCalled();
      expect(seed).not.toHaveBeenCalled();
      expect(root().querySelector('a.create-button')).toBeNull();
      expect(page().canCreate).toBe(true);
    });

    /**
     * A subscription that lapsed while the page was open is the one way to reach the server's
     * refusal from here, and telling someone to retry it would be telling them to keep failing.
     */
    it('says what a refused create actually needs, rather than telling anyone to retry', async () => {
      createProjection.mockRejectedValueOnce(new HttpError(403, '/api/v1/projections'));
      await render();

      step((component) => component.create());
      await flush();

      expect(notifyError).toHaveBeenCalledWith(expect.stringContaining('part of Premium'));
      expect(notifyError).not.toHaveBeenCalledWith(expect.stringContaining('try again'));
    });
  });
});
