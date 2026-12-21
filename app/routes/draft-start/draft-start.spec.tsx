import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, type RenderResult, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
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
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import {
  LAST_SEASON_PRESET_NAME,
  MODEL_PRESET_NAME,
  type Preset,
  PRESETS,
} from '../../../src/app/models/preset';
import type { EntitlementSnapshot } from '../../account/entitlement-store';
import { api, entitlements, features } from '../../app-services';
import { NO_FEATURES } from '../../features/features';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import { loadPopovers } from '../../shared/popover/popover';
import { notifications } from '../../shared/toast/notifications';
import { renderAt, type Where } from '../../testing/render-at';
import type { DraftStartModel } from './use-draft-start';

// Angular's draft-start.spec.ts, case for case. Its `fixture.point.componentInstance` is the state
// `useDraftStart` returns, read after each step as `page()`; its mocked storage service is the
// page's API calls, stubbed by what each is asked; its mocked feature, season and entitlement
// services are the runtime flags, the season's status as the BFF answers it, and the plan. Its
// router's `navigate` is where the page's router went (`where.current`).

const mocks = vi.hoisted(() => ({
  listAll: vi.fn<() => Promise<ProjectionSummaryResponse[]>>(),
  deleteProjection: vi.fn<(id: string) => Promise<void>>(),
  renameProjection: vi.fn<(id: string, name: string) => Promise<unknown>>(),
  createProjection: vi.fn(),
  loadProjection: vi.fn(),
}));

vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  listAll: () => mocks.listAll(),
  deleteProjection: (id: string) => mocks.deleteProjection(id),
  renameProjection: (id: string, name: string) => mocks.renameProjection(id, name),
  createProjection: mocks.createProjection,
  loadProjection: mocks.loadProjection,
}));
// The icon stands in for itself, as ng-mocks mocks it: which one was asked for.
vi.mock('../../shared/icon/icon', () => ({
  Icon: ({ name }: { name: string }) => <app-icon data-name={name} />,
}));

const { DraftStartView } = await import('./draft-start');
const { useDraftStart } = await import('./use-draft-start');

const LAST_SEASON = PRESETS.find((preset) => preset.id === 'last_season')!;
const MODEL = PRESETS.find((preset) => preset.id === 'model')!;
const REST_OF_SEASON = PRESETS.find((preset) => preset.id === 'rest_of_season')!;

const FREE: EntitlementSnapshot = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
  loadState: 'loaded',
};

/** What the page held after its last render: Angular's `fixture.point.componentInstance`. */
const seen: { page?: DraftStartModel } = {};

function Probe() {
  const page = useDraftStart();
  // Kept once the render is in, as `act` waits for, so a step reads what the reader would see.
  useEffect(() => {
    seen.page = page;
  });
  return <DraftStartView page={page} />;
}

/** The page as it stands now. */
function page(): DraftStartModel {
  if (!seen.page) {
    throw new Error('The page has not been drawn');
  }
  return seen.page;
}

/** One step of the spec's, and the render it causes. */
function step(run: (page: DraftStartModel) => void): void {
  act(() => run(page()));
}

