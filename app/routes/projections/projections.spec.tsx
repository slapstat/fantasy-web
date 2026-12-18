import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { ProjectionData } from '../../../src/app/api/models/projection-data';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import { RENAME_ON_OPEN } from '../../../src/app/draft-projection/rename-intent';
import type { SkaterStats } from '../../../src/app/models/projection.model';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import { loadPopovers } from '../../shared/popover/popover';
import { notifications } from '../../shared/toast/notifications';
import { renderAt } from '../../testing/render-at';

// Angular's projection-list.spec.ts, case for case. What Angular's spec reads off the component
// (the groups, the sorted rows, the sharing state) is read here off the page, and what it calls
// on the component (remove, share, createCopy) is pressed on the cards.

const mocks = vi.hoisted(() => ({
  listEditable: vi.fn(),
  deleteProjection: vi.fn(),
  createProjection: vi.fn(),
  loadProjection: vi.fn(),
  copyFromShare: vi.fn(),
  getPlayers: vi.fn(),
  sharedRows: vi.fn(),
  peek: vi.fn(),
  clearPending: vi.fn(),
  loadWithState: vi.fn(),
}));

vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  listEditable: mocks.listEditable,
  deleteProjection: mocks.deleteProjection,
  createProjection: mocks.createProjection,
  loadProjection: mocks.loadProjection,
  copyFromShare: mocks.copyFromShare,
  getPlayers: mocks.getPlayers,
}));
vi.mock('../../../src/app/services/pending-projection', () => ({
  peekPendingProjection: mocks.peek,
  clearPendingProjection: mocks.clearPending,
}));
vi.mock('../../coexistence/load-with-state', () => ({ loadWithState: mocks.loadWithState }));
// The dialog stands in for itself, as ng-mocks would mock it: which board it was opened on.
vi.mock('./share-parts', () => ({
  ShareDialog: ({ projectionId }: { projectionId: string }) => (
    <app-share-dialog data-projection={projectionId} />
  ),
  sharedRows: mocks.sharedRows,
}));

const { default: Projections } = await import('./projections');

