import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { EntitlementSnapshot } from '../../account/entitlement-store';
import { account, entitlements, features } from '../../app-services';
import { NO_FEATURES } from '../../features/features';
import { renderAt } from '../../testing/render-at';
import { WithQueryClient } from '../../testing/with-query-client';

// Angular's home.spec.ts, case for case. Where Angular's spec calls the component's `onImported`,
// this one hands the import's callback a board, as following a link would.

const api = vi.hoisted(() => ({ listEditable: vi.fn() }));
vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  listEditable: api.listEditable,
}));

const imports = vi.hoisted(() => ({
  onImported: null as ((board: { id: string }) => void) | null,
}));
vi.mock('../../shared/projection-import/projection-import', () => ({
  ProjectionImport: ({ onImported }: { onImported: (board: { id: string }) => void }) => {
    imports.onImported = onImported;
    return <app-projection-import />;
  },
}));

const { default: Home } = await import('./home');

function summary(
  id: string,
  kind: ProjectionSummaryResponse['kind'],
  draftStatus: ProjectionSummaryResponse['draftStatus'] = 'none',
  updatedAt = '2026-06-01T00:00:00Z',
): ProjectionSummaryResponse {
  return {
    id,
    kind,
    name: `Board ${id}`,
    draftStatus,
    autoNamed: true,
    season: '20262027',
    createdAt: '2026-06-01T00:00:00Z',
    updatedAt,
  };
}

const LOADED: EntitlementSnapshot = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
  loadState: 'loaded',
};

describe('Home', () => {
  /** Locked as Angular's `AiProjectionAccess.locked` is: a plan read and found free. */
  const setLocked = (locked: boolean) =>
    entitlements.snapshot.set(locked ? LOADED : { ...LOADED, premium: true });

  beforeEach(() => {
    api.listEditable.mockReset();
    imports.onImported = null;
    account.snapshot.set({ account: null, username: null, avatarUrl: null });
    setLocked(false);
    features.snapshot.set({ settled: true, flags: { ...NO_FEATURES, aiProjection: true } });
  });

  afterEach(() => {
    entitlements.snapshot.set({ ...LOADED, loadState: 'idle' });
    features.snapshot.set({ settled: false, flags: NO_FEATURES });
  });

  /** The page at /home, once its list has loaded or failed. */
  const render = async () => {
    const view = renderAt(
      <WithQueryClient>
        <Home />
      </WithQueryClient>,
      '/home',
    );
    await waitFor(() => expect(view.container.querySelector('app-loading-indicator')).toBeNull());
    return view;
  };

  const text = (container: HTMLElement, selector: string) =>
    container.querySelector<HTMLElement>(selector)?.textContent?.trim() ?? null;

  const headings = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>('.feature h2')].map((h) => h.textContent?.trim());

  it('welcomes a new account with every feature and no way in singled out', async () => {
    api.listEditable.mockResolvedValue([]);
    const { container } = await render();

    expect(text(container, 'h1')).toEqual('Welcome to SlapStat');
    expect(headings(container)).toEqual([
      'Projections',
      'Draft Mode',
      'AI Projection',
      "Who's Hot",
    ]);
    expect(container.querySelector('.resume')).toBeNull();
    expect(text(container, '.feature-actions')).not.toContain('My Projections');
  });

  it('leads a returning user with the projection they updated last', async () => {
    account.snapshot.set({ account: null, username: 'alex', avatarUrl: null });
    api.listEditable.mockResolvedValue([
      summary('old', 'projection', 'none', '2026-06-01T00:00:00Z'),
      summary('new', 'imported', 'in_progress', '2026-06-10T00:00:00Z'),
    ]);
    const { container } = await render();

    expect(text(container, 'h1')).toEqual('Welcome back, alex');
    expect(text(container, '.resume-name')).toContain('Board new');
    // The card is about the board. A draft is a row of its own and lives on the draft page, so
    // this button starts a new one rather than promising to resume anything.
    expect(text(container, '.resume-actions .btn-primary')).toEqual('Draft Mode');
    expect(container.querySelector('.resume-actions .btn-primary')?.getAttribute('href')).toEqual(
      '/draft/new/board/new',
    );
    expect(text(container, '.feature-actions .btn-secondary')).toEqual('My Projections (2)');
  });

  it('sells the AI projection to an account it is locked for, and offers it to one that has it', async () => {
    api.listEditable.mockResolvedValue([]);
    setLocked(true);
    const { container } = await render();
    expect(text(container, '.feature-ai .btn')).toEqual('See Premium');

    setLocked(false);
    await waitFor(() => expect(text(container, '.feature-ai .btn')).toEqual('Create projection'));
    // Lands on the new-projection page with the AI preset already picked, not on the default.
    expect(container.querySelector('.feature-ai .btn')?.getAttribute('href')).toEqual(
      '/projections/new?start=model',
    );
    expect(text(container, '.feature-ai .btn-on-dark')).toEqual('Draft with it');
    expect(container.querySelector('.feature-ai .btn-on-dark')?.getAttribute('href')).toEqual(
      '/draft?start=model',
    );
  });

  it('drops the AI projection card where the environment does not serve the model', async () => {
    api.listEditable.mockResolvedValue([]);
    features.snapshot.set({ settled: true, flags: NO_FEATURES });
    const { container } = await render();

    expect(container.querySelector('.feature-ai')).toBeNull();
    expect(headings(container)).not.toContain('AI Projection');
  });

  it('shows the failure instead of the features when the list does not load', async () => {
    api.listEditable.mockRejectedValue(new Error('down'));
    const { container } = await render();

    expect(container.querySelector('app-error-state')).not.toBeNull();
    expect(container.querySelector('.features')).toBeNull();
  });

  it('opens a board imported from a share link in the editor', async () => {
    api.listEditable.mockResolvedValue([]);
    const { where } = await render();

    imports.onImported?.({ id: 'imp1' });

    await waitFor(() => expect(where.current).toEqual('/projections/imp1'));
  });

  // Not in Angular's spec: what the guards and the retry do, which its router and resource did.
  it('loads the list again when Try again is pressed', async () => {
    api.listEditable.mockRejectedValueOnce(new Error('down')).mockResolvedValue([]);
    await render();

    screen.getByRole('button', { name: 'Try again' }).click();

    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeTruthy());
    expect(api.listEditable).toHaveBeenCalledTimes(2);
  });
});