/** Every pending answer and the renders after it, as Angular's `whenStable` waits for them. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 8; turn++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  }
}

/** An answer that has not come yet, and the way to make it come. */
function pending<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('DraftStartComponent', () => {
  const summary = (
    id: string,
    kind: ProjectionSummaryResponse['kind'],
    draftStatus: ProjectionSummaryResponse['draftStatus'] = 'none',
    updatedAt = '2026-06-01T00:00:00Z',
    preset: Preset = LAST_SEASON,
  ): ProjectionSummaryResponse => ({
    id,
    name: kind === 'draft' ? preset.name : `Projection ${id}`,
    kind,
    ...(kind === 'draft' ? { preset: preset.id } : {}),
    draftStatus,
    season: '20262027',
    autoNamed: true,
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt,
  });

  /** A draft played against one of the user's own boards, rather than against a preset. */
  const boardDraft = (
    id: string,
    sourceProjectionId: string,
    name = `Projection ${sourceProjectionId}`,
    draftStatus: ProjectionSummaryResponse['draftStatus'] = 'in_progress',
  ): ProjectionSummaryResponse => ({
    ...summary(id, 'draft', draftStatus),
    name,
    preset: undefined,
    sourceProjectionId,
  });

  const imported = (
    id: string,
    author: string,
    name = `Board ${id}`,
  ): ProjectionSummaryResponse => ({
    ...summary(id, 'imported'),
    name,
    origin: { shareToken: `token-${id}`, authorUsername: author },
  });

  /** A spreadsheet upload: the same `imported` kind, and none of somebody else's ownership. */
  const spreadsheet = (id: string, name = `Sheet ${id}`): ProjectionSummaryResponse => ({
    ...summary(id, 'imported'),
    name,
  });

  /** The query string the page opened with. */
  let search: string;
  let premium: boolean;
  let aiProjection: boolean;
  let restOfSeasonAvailable: boolean;
  let view: (RenderResult & { where: Where }) | undefined;
  let notifyError: MockInstance<typeof notifications.error>;
  /** Every request the page sent that would write something: none of the cases below may. */
  let writes: MockInstance[];
  const { listAll, deleteProjection, renameProjection, createProjection, loadProjection } = mocks;

  const setFeatures = () =>
    features.snapshot.set({
      settled: true,
      flags: { ...NO_FEATURES, aiProjection, restOfSeasonPreset: true },
    });

  beforeAll(async () => {
    await loadPopovers();
  });

  beforeEach(() => {
    search = '';
    premium = false;
    aiProjection = true;
    restOfSeasonAvailable = false;
    for (const mock of [listAll, deleteProjection, renameProjection, createProjection]) {
      mock.mockReset();
    }
    loadProjection.mockReset();
    listAll.mockResolvedValue([summary('p1', 'projection')]);
    createProjection.mockResolvedValue({ id: 'preset1' });
    deleteProjection.mockResolvedValue(undefined);
    renameProjection.mockImplementation((id, name) => Promise.resolve({ id, name }));
    notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
    // The season's status, as Angular's mocked `RestOfSeasonService.available` gives it.
    vi.spyOn(api, 'GET').mockImplementation(((path: string) =>
      path === '/api/v1/projection-model/rest-of-season/status'
        ? Promise.resolve({
            data: { available: restOfSeasonAvailable },
            response: new Response(null, { status: 200 }),
          })
        : Promise.reject(new Error(`Unexpected GET ${path}`))) as never);
    writes = (['POST', 'PUT', 'PATCH', 'DELETE'] as const).map((method) =>
      vi.spyOn(api, method).mockRejectedValue(new Error(`Unexpected ${method}`)),
    );
    seen.page = undefined;
  });

  afterEach(() => {
    view?.unmount();
    view = undefined;
  });

  /** Drawn with what each test set, as `MockRender`: a page of its own, its answers landed. */
  async function mount(): Promise<RenderResult & { where: Where }> {
    view?.unmount();
    setFeatures();
    entitlements.snapshot.set({ ...FREE, premium });
    view = renderAt(
      <QueryClientProvider client={createQueryClient()}>
        <Probe />
      </QueryClientProvider>,
      `/draft${search}`,
    );
    await flush();
    return view;
  }

  /** Angular's `render`, which hands back the component. */
  const render = async () => {
    await mount();
    return page;
  };

  const texts = (selector: string) =>
    Array.from(view!.container.querySelectorAll<HTMLElement>(selector)).map((element) =>
      element.textContent?.trim(),
    );

  const menuPanel = () => document.querySelector('.draft-menu-panel');

  /** Where the router went, as Angular's spec reads its mocked `navigate`. */
  const went = () => view!.where.current;

  it('offers the projections newest-updated first and keeps the drafts out of them', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection', 'none', '2026-06-01T00:00:00Z'),
      summary('preset1', 'draft', 'in_progress'),
      summary('p2', 'projection', 'none', '2026-06-10T00:00:00Z'),
    ]);

    const component = await render();

    expect(component().projections.map((projection) => projection.id)).toEqual(['p2', 'p1']);
    expect(component().drafts.map((draft) => draft.id)).toEqual(['preset1']);
  });

  it('opens a draft at its own address, which is not the board it was played against', async () => {
    await render();

    step((component) => component.openDraft({ id: 'd1', draftStatus: 'in_progress' } as never));

    expect(went()).toBe('/drafts/d1');
  });

  it('opens a finished draft on its board too', async () => {
    await render();

    step((component) => component.openDraft({ id: 'd1', draftStatus: 'finished' } as never));

    expect(went()).toBe('/drafts/d1');
  });

  // The draft is created by the draft page once its setup is confirmed. Saving it here, before
  // the teams and order were asked for, left an empty board behind whenever someone backed out.
  it('opens the setup for a new preset draft without saving anything yet', async () => {
    await render();

    step((component) => component.selectPreset(LAST_SEASON));
    step((component) => component.start());

    expect(createProjection).not.toHaveBeenCalled();
    expect(went()).toBe('/draft/new/preset/last_season');
  });

  it('opens the setup for a draft against a board without writing to the board', async () => {
    await render();

    step((component) => component.setSourceKind('projection'));
    step((component) => component.start());

    for (const write of writes) {
      expect(write).not.toHaveBeenCalled();
    }
    expect(went()).toBe('/draft/new/board/p1');
  });

  /**
   * The whole of what the old model could not do. A preset that has been drafted against is
   * still on offer, and Start begins a second draft rather than resuming the first: the draft
   * that exists is its own row in the list above.
   */
  it('keeps a preset on offer once it has a draft, and starts another', async () => {
    listAll.mockResolvedValue([summary('preset1', 'draft', 'in_progress')]);

    const component = await render();

    expect(component().availablePresets.map((preset) => preset.id)).toEqual([
      'last_season',
      'model',
    ]);
    expect(component().drafts.map((draft) => draft.id)).toEqual(['preset1']);

    step((page) => page.selectPreset(LAST_SEASON));
    step((page) => page.start());

    expect(went()).toBe('/draft/new/preset/last_season');
  });

  it('keeps a board on offer once it has drafts, however many', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection'),
      boardDraft('d1', 'p1'),
      boardDraft('d2', 'p1'),
    ]);

    const component = await render();

    expect(component().projections.map((board) => board.id)).toEqual(['p1']);
    expect(component().drafts.map((draft) => draft.id)).toEqual(['d1', 'd2']);
  });

  // The league is the draft setup's to ask for now, so Start carries nothing but what the draft
  // is played against — and reads nothing either: no board is downloaded to show its league.
  describe('starting a draft', () => {
    it('opens the setup for a preset with nothing but the preset', async () => {
      listAll.mockResolvedValue([]);
      await render();

      step((component) => component.start());

      expect(createProjection).not.toHaveBeenCalled();
      expect(went()).toBe('/draft/new/preset/last_season');
    });

    it('opens the setup for a board without reading or writing it', async () => {
      await render();
      step((component) => component.setSourceKind('projection'));

      step((component) => component.start());

      expect(loadProjection).not.toHaveBeenCalled();
      for (const write of writes) {
        expect(write).not.toHaveBeenCalled();
      }
      expect(went()).toBe('/draft/new/board/p1');
    });
  });

  it('reloads the sources on retry after a failed load', async () => {
    listAll.mockRejectedValue(new Error('boom'));

    const component = await render();
    expect(component().hasLoadError).toBe(true);

    listAll.mockResolvedValue([summary('p1', 'projection')]);
    step((page) => page.retry());
    await flush();

    expect(component().hasLoadError).toBe(false);
    expect(component().projections.map((projection) => projection.id)).toEqual(['p1']);
  });

  /**
   * The split is who owns the board, not how it arrived: a spreadsheet the user uploaded is
   * theirs to draft against like anything else they made, and only a followed board is not.
   */
  it('keeps the boards the user follows apart from the ones that are theirs', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection'),
      spreadsheet('s1'),
      imported('i1', 'alex'),
      summary('preset1', 'draft'),
    ]);

    const component = await render();

    expect(component().projections.map((projection) => projection.id)).toEqual(['p1', 's1']);
    expect(component().followed.map((board) => board.id)).toEqual(['i1']);
  });

  it('says whose numbers a row holds', async () => {
    const component = await render();

    expect(component().sourceLabel(imported('i1', 'alex'))).toEqual('Following alex');
    expect(component().sourceLabel(summary('p1', 'projection'))).toEqual('Your projection');
    // A draft says what it was played against — unless that is what it is still called, as a
    // draft the server just named is.
    expect(component().sourceLabel(summary('preset1', 'draft'))).toEqual('');
    expect(component().sourceLabel({ ...summary('preset1', 'draft'), name: 'Mock #3' })).toEqual(
      "From Last Season's Stats",
    );
  });

  it('says what the timestamp on a draft means, which is not the same once it is over', async () => {
    const component = await render();

    expect(component().timingLabel(summary('p1', 'projection', 'in_progress'))).toEqual(
      'last pick',
    );
    expect(component().timingLabel(summary('p2', 'projection', 'finished'))).toEqual('finished');
  });

  it('gathers every draft into one list, unfinished first and newest first within that', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection', 'none'),
      summary('preset1', 'draft', 'in_progress', '2026-06-02T00:00:00Z'),
      { ...boardDraft('d1', 'p1'), updatedAt: '2026-06-09T00:00:00Z' },
      {
        ...boardDraft('d2', 'p1'),
        draftStatus: 'finished' as const,
        updatedAt: '2026-06-20T00:00:00Z',
      },
    ]);

    const component = await render();

    // The finished one sorts last despite being the most recently touched: a draft still being
    // made is what the section is for.
    expect(component().drafts.map((draft) => draft.id)).toEqual(['d1', 'preset1', 'd2']);
  });

  /**
   * The two sections are about different things: what exists, and what a new draft would be
   * played against. No row appears in both, because a draft and the board it was copied from are
   * two rows — which is also what lets the board stay on offer while its draft is under way.
   */
  it('lists the drafts above and the boards below, with no row in both', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection', 'none'),
      summary('p2', 'projection', 'none'),
      imported('i1', 'alex'),
      boardDraft('d1', 'p1'),
      summary('preset1', 'draft', 'in_progress'),
    ]);

    const component = await render();
    const ids = [...component().drafts, ...component().projections, ...component().followed].map(
      (row) => row.id,
    );

    expect(ids).toEqual(['d1', 'preset1', 'p1', 'p2', 'i1']);
    expect(new Set(ids).size).toEqual(ids.length);
  });

  // A file becomes a projection, and projections are made on the new-projection page, which the
  // user's own group links to. Only the follow field, under the followed boards, makes a source
  // here.
  it('offers no upload, and the follow field only with the followed', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection'), imported('i1', 'alex')]);

    const { container: root } = await mount();

    step((component) => component.setSourceKind('projection'));
    expect(root.querySelector('app-spreadsheet-import-button')).toBeNull();
    expect(root.querySelector('app-share-import')).toBeNull();
    expect(root.querySelector('.create-projection')).not.toBeNull();

    step((component) => component.setSourceKind('following'));
    expect(root.querySelector('app-share-import')).not.toBeNull();
    expect(root.querySelector('app-spreadsheet-import-button')).toBeNull();
  });

  it('re-reads the sources when a board is followed, so it joins the list', async () => {
    await mount();

    step((component) => component.onFollowed('i9'));
    await flush();

    // The list is what the group reads from, and the copy is not in the one already fetched.
    expect(listAll).toHaveBeenCalledTimes(2);
  });

  it('starts the AI preset, not last season', async () => {
    await render();

    step((component) => component.selectPreset(MODEL));
    step((component) => component.start());

    expect(went()).toBe('/draft/new/preset/model');
  });

  // The row is the only way in here, so dropping it is what switching the feature off means.
  it('drops the AI preset from the picker where the BFF does not serve the AI projection', async () => {
    aiProjection = false;
    const component = await render();

    expect(component().availablePresets.map((preset) => preset.id)).toEqual(['last_season']);
  });

  it('offers the rest of the season beside the AI projection while a season is under way', async () => {
    restOfSeasonAvailable = true;
    const component = await render();

    expect(component().availablePresets.map((preset) => preset.id)).toEqual([
      'last_season',
      'model',
      'rest_of_season',
    ]);
    step((page) => page.selectPreset(REST_OF_SEASON));
    step((page) => page.start());
    expect(went()).toBe('/draft/new/preset/rest_of_season');
  });

  it('leaves the rest of the season out between seasons', async () => {
    const component = await render();

    expect(component().availablePresets.map((preset) => preset.id)).toEqual([
      'last_season',
      'model',
    ]);
  });

  /** The names say it: "AI Projection" and "AI Rest of Season" need no line under them. */
  it('puts no line under a preset name', async () => {
    restOfSeasonAvailable = true;
    listAll.mockResolvedValue([]);
    await mount();

    expect(texts('.row-meta')).toEqual([]);
  });

  /**
   * Both presets and both boards can be drafted repeatedly, so what the page has to get right is
   * no longer which draft belongs to which preset — it is that a draft says what it was played
   * against, since its name may have been changed since.
   */
  it('says what each draft was played against', async () => {
    listAll.mockResolvedValue([
      summary('lastSeason1', 'draft', 'in_progress', '2026-06-01T00:00:00Z'),
      summary('model1', 'draft', 'finished', '2026-06-02T00:00:00Z', MODEL),
      summary('p1', 'projection'),
      boardDraft('d1', 'p1', 'Beer League'),
      boardDraft('d2', 'gone', 'Orphan'),
    ]);

    const component = await render();
    const labelOf = (id: string) =>
      component().sourceLabel(component().drafts.find((draft) => draft.id === id)!);

    // Nothing where the draft is still called after what it was played against, which is every
    // draft the server named; something the moment it has a name of its own.
    expect(labelOf('lastSeason1')).toEqual('');
    expect(labelOf('model1')).toEqual('');
    expect(labelOf('d1')).toEqual('From Projection p1');
    expect(labelOf('d2')).toEqual('Projection deleted');
    expect(component().draftLabel('in_progress')).toEqual('Resume draft');
    expect(component().draftLabel('finished')).toEqual('View draft');
  });

  // The choice is made in steps: the kind first, and the page opens on the user's own boards when
  // there are any. The other two kinds are segments that say how much they hold.
  it('asks for the kind of source first, opening on your projections with the rest folded', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection', 'none'), imported('i1', 'alex')]);

    const { container } = await mount();

    // Nothing is drafted yet, so the page is one question rather than two.
    expect(texts('.section-title')).toEqual(['Start a new draft']);
    expect(texts('.kind-name')).toEqual(['Preset', 'Your projection', 'Following']);
    expect(texts('.kind-count')).toEqual(['2', '1', '1']);
    // A segmented control, not radios: the pressed one is said on the button itself.
    const pressed = () =>
      Array.from(container.querySelectorAll<HTMLElement>('.segmented .kind')).map((segment) =>
        segment.getAttribute('aria-pressed'),
      );
    expect(pressed()).toEqual(['false', 'true', 'false']);
    expect(page().sourceKind).toEqual('projection');
    expect(texts('.row-name')).toEqual(['Projection p1']);

    step((component) => component.setSourceKind('preset'));
    expect(pressed()).toEqual(['true', 'false', 'false']);
    // One step, a heading over it: the league is the draft setup's to ask, and there is no
    // preview. The import's label under the cards is deliberately not one: it is a way into the
    // step, not a step.
    expect(texts('h3')).toEqual(['What do you want to draft against?']);
    expect(texts('.row-name')).toEqual([LAST_SEASON_PRESET_NAME, MODEL_PRESET_NAME]);
    expect(container.querySelector('app-projection-import')).toBeNull();
  });

  // One card for every choice, whichever tile is open. The presets were cards and the boards a
  // ruled list for a release, and switching tiles then switched the control under them.
  it('draws every choice as the same card, whichever tile is open', async () => {
    restOfSeasonAvailable = true;
    listAll.mockResolvedValue([summary('p1', 'projection', 'none'), imported('i1', 'alex')]);

    const { container: root } = await mount();
    const cards = () => Array.from(root.querySelectorAll<HTMLElement>('.row'));
    const selected = () => cards().map((card) => card.classList.contains('row--selected'));
    step((component) => component.setSourceKind('preset'));

    // Presets: three cards, an icon on each, the checked one marked on the card itself.
    expect(cards()).toHaveLength(PRESETS.length);
    expect(root.querySelectorAll('.row-icon app-icon')).toHaveLength(PRESETS.length);
    expect(selected()).toEqual([true, false, false]);
    step((component) => component.selectPreset(MODEL));
    expect(selected()).toEqual([false, true, false]);

    // The same card for a projection and for a shared board: radio, icon, outline and meta.
    for (const kind of ['projection', 'following'] as const) {
      step((component) => component.setSourceKind(kind));
      expect(cards()).toHaveLength(1);
      expect(root.querySelectorAll('.row-icon app-icon')).toHaveLength(1);
      expect(root.querySelectorAll('.row-choice input[type="radio"]')).toHaveLength(1);
      expect(selected()).toEqual([true]);
      expect(root.querySelector('.row-meta')).not.toBeNull();
    }
  });

  // The badge says the AI projection is sold.
  it('marks the AI projection as Premium', async () => {
    listAll.mockResolvedValue([]);
    await mount();

    expect(page().showsPremiumBadge(MODEL)).toBe(true);
    // Only the one that is sold: last season's stats is in every build.
    expect(page().showsPremiumBadge(LAST_SEASON)).toBe(false);
    expect(texts('.row-badge')).toEqual(['Premium']);
  });

  // A kind with nothing in it still has its segment, with a 0 on it: the count is what keeps the
  // fold honest, and the panel's empty state says the rest once it is pressed.
  it('counts an empty kind as 0 on its segment rather than dropping it', async () => {
    listAll.mockResolvedValue([
      summary('lastSeason1', 'draft', 'in_progress'),
      summary('model1', 'draft', 'finished', '2026-06-02T00:00:00Z', MODEL),
    ]);

    await mount();

    // The presets are always there to draft against; the user has no board of either kind.
    expect(texts('.kind-count')).toEqual(['2', '0', '0']);

    step((component) => component.setSourceKind('following'));
    expect(texts('.group-empty')[0]).toContain('not following any projections');
  });

  // One press to a draft: the first row of the open kind is checked from the start, and the
  // one Start button on the page drafts against it.
  it('checks the first preset from the start, so one press opens its setup', async () => {
    listAll.mockResolvedValue([]);
    const { container } = await mount();

    expect(page().selection).toEqual({ kind: 'preset', preset: LAST_SEASON });
    expect(texts('.start')).toEqual(['Start draft']);

    fireEvent.click(container.querySelector<HTMLButtonElement>('.start')!);

    expect(went()).toBe('/draft/new/preset/last_season');
  });

  it('switches the rows with the tile, and checks the first of the new kind', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection', 'none', '2026-06-01T00:00:00Z'),
      summary('p2', 'projection', 'none', '2026-06-10T00:00:00Z'),
    ]);

    await mount();

    step((component) => component.setSourceKind('projection'));

    expect(texts('.row-name')).toEqual(['Projection p2', 'Projection p1']);
    expect(page().selection).toEqual({ kind: 'board', id: 'p2' });
    expect(page().isBoardSelected('p2')).toBe(true);

    step((component) => component.selectBoard('p1'));
    step((component) => component.start());

    // Nothing is saved from here; the setup on the draft page is what creates the draft.
    expect(createProjection).not.toHaveBeenCalled();
    for (const write of writes) {
      expect(write).not.toHaveBeenCalled();
    }
    expect(went()).toBe('/draft/new/board/p1');
  });

  // A card's name is one line, cut with an ellipsis; the full name must still be reachable.
  it('carries the whole name in a tooltip, so a cut name can be read on hover', async () => {
    const name = 'Kopia av Apples & Ginos 2024-25 NHL Skater Projections_';
    listAll.mockResolvedValue([{ ...summary('p1', 'projection'), name }]);

    const { container } = await mount();
    step((component) => component.setSourceKind('projection'));

    const rowName = container.querySelector<HTMLElement>('.row-name')!;
    expect(rowName.textContent?.trim()).toEqual(name);
    // What the tooltip says: the text its trigger is described by.
    const tip = rowName.getAttribute('aria-describedby');
    expect(tip && document.getElementById(tip)?.textContent).toEqual(name);
  });

  // What the user built is what they came to draft against, so their own boards come first,
  // the ones they follow next, and the presets only when there is neither.
  it('opens on your projections when you have one, whatever else there is', async () => {
    listAll.mockResolvedValue([
      summary('model1', 'draft', 'finished', '2026-06-02T00:00:00Z', MODEL),
      imported('i1', 'alex'),
      spreadsheet('s1'),
    ]);

    const component = await render();

    expect(component().sourceKind).toEqual('projection');
    expect(component().selection).toEqual({ kind: 'board', id: 's1' });
  });

  it('opens on the boards you follow when you have none of your own', async () => {
    listAll.mockResolvedValue([
      summary('lastSeason1', 'draft', 'in_progress'),
      imported('i1', 'alex'),
    ]);

    const component = await render();

    expect(component().sourceKind).toEqual('following');
    expect(component().selection).toEqual({ kind: 'board', id: 'i1' });
  });

  // A preset is never used up by a draft, so it is still there for someone with no boards at all.
  it('opens on the presets when you have no boards, drafted against or not', async () => {
    listAll.mockResolvedValue([
      summary('lastSeason1', 'draft', 'in_progress'),
      summary('model1', 'draft', 'finished', '2026-06-02T00:00:00Z', MODEL),
    ]);

    const component = await render();

    expect(component().sourceKind).toEqual('preset');
    expect(component().selection).toEqual({ kind: 'preset', preset: LAST_SEASON });
  });

  it('disables Start when the open kind has nothing to draft against', async () => {
    listAll.mockResolvedValue([]);

    const { container } = await mount();

    step((component) => component.setSourceKind('projection'));

    expect(page().selection).toBeNull();
    expect(container.querySelector<HTMLButtonElement>('.start')!.disabled).toBe(true);
    expect(texts('.group-empty')[0]).toContain('No projections yet.');
  });

  // The paste field lives with the followed boards; the tile says the kind is there to be used.
  it('keeps the follow box with the followed boards, and picks the board once one is followed', async () => {
    listAll.mockResolvedValue([imported('i1', 'alex')]);

    const { container } = await mount();

    step((component) => component.setSourceKind('following'));
    expect(container.querySelector('app-share-import')).not.toBeNull();
    expect(page().selection).toEqual({ kind: 'board', id: 'i1' });

    listAll.mockResolvedValue([
      imported('i1', 'alex'),
      { ...imported('i9', 'bulle'), updatedAt: '2026-07-01T00:00:00Z' },
    ]);
    step((component) => {
      component.setSourceKind('preset');
      component.onFollowed('i9');
    });
    await flush();

    expect(page().sourceKind).toEqual('following');
    expect(page().selection).toEqual({ kind: 'board', id: 'i9' });
  });

  it('leads with the drafts, with the boards to start another against below', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection', 'none'),
      summary('p2', 'projection', 'none', '2026-05-01T00:00:00Z'),
      boardDraft('d1', 'p1', 'Beer League'),
    ]);

    await mount();
    step((component) => component.setSourceKind('projection'));

    expect(texts('.section-title')).toEqual(['Your drafts', 'Start a new draft']);
    expect(texts('.draft-name')).toEqual(['Beer League']);
    // The board the draft was played against is still there to draft against again.
    expect(texts('.row-name')).toEqual(['Projection p1', 'Projection p2']);
  });

  // The card is the button. A "Resume draft" on every card was a column of buttons before the
  // page had asked its second question; the one filled button on the page is Start.
  it('opens a draft from its card, worded by its state, with no button of its own', async () => {
    listAll.mockResolvedValue([
      boardDraft('d1', 'p1', 'Beer League'),
      { ...boardDraft('d2', 'p1', 'Mock #2'), draftStatus: 'finished' as const },
    ]);

    const { container } = await mount();

    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.draft-open'));
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Resume draft: Beer League',
      'View draft: Mock #2',
    ]);
    expect(texts('.draft-status')).toEqual(['In progress', 'Complete']);
    expect(container.querySelectorAll('.draft .btn')).toHaveLength(0);
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1);

    fireEvent.click(cards[1]);

    expect(went()).toBe('/drafts/d2');
  });

  it('keeps the discard behind the card menu rather than on the card', async () => {
    listAll.mockResolvedValue([summary('d1', 'draft', 'in_progress')]);

    const { container } = await mount();

    // The class each button was given, ahead of the module's scoped copy of it.
    const buttons = Array.from(container.querySelectorAll<HTMLElement>('.draft button')).map(
      (button) => button.classList[0],
    );
    expect(buttons).toEqual(['draft-open', 'draft-menu']);

    await userEvent.click(container.querySelector<HTMLElement>('.draft-menu')!);
    await waitFor(() => expect(menuPanel()).not.toBeNull());

    const items = Array.from(menuPanel()?.querySelectorAll('.menu-item') ?? []).map((item) =>
      item.textContent?.trim(),
    );
    expect(items).toEqual(['Rename', 'Discard draft']);
    expect(menuPanel()?.querySelector('.discard')?.classList.contains('menu-item--danger')).toBe(
      true,
    );
  });

  // The kebab is still on the card while the question is asked, so nothing but the menu item
  // itself can close the menu, and left open it sat over "Yes, discard".
  it('closes the menu when Discard draft is chosen, and puts focus on the question', async () => {
    listAll.mockResolvedValue([summary('d1', 'draft', 'in_progress')]);

    const { container } = await mount();
    await userEvent.click(container.querySelector<HTMLElement>('.draft-menu')!);
    await waitFor(() => expect(menuPanel()).not.toBeNull());
    fireEvent.click(menuPanel()!.querySelector<HTMLElement>('.discard')!);
    await flush();

    expect(menuPanel()).toBeNull();
    const prompt = container.querySelector<HTMLElement>('.confirm-text')!;
    expect(prompt.textContent?.trim()).toEqual('Discard this draft?');
    expect(document.activeElement).toBe(prompt);
  });

  // A draft started from a preset has no board of the user's behind it; one started from a
  // board does, until that board is deleted — the draft holds its own copy and outlives it.
  it('offers a way into the board only where there is still one', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection'), boardDraft('d1', 'p1')]);

    const component = await render();

    expect(component().canOpenBoard(component().drafts[0])).toBe(true);
    expect(component().canOpenBoard(summary('preset1', 'draft', 'in_progress'))).toBe(false);
    expect(component().canOpenBoard(boardDraft('d2', 'gone'))).toBe(false);
  });

  it('opens the board a draft was played against, rather than the draft', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection'), boardDraft('d1', 'p1')]);

    await render();
    step((component) => component.openBoard(component.drafts[0]));

    expect(went()).toBe('/projections/p1');
  });

  /**
   * A draft is a row of its own, so discarding it deletes that row — picks, league and the copy
   * of the numbers it was played against. The board those were copied from is untouched, and was
   * never waiting on this draft to be drafted against again.
   */
  it('discards a draft by deleting it, leaving the board it was played against alone', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection'), boardDraft('d1', 'p1')]);

    const component = await render();
    const draft = component().drafts[0];
    step((page) => page.requestDiscard(draft));
    expect(component().isConfirmingDiscard(draft)).toEqual(true);
    step((page) => page.confirmDiscard(draft));
    await flush();

    expect(deleteProjection).toHaveBeenCalledWith('d1');
    for (const write of writes) {
      expect(write).not.toHaveBeenCalled();
    }
    expect(component().isConfirmingDiscard(draft)).toBe(false);
    expect(component().isDiscarding(draft)).toEqual(false);
  });

  // Nothing in the list changes but the one row, so the page takes it out where it stands rather
  // than reading everything again behind a spinner.
  it('takes a discarded draft out of the list without reading the list again', async () => {
    listAll.mockResolvedValue([
      summary('p1', 'projection'),
      boardDraft('d1', 'p1'),
      boardDraft('d2', 'p1'),
    ]);

    await mount();
    step((component) => component.confirmDiscard(component.drafts[0]));
    await flush();

    expect(page().drafts.map((draft) => draft.id)).toEqual(['d2']);
    expect(page().projections.map((board) => board.id)).toEqual(['p1']);
    expect(texts('.draft-name')).toEqual(['Projection p1']);
    expect(listAll).toHaveBeenCalledTimes(1);
  });

  // A rename or a follow still re-reads the list, and the page it re-reads under stays put: it
  // used to be swapped for a spinner until the list came back.
  it('keeps the page on screen while the list is read again', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection'), boardDraft('d1', 'p1')]);
    const { container } = await mount();
    const reread = pending<ProjectionSummaryResponse[]>();
    listAll.mockReturnValue(reread.promise);

    step((component) => component.retry());
    // TanStack tells the page a tick later than Angular's `detectChanges` would.
    await flush();

    expect(listAll).toHaveBeenCalledTimes(2);
    expect(container.querySelector('app-loading-indicator')).toBeNull();
    expect(texts('.section-title')).toEqual(['Your drafts', 'Start a new draft']);

    reread.resolve([summary('p1', 'projection')]);
    await flush();

    expect(texts('.section-title')).toEqual(['Start a new draft']);
  });

  it('shows the spinner while there is nothing to show yet', async () => {
    listAll.mockReturnValue(pending<ProjectionSummaryResponse[]>().promise);

    const { container } = await mount();

    expect(container.querySelector('app-loading-indicator')).not.toBeNull();
    expect(texts('.section-title')).toEqual([]);
  });

  // After a failed load there is no list to keep, only the error, so Try again shows the spinner.
  it('shows the spinner, not an empty page, while a failed load is tried again', async () => {
    listAll.mockRejectedValue(new Error('boom'));
    const { container } = await mount();
    listAll.mockReturnValue(pending<ProjectionSummaryResponse[]>().promise);

    step((component) => component.retry());
    await flush();

    expect(container.querySelector('app-loading-indicator')).not.toBeNull();
    expect(container.querySelector('app-error-state')).toBeNull();
    expect(texts('.section-title')).toEqual([]);
  });

  it('surfaces a failed discard and leaves the row where it was', async () => {
    const draft = summary('d1', 'draft', 'in_progress');
    listAll.mockResolvedValue([draft]);
    deleteProjection.mockRejectedValue(new Error('boom'));

    const component = await render();
    step((page) => page.confirmDiscard(draft));
    await flush();

    expect(notifyError).toHaveBeenCalledOnce();
    expect(component().isDiscarding(draft)).toEqual(false);
    expect(component().drafts.map((row) => row.id)).toEqual(['d1']);
  });

  it('backing out of the confirmation discards nothing', async () => {
    const draft = summary('d1', 'draft', 'in_progress');
    listAll.mockResolvedValue([draft]);

    const component = await render();
    step((page) => page.requestDiscard(draft));
    step((page) => page.cancelDiscard());

    expect(component().isConfirmingDiscard(draft)).toEqual(false);
    expect(deleteProjection).not.toHaveBeenCalled();
  });

  it('says what a discard costs, and that the projection is not part of it', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection'), boardDraft('d1', 'p1')]);

    const component = await render();

    expect(component().discardPrompt(component().drafts[0])).toEqual(
      'Discard this draft? The picks go, the projection stays.',
    );
    expect(component().discardPrompt(summary('preset1', 'draft', 'in_progress'))).toEqual(
      'Discard this draft?',
    );
  });

  it('asks before it discards, in the card the draft lives in', async () => {
    listAll.mockResolvedValue([summary('d1', 'draft', 'in_progress')]);

    await mount();
    step((component) => component.requestDiscard(summary('d1', 'draft', 'in_progress')));

    expect(texts('.draft-actions button')).toEqual(['Yes, discard', 'Cancel']);
    expect(texts('.confirm-text')).toEqual(['Discard this draft?']);
  });

  /** The name field under the draft being renamed, given what the reader types. */
  const typeName = (name: string) =>
    act(() => {
      fireEvent.change(view!.container.querySelector<HTMLInputElement>('.rename-input')!, {
        target: { value: name },
      });
    });

  /**
   * Naming a draft is what tells ten drafts off one projection apart, so it is done where they
   * are listed. A name the user typed is theirs: a clash is reported rather than numbered.
   */
  it('renames a draft from its row and re-reads the list', async () => {
    listAll.mockResolvedValue([summary('d1', 'draft', 'in_progress')]);

    await mount();
    const draft = page().drafts[0];

    step((component) => component.requestRename(draft));
    expect(page().isRenaming(draft)).toBe(true);
    typeName('Mock #3');
    step((component) => component.saveRename(draft));
    await flush();

    expect(renameProjection).toHaveBeenCalledWith('d1', 'Mock #3');
    expect(page().isRenaming(draft)).toBe(false);
    expect(listAll).toHaveBeenCalledTimes(2);
  });

  it('says so when another draft already holds the name, and keeps the input open', async () => {
    listAll.mockResolvedValue([summary('d1', 'draft', 'in_progress')]);
    renameProjection.mockRejectedValueOnce(new HttpError(409, '/api/v1/projections/d1/name'));

    const component = await render();
    const draft = component().drafts[0];
    step((page) => page.requestRename(draft));
    typeName('Taken');
    step((page) => page.saveRename(draft));
    await flush();

    expect(component().renameError).toEqual('You already have a draft with that name.');
    expect(component().isRenaming(draft)).toBe(true);
  });

  it('refuses to save an empty name', async () => {
    listAll.mockResolvedValue([summary('d1', 'draft', 'in_progress')]);

    const component = await render();
    const draft = component().drafts[0];
    step((page) => page.requestRename(draft));
    typeName('   ');
    step((page) => page.saveRename(draft));

    expect(renameProjection).not.toHaveBeenCalled();
    expect(component().renameError).toEqual('Name cannot be empty.');
  });

  // The empty state links to the new-projection page; a list that is not empty used to lose
  // that door, though it is the only way to more projections from here.
  it('keeps the way to a new projection beside the projections already listed', async () => {
    listAll.mockResolvedValue([summary('p1', 'projection', 'none')]);

    const { container } = await mount();
    step((component) => component.setSourceKind('projection'));

    const link = container.querySelector<HTMLAnchorElement>('.create-projection')!;

    expect(link.getAttribute('href')).toEqual('/projections/new');
    expect(link.textContent?.trim()).toEqual('Create a new projection');
    expect(link.querySelector('app-icon')?.getAttribute('data-name')).toEqual('plus');
  });

  /**
   * Locked, not hidden. Someone who cannot see the AI projection has no reason to buy it, so
   * the card keeps its place among the presets and the padlock and the button say the rest.
   */
  describe('when the AI projection is behind a subscription', () => {
    const withRendered = async (test: (container: HTMLElement) => void) => {
      listAll.mockResolvedValue([]);
      test((await mount()).container);
    };

    it('keeps the card on the page, marked and locked', async () => {
      await withRendered((container) => {
        expect(page().isPresetLocked(MODEL)).toBe(true);
        expect(page().isPresetLocked(LAST_SEASON)).toBe(false);
        // Still listed, still named, still one of the two starting points on offer.
        expect(texts('.row-name')).toEqual([LAST_SEASON_PRESET_NAME, MODEL_PRESET_NAME]);
        expect(container.querySelectorAll('.row--locked').length).toEqual(1);
      });
    });

    /**
     * The Start button is the page's one primary action. Over a locked preset it could only
     * produce a refusal, so it becomes the thing that can actually be done next.
     */
    it('turns the Start button into the way to Premium once the locked card is picked', async () => {
      await withRendered((container) => {
        step((component) => component.selectPreset(MODEL));

        expect(page().selectionLocked).toBe(true);
        const link = container.querySelector('.start-row a');
        expect(link?.textContent?.trim()).toEqual('Unlock with Premium');
        expect(link?.getAttribute('href')).toEqual('/premium');
        expect(container.querySelector('.start-row button')).toBeNull();
      });
    });

    it('leaves the free preset able to start a draft as it always could', async () => {
      await withRendered((container) => {
        step((component) => component.selectPreset(LAST_SEASON));

        expect(page().selectionLocked).toBe(false);
        expect(container.querySelector('.start-row button')?.textContent?.trim()).toEqual(
          'Start draft',
        );
      });
    });

    it('unlocks the card for a subscriber, badge and all', async () => {
      premium = true;
      await withRendered((container) => {
        expect(page().isPresetLocked(MODEL)).toBe(false);
        expect(container.querySelector('.row--locked')).toBeNull();
        // The badge stays: it names the plan the starting point belongs to.
        expect(texts('.row-badge')).toEqual(['Premium']);
      });
    });
  });
  describe('the preset a link asks for', () => {
    // The home page's AI card says what it opens; the user's own boards must not override it.
    it('opens on the presets for the link even where there are boards of your own', async () => {
      search = '?start=model';
      listAll.mockResolvedValue([summary('p1', 'projection'), imported('i1', 'alex')]);
      await mount();

      expect(page().sourceKind).toEqual('preset');
      expect(page().selection).toEqual({ kind: 'preset', preset: MODEL });
    });

    it('opens on the AI projection when the link says so', async () => {
      search = '?start=model';
      await mount();

      expect(page().sourceKind).toEqual('preset');
      expect(page().selection).toEqual({
        kind: 'preset',
        preset: MODEL,
      });
    });

    /**
     * The AI preset is offered only once the BFF has said it serves the model, and the page falls
     * back to the first row whenever the picked one is not offered. The pick has to wait for the
     * answer, or the answer would undo it.
     */
    it('waits for the environment to offer the preset before picking it', async () => {
      search = '?start=model';
      aiProjection = false;
      await mount();
      expect(page().selection).toEqual({ kind: 'preset', preset: LAST_SEASON });

      aiProjection = true;
      act(() => setFeatures());
      expect(page().selection).toEqual({ kind: 'preset', preset: MODEL });
    });

    /**
     * A preset already drafted against has no row, only its draft card at the top. The page must
     * not keep waiting for the row either: discarding that draft later would suddenly pick it.
     */
    // A preset that has been drafted against is still the one the link asks for: the draft it
    // produced is its own row, and starting another is exactly what the link is for.
    it('picks the preset even where it already has a draft', async () => {
      search = '?start=model';
      listAll.mockResolvedValue([
        summary('m1', 'draft', 'in_progress', '2026-06-01T00:00:00Z', MODEL),
      ]);
      await mount();

      expect(page().selection).toEqual({ kind: 'preset', preset: MODEL });
    });

    it('ignores a value that names no preset', async () => {
      search = '?start=blank';
      listAll.mockResolvedValue([]);
      await mount();

      expect(page().selection).toEqual({
        kind: 'preset',
        preset: LAST_SEASON,
      });
    });
  });

  // Not in Angular's spec: what the port has to keep of Angular's resource and effect, where
  // TanStack Query and React would do otherwise by default.
  describe('as Angular does it', () => {
    it('lets a read still out stand, rather than starting another', async () => {
      listAll.mockResolvedValue([summary('p1', 'projection'), boardDraft('d1', 'p1')]);
      await mount();
      const reread = pending<ProjectionSummaryResponse[]>();
      listAll.mockReturnValue(reread.promise);

      step((component) => component.onFollowed('i9'));
      step((component) => component.onFollowed('i8'));
      await flush();

      expect(listAll).toHaveBeenCalledTimes(2);
      reread.resolve([summary('p1', 'projection')]);
      await flush();
      expect(page().drafts).toEqual([]);
    });

    it('takes the row out of the list on screen when a discard lands during a read', async () => {
      listAll.mockResolvedValue([
        summary('p1', 'projection'),
        boardDraft('d1', 'p1'),
        boardDraft('d2', 'p1'),
      ]);
      await mount();
      const reread = pending<ProjectionSummaryResponse[]>();
      listAll.mockReturnValue(reread.promise);
      step((component) => component.retry());
      await flush();

      step((component) => component.confirmDiscard(component.drafts[0]));
      await flush();
      // The read that was out is dropped, as Angular's `update` aborts it.
      reread.resolve([summary('p1', 'projection')]);
      await flush();

      expect(page().drafts.map((draft) => draft.id)).toEqual(['d2']);
      expect(texts('.draft-name')).toEqual(['Projection p1']);
    });

    it('focuses a question that waited behind the rename strip once the strip goes', async () => {
      listAll.mockResolvedValue([summary('d1', 'draft', 'in_progress')]);
      const { container } = await mount();
      const draft = page().drafts[0];

      step((component) => component.requestRename(draft));
      step((component) => component.requestDiscard(draft));
      expect(container.querySelector('.confirm-text')).toBeNull();

      step((component) => component.cancelRename());

      const prompt = container.querySelector<HTMLElement>('.confirm-text')!;
      expect(prompt.textContent).toEqual('Discard this draft?');
      expect(document.activeElement).toBe(prompt);
    });
  });
});