describe('Projections', () => {
  const summaries: ProjectionSummaryResponse[] = [
    {
      id: 'p1',
      kind: 'projection',
      name: 'My league',
      draftStatus: 'none',
      season: '20262027',
      autoNamed: false,
      createdAt: '2026-06-01T00:00:00Z',
      updatedAt: '2026-06-01T00:00:00Z',
    },
    {
      id: 'p2',
      kind: 'projection',
      name: 'Newest league',
      draftStatus: 'none',
      season: '20262027',
      autoNamed: false,
      createdAt: '2026-06-02T00:00:00Z',
      updatedAt: '2026-06-10T00:00:00Z',
    },
    {
      id: 'p3',
      kind: 'projection',
      name: 'Middle league',
      draftStatus: 'none',
      season: '20262027',
      autoNamed: false,
      createdAt: '2026-06-03T00:00:00Z',
      updatedAt: '2026-06-05T00:00:00Z',
    },
  ];

  const demoData: ProjectionData = {
    settings: {
      scoringType: 'points',
      statWeights: { goals: 5 },
      activeScoringColumns: ['goals'],
      activeUtilityColumns: ['gp'],
      scaleSettings: {},
      decimalSettings: { goals: 0 },
      useDefaultDecimals: true,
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
    ],
  };

  let notifyError: MockInstance<typeof notifications.error>;

  beforeAll(async () => {
    await loadPopovers();
  });

  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
    }
    mocks.listEditable.mockResolvedValue(summaries);
    mocks.deleteProjection.mockResolvedValue(undefined);
    mocks.peek.mockReturnValue(null);
    mocks.loadProjection.mockResolvedValue({ id: 'p1', name: 'My league', data: demoData });
    mocks.getPlayers.mockResolvedValue([
      {
        id: 1,
        type: 'skater',
        name: 'McDavid',
        positions: new Set(['C']),
        stats: {} as SkaterStats,
      },
    ]);
    mocks.sharedRows.mockReturnValue([]);
    mocks.copyFromShare.mockResolvedValue({ id: 'copy9', name: 'Copy of Alex league' });
    notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
  });

  /** The page at /projections, once its list has loaded (or failed). */
  /** Renders the page, and waits for the list unless the spinner is to stay (a demo saving). */
  const render = async ({ drawn = true } = {}) => {
    const client = createQueryClient();
    const view = renderAt(
      <QueryClientProvider client={client}>
        <Projections />
      </QueryClientProvider>,
      '/projections',
    );
    if (drawn) {
      await waitFor(() => expect(view.container.querySelector('app-loading-indicator')).toBeNull());
    }
    return view;
  };

  /** The cards on screen, by the board each is for, in the order shown. */
  const shownNames = (container: HTMLElement) =>
    [...container.querySelectorAll('.card-name')].map((name) => name.textContent);

  const nameOf = (id: string) =>
    [...summaries, follow, fromSheet].find((row) => row.id === id)?.name;

  const shownIds = (container: HTMLElement) =>
    shownNames(container).map(
      (name) => [...summaries, follow, fromSheet].find((row) => row.name === name)?.id,
    );

  /** Picks `label` from the card menu that is open. */
  const pressItem = (label: string) =>
    fireEvent.click(
      [...document.querySelectorAll<HTMLButtonElement>('.menu-item')].find((each) =>
        each.textContent?.includes(label),
      )!,
    );

  /** Opens the kebab on the card for `id`, and picks `label` from it. */
  const fromMenu = async (id: string, label: string) => {
    await userEvent.click(screen.getByRole('button', { name: 'More actions for ' + nameOf(id) }));
    await waitFor(() => expect(document.querySelector('.app-popover-panel')).not.toBeNull());
    pressItem(label);
  };

  /** Deletes the board `id` from its card: Delete in the menu, then Yes. */
  const remove = async (id: string) => {
    await fromMenu(id, 'Delete');
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, delete' }));
  };

  /**
   * A follow and a spreadsheet import are both `kind: 'imported'`; a copy of a shared
   * projection is the user's own and comes back as `kind: 'projection'`. The page groups on
   * that, so a copy sits with their own work and the follow with the imports.
   */
  const follow: ProjectionSummaryResponse = {
    id: 'f1',
    kind: 'imported',
    name: "Alex's league",
    draftStatus: 'none',
    season: '20262027',
    createdAt: '2026-06-04T00:00:00Z',
    updatedAt: '2026-06-08T00:00:00Z',
    autoNamed: false,
    origin: { authorUsername: 'alex', shareToken: 'tok123' },
  };
  const fromSheet: ProjectionSummaryResponse = {
    ...follow,
    id: 's1',
    name: 'My spreadsheet',
    updatedAt: '2026-06-09T00:00:00Z',
    origin: undefined,
  };

  describe('the two groups', () => {
    const renderWithImports = async () => {
      mocks.listEditable.mockResolvedValue([...summaries, follow, fromSheet]);
      return render();
    };

    const segments = (container: HTMLElement) => [
      ...container.querySelectorAll<HTMLButtonElement>('.segmented .kind'),
    ];

    /**
     * The split is ownership, not how a row arrived: a spreadsheet the user uploaded is theirs
     * to edit and share, so it belongs with what they made rather than with what they follow.
     */
    it('keeps what they follow apart from their own work, newest first in each', async () => {
      const { container } = await renderWithImports();

      expect(shownIds(container)).toEqual(['p2', 's1', 'p3', 'p1']);
      await userEvent.click(segments(container)[1]);
      expect(shownIds(container)).toEqual(['f1']);
    });

    it('offers the two groups with how many each holds, and opens on their own work', async () => {
      const { container } = await renderWithImports();

      const texts = (selector: string) =>
        segments(container).map((segment) => segment.querySelector(selector)?.textContent?.trim());
      expect(texts('.kind-name')).toEqual(['Your projections', 'Following']);
      expect(texts('.kind-count')).toEqual(['4', '1']);
      expect(segments(container).map((segment) => segment.getAttribute('aria-pressed'))).toEqual([
        'true',
        'false',
      ]);
      expect(shownIds(container)).toEqual(['p2', 's1', 'p3', 'p1']);
    });

    it('shows what they follow once Following is pressed', async () => {
      const { container } = await renderWithImports();

      await userEvent.click(segments(container)[1]);

      expect(shownIds(container)).toEqual(['f1']);
      expect(segments(container)[1].getAttribute('aria-pressed')).toBe('true');
    });

    /** A choice of one is no choice. */
    it('leaves the control out when nothing is followed', async () => {
      const { container } = await render();

      expect(segments(container)).toEqual([]);
      expect(shownIds(container)).toEqual(['p2', 'p3', 'p1']);
    });

    it('opens on Following for an account that has nothing of its own', async () => {
      mocks.listEditable.mockResolvedValue([follow]);
      const { container } = await render();

      expect(segments(container)[1].getAttribute('aria-pressed')).toBe('true');
      expect(shownIds(container)).toEqual(['f1']);
    });

    /** The control goes with the last follow, so the page must not stay on a group with no way out. */
    it('falls back to their own work when the last follow is removed', async () => {
      const { container } = await renderWithImports();
      await userEvent.click(segments(container)[1]);

      mocks.listEditable.mockResolvedValue(summaries);
      await remove('f1');

      await waitFor(() => expect(shownIds(container)).toEqual(['p2', 'p3', 'p1']));
      expect(segments(container)).toEqual([]);
    });

    it('copies a followed projection from its share token and opens it ready to be renamed', async () => {
      const { container } = await renderWithImports();
      await userEvent.click(segments(container)[1]);

      await fromMenu('f1', 'Create a copy');

      expect(mocks.copyFromShare).toHaveBeenCalledWith('tok123');
      await waitFor(() =>
        expect(mocks.loadWithState).toHaveBeenCalledWith('/projections/copy9', {
          [RENAME_ON_OPEN]: true,
        }),
      );
    });

    it('says so when the link behind a follow has gone, and copies nothing', async () => {
      mocks.copyFromShare.mockRejectedValue(new HttpError(404, '/api/v1/projections/copies'));
      const { container } = await renderWithImports();
      await userEvent.click(segments(container)[1]);

      await fromMenu('f1', 'Create a copy');

      await waitFor(() =>
        expect(notifyError).toHaveBeenCalledWith('That share link is no longer active.'),
      );
      expect(notifyError).toHaveBeenCalledOnce();
      expect(mocks.loadWithState).not.toHaveBeenCalled();
      // No copy is left under way: a second press asks again. The menu is still open, as
      // Angular's is: a menu item that fails leaves it where it was.
      pressItem('Create a copy');
      expect(mocks.copyFromShare).toHaveBeenCalledTimes(2);
    });
  });

  it('loads the saved projections', async () => {
    const { container } = await render();

    expect(mocks.listEditable).toHaveBeenCalledOnce();
    expect(shownNames(container)).toHaveLength(3);
    expect(container.querySelector('app-loading-indicator')).toBeNull();
  });

  it('sorts the projections newest-updated first', async () => {
    const { container } = await render();

    expect(shownIds(container)).toEqual(['p2', 'p3', 'p1']);
  });

  it('navigates to the create page', async () => {
    const { where } = await render();

    await userEvent.click(screen.getByRole('button', { name: 'Create new projection' }));

    expect(where.current).toEqual('/projections/new');
  });

  it('navigates to edit an existing projection', async () => {
    const { container, where } = await render();

    // p1 is the last card: the list is newest first.
    await userEvent.click([...container.querySelectorAll<HTMLButtonElement>('.edit')][2]);

    expect(where.current).toEqual('/projections/p1');
  });

  it('saves a projection carried over from the demo and opens it in the editor', async () => {
    mocks.listEditable.mockResolvedValue([]);
    mocks.peek.mockReturnValue(demoData);
    mocks.createProjection.mockResolvedValue({ id: 'new1' });

    const { where } = await render({ drawn: false });

    await waitFor(() => expect(where.current).toEqual('/projections/new1'));
    expect(mocks.createProjection).toHaveBeenCalledWith({ name: 'My Projection', data: demoData });
    expect(mocks.clearPending).toHaveBeenCalledOnce();
  });

  // Angular sets the spinner before the list is first drawn: the page never shows for a frame.
  it('never draws the list on its way to saving the demo', async () => {
    mocks.listEditable.mockResolvedValue([]);
    mocks.peek.mockReturnValue(demoData);
    mocks.createProjection.mockReturnValue(new Promise(() => undefined));
    const drawn: string[] = [];
    const observer = new MutationObserver(() => drawn.push(document.body.textContent ?? ''));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    try {
      await render({ drawn: false });
      await waitFor(() => expect(mocks.createProjection).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 20));
    } finally {
      observer.disconnect();
    }

    expect(drawn.some((text) => text.includes('No projections yet'))).toBe(false);
  });

  /** Names are unique per user, so the demo's copy cannot reuse one an existing projection has. */
  it('saves the demo beside an existing projection, under a name that is free', async () => {
    mocks.listEditable.mockResolvedValue([{ ...summaries[0], name: 'My Projection' }]);
    mocks.peek.mockReturnValue(demoData);
    mocks.createProjection.mockResolvedValue({ id: 'new1' });

    const { where } = await render({ drawn: false });

    await waitFor(() => expect(where.current).toEqual('/projections/new1'));
    expect(mocks.createProjection).toHaveBeenCalledWith({
      name: 'My Projection 2',
      data: demoData,
    });
  });

  // The carried-over board joins the same list an imported one is in, and one namespace covers
  // both, so it may not take a name an imported board already holds either.
  it('saves the demo under a name no imported board is using', async () => {
    mocks.listEditable.mockResolvedValue([
      { ...summaries[0], kind: 'imported' as const, name: 'My Projection' },
    ]);
    mocks.peek.mockReturnValue(demoData);
    mocks.createProjection.mockResolvedValue({ id: 'new1' });

    await render({ drawn: false });

    await waitFor(() =>
      expect(mocks.createProjection).toHaveBeenCalledWith({
        name: 'My Projection 2',
        data: demoData,
      }),
    );
  });

  it('keeps the demo stash when saving it fails, so it can be retried', async () => {
    mocks.listEditable.mockResolvedValue([]);
    mocks.peek.mockReturnValue(demoData);
    mocks.createProjection.mockRejectedValue(new Error('bff down'));

    const { container } = await render();

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(mocks.clearPending).not.toHaveBeenCalled();
    // No longer saving: the page is back, with its empty state.
    await waitFor(() => expect(container.textContent).toContain('No projections yet'));
  });

  it('shows the empty state when there are no saved projections', async () => {
    mocks.listEditable.mockResolvedValue([]);
    const { container } = await render();

    expect(container.textContent).toContain('No projections yet');
  });

  it('enables the create button when there are no projections', async () => {
    mocks.listEditable.mockResolvedValue([]);
    const { container } = await render();

    const button = container.querySelector<HTMLButtonElement>('.create-button');
    expect(button).not.toBeNull();
    expect(button?.disabled).toEqual(false);
  });

  it('keeps the create button live once a projection exists — a user may keep several', async () => {
    const { container } = await render();

    const button = container.querySelector<HTMLButtonElement>('.create-button');
    expect(button).not.toBeNull();
    expect(button?.disabled).toEqual(false);
  });

  it('reloads the list when retry is called', async () => {
    mocks.listEditable.mockRejectedValueOnce(new Error('down'));
    await render();
    expect(mocks.listEditable).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(mocks.listEditable).toHaveBeenCalledTimes(2));
  });

  it('reloads the list after a delete', async () => {
    await render();
    expect(mocks.listEditable).toHaveBeenCalledTimes(1);

    await remove('p1');

    expect(mocks.deleteProjection).toHaveBeenCalledWith('p1');
    await waitFor(() => expect(mocks.listEditable).toHaveBeenCalledTimes(2));
  });

  it('notifies the user and keeps the list when a delete fails', async () => {
    mocks.deleteProjection.mockRejectedValueOnce(new Error('network down'));
    await render();
    expect(mocks.listEditable).toHaveBeenCalledTimes(1);

    await remove('p1');

    await waitFor(() => expect(notifyError).toHaveBeenCalledOnce());
    expect(mocks.listEditable).toHaveBeenCalledTimes(1);
  });

  it('opens sharing straight from the list, without visiting the projection', async () => {
    const { where } = await render();

    await fromMenu('p1', 'Share');

    await waitFor(() =>
      expect(document.querySelector('app-share-dialog')?.getAttribute('data-projection')).toEqual(
        'p1',
      ),
    );
    expect(mocks.loadProjection).toHaveBeenCalledWith('p1');
    expect(mocks.getPlayers).toHaveBeenCalled();
    expect(where.current).toEqual('/projections');
  });

  it('ranks the projection before opening, since a share publishes ranked rows', async () => {
    await render();

    await fromMenu('p1', 'Share');

    await waitFor(() => expect(mocks.sharedRows).toHaveBeenCalled());
  });

  it('surfaces a failure to prepare the share instead of opening an empty dialog', async () => {
    mocks.loadProjection.mockRejectedValue(new Error('boom'));
    await render();

    await fromMenu('p1', 'Share');

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(document.querySelector('app-share-dialog')).toBeNull();
    // Nothing is left preparing: the card's Share, still in the open menu, is live again.
    await waitFor(() =>
      expect(document.querySelector<HTMLButtonElement>('.menu-item.share')?.disabled).toBe(false),
    );
    pressItem('Share');
    expect(mocks.loadProjection).toHaveBeenCalledTimes(2);
  });

  /**
   * A board is not limited to one draft any more, so the card starts a new one every time and
   * the drafts themselves are listed, resumed and thrown away on the draft page.
   */
  it('starts a new draft against the board rather than resuming one', async () => {
    const { container, where } = await render();

    await userEvent.click([...container.querySelectorAll<HTMLButtonElement>('.draft')][2]);

    expect(where.current).toEqual('/draft/new/board/p1');
  });
});
