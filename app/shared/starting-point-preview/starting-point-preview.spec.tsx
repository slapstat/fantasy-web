import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, type RenderResult } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelBoardResponse } from '../../../src/app/api/models/model-board-response';
import type { PlayerProjection } from '../../../src/app/api/models/player-projection';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { SeededProjectionResponse } from '../../../src/app/api/models/seeded-projection-response';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_MIN_GOALIE_GAMES,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_SCORING_COLUMNS,
  DEFAULT_STAT_WEIGHTS,
} from '../../../src/app/draft-projection/projection-defaults';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../src/app/draft-projection/projection-settings-section/model';
import { readableDecimalSettings } from '../../../src/app/draft-projection/projection-settings-section/model-decimals';
import type { Goalie, Player, Skater } from '../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../src/app/models/position.model';
import type {
  GoalieScoringStats,
  SkaterScoringStats,
} from '../../../src/app/models/projection.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  type ScoringStatKey,
  SKATER_SCORING_STAT_KEYS,
} from '../../../src/app/models/stat-key.model';
import { ProjectionCalculation } from '../../../src/app/services/projection-calculation';
import { ProjectionRanking } from '../../../src/app/services/projection-ranking';
import { ProjectionSerializer } from '../../../src/app/services/projection-serializer-core';
import type { LeagueSettings } from '../../../src/app/shared/league-settings/league-settings';
import { squaredWithPool } from '../../../src/app/shared/pool-line';
import type { EntitlementSnapshot } from '../../account/entitlement-store';
import { entitlements } from '../../app-services';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import type { ProjectionsTableHeaderProps } from '../projections-table-header/projections-table-header';
import type {
  PreviewSource,
  StartingPointPreviewModel,
  StartingPointPreviewProps,
} from './starting-point-preview';

// Angular's starting-point-preview.spec.ts, case for case. Its `previewOf(fixture)` is the state
// `useStartingPointPreview` returns, read after each step as `preview()`; its mocked services are
// the API modules' functions, stubbed by what each is asked (Angular's one `getPlayers(limits?)`
// is React's `getPlayerSlice(limits)` and `getPlayers()`, answered by one stub as Angular's was);
// its mocked `AiProjectionAccess.readsWholeBoard` is the plan in the entitlement store. The header
// is drawn as ever, its props recorded, where ng-mocks read its inputs.

const mocks = vi.hoisted(() => ({
  seed: vi.fn(),
  modelBoard: vi.fn(),
  loadProjection: vi.fn(),
  getPlayers: vi.fn(),
  header: vi.fn(),
}));

vi.mock('../../projections/projection-model-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-model-api')>()),
  seed: (params: unknown) => mocks.seed(params),
  // The source only, as Angular's `board(source)` was asked; the abort signal is React's own.
  modelBoard: (source: unknown) => mocks.modelBoard(source),
  getPlayerSlice: (limits: unknown) => mocks.getPlayers(limits),
  getRookieIds: () => Promise.resolve(new Set<number>()),
}));
vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  getPlayers: () => mocks.getPlayers(),
  loadProjection: (id: string) => mocks.loadProjection(id),
}));
// The real header, its props recorded, as ng-mocks reads a component's inputs.
vi.mock('../projections-table-header/projections-table-header', async (original) => {
  const real =
    await original<typeof import('../projections-table-header/projections-table-header')>();
  function RecordedHeader(props: ProjectionsTableHeaderProps) {
    mocks.header(props);
    return <real.ProjectionsTableHeader {...props} />;
  }
  return { ...real, ProjectionsTableHeader: RecordedHeader };
});

const { useStartingPointPreview, StartingPointPreviewView } =
  await import('./starting-point-preview');
const { BoardCache } = await import('../../projections/board-cache');

const FREE: EntitlementSnapshot = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
  loadState: 'loaded',
};

/** What the preview held after its last render: Angular's `previewOf(fixture)`. */
const seen: { preview?: StartingPointPreviewModel } = {};

type HostProps = Omit<StartingPointPreviewProps, 'boardCache'>;

/** The page around the preview, with the cache a page hands it. */
function Host(props: HostProps) {
  const [boardCache] = useState(() => new BoardCache());
  const preview = useStartingPointPreview({ ...props, boardCache });
  useEffect(() => {
    seen.preview = preview;
  });
  return <StartingPointPreviewView preview={preview} />;
}

function preview(): StartingPointPreviewModel {
  if (!seen.preview) {
    throw new Error('The preview has not been drawn');
  }
  return seen.preview;
}

/** Every pending answer and the renders after it, as Angular's `whenStable` waits for them. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 8; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

describe('StartingPointPreviewComponent', () => {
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
      },
    },
  });

  const players = [
    skater(1, 'Best Player', 60),
    skater(2, 'Second Player', 50),
    skater(3, 'Third Player', 40),
    skater(4, 'Fourth Player', 30),
    skater(5, 'Fifth Player', 20),
    skater(6, 'Sixth Player', 10),
  ];

  /** The model rates the same players in the opposite order, so its preview cannot be mistaken. */
  const seeded: SeededProjectionResponse = {
    season: 2026,
    modelVersion: 'test-1',
    skaters: 700,
    goalies: 70,
    unmapped: 0,
    goaliesWithoutWorkload: 0,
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
        },
      },
    })),
  };

  const board: ProjectionResponse = {
    id: 'b1',
    kind: 'projection',
    name: 'A board',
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
          playerId: 2,
          type: 'skater',
          stats: { utility: { gp: 82 }, scoring: { goals: 64 } },
        },
      ],
    },
  };

  const { seed, modelBoard, loadProjection, getPlayers } = mocks;
  /** Free unless a test says otherwise: most of what is tested here is the teaser. */
  let readsWholeBoard: boolean | null;
  let view: RenderResult | undefined;
  let client: QueryClient;

  const setPlan = () =>
    entitlements.snapshot.set(
      readsWholeBoard === null
        ? { ...FREE, loadState: 'loading' }
        : { ...FREE, premium: readsWholeBoard },
    );

  beforeEach(() => {
    seed.mockReset();
    seed.mockImplementation(() => Promise.resolve(seeded));
    modelBoard.mockReset();
    loadProjection.mockReset();
    loadProjection.mockImplementation(() => Promise.resolve(board));
    getPlayers.mockReset();
    getPlayers.mockImplementation(() => Promise.resolve(players));
    mocks.header.mockReset();
    readsWholeBoard = false;
    seen.preview = undefined;
  });

  afterEach(() => {
    view?.unmount();
    view = undefined;
  });

  const tree = (props: Partial<HostProps>) => (
    <QueryClientProvider client={client}>
      <Host source={null} fallbackNote={null} {...props} />
    </QueryClientProvider>
  );

  /** Angular's `MockRender` of the template, with what each test set, its answers landed. */
  async function renderPreview(props: Partial<HostProps> = {}): Promise<HTMLElement> {
    setPlan();
    client = createQueryClient();
    view = render(tree(props));
    await flush();
    return view.container;
  }

  /** The host's bindings changed, as a test sets `fixture.componentInstance.source`. */
  async function rebind(props: Partial<HostProps>): Promise<void> {
    view!.rerender(tree(props));
    await flush();
  }

  it('draws nothing until something is picked', async () => {
    const root = await renderPreview({ fallbackNote: 'Nothing to copy yet.' });

    expect(preview().previewRows).toEqual([]);
    expect(root.querySelector('.preview-card')).toBeNull();
    expect(root.querySelector('.preview-note')!.textContent).toContain('Nothing to copy yet.');
  });

  it("previews a preset out of the top of last season's pool", async () => {
    const root = await renderPreview({ source: { kind: 'preset', preset: 'default' } });

    expect(preview().previewRows.map((row) => row.player.name)).toEqual([
      'Best Player',
      'Second Player',
      'Third Player',
      'Fourth Player',
      'Fifth Player',
    ]);
    expect(root.querySelector('.preview-card')).not.toBeNull();
  });

  /** Only the slice the BFF serves without a subscription — see PREVIEW_FETCH_LIMITS. */
  it("ranks the model's own lines under the AI preset, asking only for the top of them", async () => {
    await renderPreview({ source: { kind: 'preset', preset: 'model' } });

    expect(seed).toHaveBeenCalledWith({ skaterLimit: 25, goalieLimit: 1, source: 'model' });
    // The model's order, which is the reverse of last season's.
    expect(preview().previewRows.map((row) => row.player.name)).toEqual([
      'Sixth Player',
      'Fifth Player',
      'Fourth Player',
    ]);
  });

  /**
   * The model reads a player's type from the NHL and the pool from ESPN, which has listed a goalie
   * as a centre. A goalie line drawn in a skater's row holds none of the stats its cells read.
   */
  it("gives a player the pool's own line when the model has them as the other type", async () => {
    const goalieLine = {
      playerId: 6,
      type: 'goalie' as const,
      stats: { utility: { gp: 10 }, scoring: { w: 4, gs: 10 } },
    };
    seed.mockReturnValueOnce(
      Promise.resolve({
        ...seeded,
        players: [...seeded.players.filter((p) => p.playerId !== 6), goalieLine],
      }),
    );
    await renderPreview({ source: { kind: 'preset', preset: 'model' } });

    const row = preview().previewRows.find((r) => r.player.id === 6);
    expect(row?.projection).toEqual({ type: 'skater', playerId: 6, stats: players[5].stats });
  });

  it('says what the model is made of, under the model and nowhere else', async () => {
    const root = await renderPreview({ source: { kind: 'preset', preset: 'default' } });

    expect(root.textContent).not.toContain('MoneyPuck');

    await rebind({ source: { kind: 'preset', preset: 'model' } });

    expect(root.querySelector('.preview-note')!.textContent).toContain('Data © MoneyPuck.com');
  });

  it('credits MoneyPuck and makes no claim about what kind of number a row is', async () => {
    // The rows stopped being expected seasons at projection-service marcel-v88: they are lifted
    // toward what each rank of a season takes, so "leaders finish above their projection" would
    // now be wrong about the very rows it sits under.
    const root = await renderPreview({ source: { kind: 'preset', preset: 'model' } });

    const note = root.querySelector('.preview-note')!.textContent;
    expect(note.replace(/\s+/g, ' ').trim()).toBe(
      'The AI projection uses advanced stats from MoneyPuck. Data © MoneyPuck.com.',
    );
  });

  it('empties every row under From scratch, and asks the model for nothing', async () => {
    await renderPreview({ source: { kind: 'preset', preset: 'blank' } });

    const rows = preview().previewRows;
    expect(rows).toHaveLength(5);
    expect(rows.every((row) => row.score.fantasyPoints === 0)).toBe(true);
    expect(seed).not.toHaveBeenCalled();
  });

  it("previews a board with the board's own numbers and settings", async () => {
    await renderPreview({ source: { kind: 'board', id: 'b1' } });

    const rows = preview().previewRows;
    expect(rows.map((row) => row.player.name)).toEqual(['Second Player']);
    // 64, the board's own number, not the 50 last season gave the same player.
    expect((rows[0].projection.stats.scoring as SkaterScoringStats).goals).toEqual(64);
    expect(preview().previewScoringType).toEqual('category');
    expect([...preview().previewActiveColumns.scoring]).toEqual(['goals']);
  });

  /** Decoration: a board that will not download costs the table, and says so in the page's words. */
  it("falls back to the page's note when a board will not download", async () => {
    loadProjection.mockImplementation(() =>
      Promise.reject(new HttpError(502, '/api/v1/projections/b1')),
    );

    const root = await renderPreview({
      source: { kind: 'board', id: 'b1' },
      fallbackNote: 'Starts as an exact copy of A board, using its saved numbers.',
    });

    expect(preview().hasFailed).toBe(true);
    expect(root.querySelector('.preview-note')!.textContent).toContain('exact copy of A board');
    expect(root.querySelector('.preview-card')).toBeNull();
  });

  /**
   * A preview is read for its Total Points column, and 4.5 a goal against 6 is the difference
   * between two different boards. The row is the editor's own, minus the inputs.
   */
  it('says what the totals were scored with', async () => {
    await renderPreview({ source: { kind: 'preset', preset: 'default' } });

    const header = mocks.header.mock.lastCall![0] as ProjectionsTableHeaderProps;
    expect(header.showWeights).toBe(true);
    expect(header.readonly).toBe(true);
    expect(header.sortable).toBe(false);
  });

  describe('the AI preset', () => {
    const goalie = (id: number, name: string, wins: number): Goalie => ({
      type: 'goalie',
      id,
      name,
      teamAbbrev: 'TBL',
      stats: {
        utility: { gp: 60 },
        scoring: {
          ...(Object.fromEntries(
            GOALIE_SCORING_STAT_KEYS.map((key) => [key, 0]),
          ) as GoalieScoringStats),
          w: wins,
        },
      },
    });

    const skaterLine = (id: number, goals: number): PlayerProjection => ({
      playerId: id,
      type: 'skater',
      stats: {
        utility: { gp: 82, toiPerGame: 1200 },
        scoring: {
          ...(Object.fromEntries(SKATER_SCORING_STAT_KEYS.map((key) => [key, 0])) as Record<
            string,
            number
          >),
          goals,
          assists: 40,
        },
      },
    });

    const goalieLine = (id: number, wins: number): PlayerProjection => ({
      playerId: id,
      type: 'goalie',
      stats: {
        utility: { gp: 60 },
        scoring: {
          ...(Object.fromEntries(GOALIE_SCORING_STAT_KEYS.map((key) => [key, 0])) as Record<
            string,
            number
          >),
          w: wins,
        },
      },
    });

    /**
     * The case the teaser got wrong. Deep Skater is outside the top of last season's pool, so the
     * old preview, which ranked only what the pool's top and the model's top had in common, left
     * him out and put Vasilevskiy third. On the board Create writes he is there — the reconciler
     * backfills everyone the model does not reach — and outscores the goalie.
     */
    const vasilevskiy = goalie(7, 'Andrei Vasilevskiy', 80);
    const deepSkater = skater(8, 'Deep Skater', 5);
    const wholePool: Player[] = [...players, deepSkater, vasilevskiy];
    const topOfPool: Player[] = [...players, vasilevskiy];
    const createdBoard: ModelBoardResponse = {
      players: [
        ...[1, 2, 3, 4, 5, 6].map((id) => skaterLine(id, id * 10)),
        goalieLine(7, 80),
        // Last season's line in the pool says 5 goals; the board's row is what counts.
        skaterLine(8, 55),
        // A row the pool no longer holds: the editor does not open it, so neither may the preview.
        skaterLine(99, 500),
      ],
    };

    const givenThePools = () =>
      getPlayers.mockImplementation((limits?: unknown) =>
        Promise.resolve(limits ? topOfPool : wholePool),
      );

    /** What the editor ranks when it opens the board: its rows the pool holds, squared with it. */
    const editorOrder = (scoringType: 'points' | 'category') => {
      const byId = new Map(wholePool.map((player) => [player.id, player]));
      const serializer = new ProjectionSerializer();
      const projections = createdBoard.players
        .filter((row) => byId.has(row.playerId))
        .map((row) => squaredWithPool(serializer.toProjection(row), byId.get(row.playerId)));
      return new ProjectionRanking(new ProjectionCalculation())
        .rankOverall({
          projections,
          scoringType,
          statWeights: DEFAULT_STAT_WEIGHTS,
          activeScoringColumns: new Set<ScoringStatKey>(DEFAULT_SCORING_COLUMNS),
          leagueSize: DEFAULT_LEAGUE_SIZE,
          rosterSlots: DEFAULT_ROSTER_SLOTS,
          minGoalieGames: DEFAULT_MIN_GOALIE_GAMES,
          decimalSettings: readableDecimalSettings(projections, DEFAULT_DECIMAL_SETTINGS, true),
        })
        .slice(0, 5)
        .map((scored) => byId.get(scored.projection.playerId)?.name);
    };

    /** A league scored by category, as Angular's template bound `{ scoringType: 'category' }`. */
    const categoryLeague = { scoringType: 'category' } as LeagueSettings;

    const modelPreset: PreviewSource = { kind: 'preset', preset: 'model' };

    describe('for an account that reads the whole board', () => {
      beforeEach(() => {
        readsWholeBoard = true;
        givenThePools();
        modelBoard.mockImplementation(() => Promise.resolve(createdBoard));
      });

      it("ranks the board Create writes, so its top five are the editor's", async () => {
        await renderPreview({ source: modelPreset });

        const rows = preview().previewRows;
        expect(rows.map((row) => row.player.name)).toEqual([
          'Sixth Player',
          'Deep Skater',
          'Fifth Player',
          'Andrei Vasilevskiy',
          'Fourth Player',
        ]);
        expect(rows.map((row) => row.player.name)).toEqual(editorOrder('points'));
        expect(rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
        // The board's own number for the backfilled skater, not last season's.
        const deep = rows.find((row) => row.player.id === 8);
        expect((deep?.projection.stats.scoring as SkaterScoringStats).goals).toEqual(55);
        expect(seed).not.toHaveBeenCalled();
      });

      /** In category scoring every z-score depends on who else is on the board. */
      it("matches the editor's order in a category league too", async () => {
        await renderPreview({ source: modelPreset, leagueSettings: categoryLeague });

        expect(preview().previewRows.map((row) => row.player.name)).toEqual(
          editorOrder('category'),
        );
      });

      /** The rest of the season is the same board at another length, so it is previewed the same way. */
      it("ranks the rest of the season's own board under that preset", async () => {
        const root = await renderPreview({ source: { kind: 'preset', preset: 'rest_of_season' } });

        expect(modelBoard).toHaveBeenCalledWith('rest_of_season');
        expect(preview().previewRows.map((row) => row.player.name)).toEqual(editorOrder('points'));
        expect(root.querySelector('.preview-note')!.textContent).toContain('Data © MoneyPuck.com');
        expect(seed).not.toHaveBeenCalled();
      });

      it('asks for the other board when the pick moves between the two AI presets', async () => {
        await renderPreview({ source: modelPreset });
        await rebind({ source: { kind: 'preset', preset: 'rest_of_season' } });

        expect(modelBoard.mock.calls).toEqual([['model'], ['rest_of_season']]);
      });

      it('asks for the board afresh each time the preset is picked, never from a copy', async () => {
        await renderPreview({ source: modelPreset });
        await rebind({ source: { kind: 'preset', preset: 'default' } });
        await rebind({ source: { kind: 'preset', preset: 'model' } });

        expect(modelBoard).toHaveBeenCalledTimes(2);
      });

      it('falls back to the note when the board will not download', async () => {
        modelBoard.mockImplementation(() =>
          Promise.reject(new HttpError(502, '/api/v1/projection-model/board')),
        );
        const root = await renderPreview({ source: modelPreset });

        expect(preview().hasFailed).toBe(true);
        expect(root.querySelector('.preview-card')).toBeNull();
      });
    });

    describe('for a free account', () => {
      beforeEach(() => {
        givenThePools();
        seed.mockImplementation(() =>
          Promise.resolve({ ...seeded, players: [...createdBoard.players.slice(0, 7)] }),
        );
      });

      /** Alexander's call, 2026-09-24: the teaser ranks skaters only, numbered among themselves. */
      it('previews skaters only, numbered one to five among them', async () => {
        await renderPreview({ source: modelPreset });

        const rows = preview().previewRows;
        expect(rows.map((row) => row.player.type)).toEqual(Array(5).fill('skater'));
        expect(rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
        expect(rows.map((row) => row.player.name)).toEqual([
          'Sixth Player',
          'Fifth Player',
          'Fourth Player',
          'Third Player',
          'Second Player',
        ]);
        expect(modelBoard).not.toHaveBeenCalled();
      });

      it("asks for the rest of the season's top under that preset, as narrowly", async () => {
        await renderPreview({ source: { kind: 'preset', preset: 'rest_of_season' } });

        expect(seed).toHaveBeenCalledWith({
          skaterLimit: 25,
          goalieLimit: 1,
          source: 'rest_of_season',
        });
        expect(preview().previewRows).toHaveLength(5);
        expect(modelBoard).not.toHaveBeenCalled();
      });

      // Angular's rows read the failed seed's value, which throws, so its template stays as it
      // was last drawn: on the spinner. Kept for parity.
      it('stays on its spinner when the teaser will not download', async () => {
        seed.mockImplementation(() =>
          Promise.reject(new HttpError(502, '/api/v1/projection-model/seed')),
        );
        const root = await renderPreview({ source: modelPreset });

        expect(preview().isLoading).toBe(true);
        expect(root.querySelector('.preview-card')).toBeNull();
        expect(root.querySelector('.preview-note .loading-inline')?.textContent).toContain(
          'Loading preview',
        );
      });

      it('previews skaters only in a category league as well', async () => {
        await renderPreview({ source: modelPreset, leagueSettings: categoryLeague });

        const rows = preview().previewRows;
        expect(rows).toHaveLength(5);
        expect(rows.every((row) => row.player.type === 'skater')).toBe(true);
        expect(rows.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
      });
    });

    /** The entitlement says non-premium until it lands; a subscriber must not get the teaser first. */
    it('fetches nothing of the model until the entitlement has landed', async () => {
      readsWholeBoard = null;
      await renderPreview({ source: modelPreset });

      expect(preview().isLoading).toBe(true);
      expect(seed).not.toHaveBeenCalled();
      expect(modelBoard).not.toHaveBeenCalled();
    });
  });
});
