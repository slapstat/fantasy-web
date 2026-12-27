import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SCORING_COLUMNS } from '../../../../src/app/draft-projection/projection-defaults';
import type { Player } from '../../../../src/app/models/player.model';
import type { SkaterStats } from '../../../../src/app/models/projection.model';
import type { ScoringStatKey } from '../../../../src/app/models/stat-key.model';
import { environment } from '../../../../src/environments/environment';
import type { PlayerProjectionsTableProps } from '../../../shared/player-projections-table/player-projections-table';
import { renderAt } from '../../../testing/render-at';
import { WithQueryClient } from '../../../testing/with-query-client';
import { LandingDemo } from './landing-demo';

// Angular's landing-demo.spec.ts, case for case, its table mocked as there: the stub records the
// props the demo hands it, and draws the buttons put in its slots.

const mocks = vi.hoisted(() => ({
  getPlayers: vi.fn<() => Promise<unknown>>(),
  stash: vi.fn(),
  applyFullSeasonGames: vi.fn(),
  table: new Map<'props', unknown>(),
}));

vi.mock('../../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../../projections/projection-api')>()),
  getPlayers: () => mocks.getPlayers(),
}));

vi.mock('../../../../src/app/services/pending-projection', async (original) => ({
  ...(await original<typeof import('../../../../src/app/services/pending-projection')>()),
  stashPendingProjection: mocks.stash,
}));

vi.mock('../../../shared/player-projections-table/player-projections-table', () => ({
  PlayerProjectionsTable: (props: PlayerProjectionsTableProps) => {
    mocks.table.set('props', props);
    if (props.handle && 'current' in props.handle) {
      props.handle.current = { applyFullSeasonGames: mocks.applyFullSeasonGames };
    }
    return (
      <app-player-projections-table>
        {props.tableActions}
        {props.toolbarActions}
      </app-player-projections-table>
    );
  },
}));

const table = () => mocks.table.get('props') as PlayerProjectionsTableProps;

describe('LandingDemo', () => {
  const players: Player[] = [
    {
      id: 1,
      type: 'skater',
      name: 'Connor McDavid',
      teamAbbrev: 'EDM',
      positions: new Set(['C']),
      stats: {} as SkaterStats,
    },
  ];
  const { espnLeaguesEnabled, yahooSyncDisabled } = environment;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.table.clear();
    mocks.getPlayers.mockResolvedValue(players);
  });

  afterEach(() => {
    environment.espnLeaguesEnabled = espnLeaguesEnabled;
    environment.yahooSyncDisabled = yahooSyncDisabled;
  });

  const draw = () =>
    renderAt(
      <WithQueryClient>
        <LandingDemo />
      </WithQueryClient>,
    );
  async function render() {
    const drawn = draw();
    await waitFor(() => expect(mocks.table.size).toBe(1));
    return drawn;
  }

  it('loads the real player pool and mirrors the editor defaults', async () => {
    await render();

    expect(table().players).toEqual(players);
    expect(table().scoringType).toBe('points');
    expect(table().activeScoringColumns?.size).toBe(DEFAULT_SCORING_COLUMNS.length);
  });

  it('takes a column picked in the table as its own', async () => {
    // The demo is the real editor, so the table owns the column menus and hands the choice back.
    // Passing the columns down without taking the change back gives a table whose own menus
    // cannot move it.
    await render();

    act(() => table().onActiveScoringColumnsChange?.(new Set<ScoringStatKey>(['goals', 'hits'])));

    expect([...(table().activeScoringColumns ?? [])]).toEqual(['goals', 'hits']);
  });

  // The BFF still hands over the whole pool, which the editor needs to rank and score, but the
  // demo only renders the top of it, so the rest of the board is what signing up is for.
  it('renders only the top 50 players while still holding the full pool', async () => {
    await render();

    expect(table().maxVisiblePlayers).toBe(50);
    expect(table().players).toEqual(players);
  });

  it('shows the save-projection call to action once loaded', async () => {
    await render();

    expect(screen.getByRole('button', { name: 'Save projection' })).toBeTruthy();
  });

  it('stashes the edited projection before sending the visitor to register', async () => {
    const { where } = await render();
    act(() => {
      table().onScoringTypeChange?.('category');
      table().onLeagueSizeChange?.(14);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save projection' }));

    await waitFor(() => expect(where.current).toBe('/register'));
    expect(mocks.stash).toHaveBeenCalledOnce();
    const [stashed] = mocks.stash.mock.calls[0];
    expect(stashed.settings.scoringType).toBe('category');
    expect(stashed.settings.leagueSize).toBe(14);
  });

  it('offers the full-season scaling the editor offers, dialog and all', async () => {
    const { container } = await render();
    expect(table().showFullSeasonButton).toBe(true);
    expect(container.querySelector('app-full-season-dialog')).toBeNull();

    act(() => table().onFullSeasonRequested?.());

    expect(container.querySelector('app-full-season-dialog')).not.toBeNull();
  });

  it('includes the off-season player-data notice', async () => {
    const { container } = await render();

    expect(container.querySelector('app-offseason-data-notice')).not.toBeNull();
  });

  // The editor keeps its settings in the table's own toolbar and header menus, so the demo has
  // to hand the table the same controls. Otherwise the landing page advertises a screen the
  // product no longer has.
  it("gives the table the editor's column and league controls", async () => {
    const { container } = await render();

    expect(table().columnControls).toBe(true);
    expect(container.querySelector('app-projection-settings-section')).toBeNull();
  });

  it("offers the league import behind sign-in, in the editor's toolbar slot", async () => {
    await render();
    const importLink = screen.getByRole('link', { name: 'Import league' });

    expect(importLink.getAttribute('href')).toBe('/register');
    expect(importLink.hasAttribute('table-toolbar-actions')).toBe(true);
  });

  it('hides the import call to action when no platform can be synced', async () => {
    environment.yahooSyncDisabled = true;
    environment.espnLeaguesEnabled = false;
    const { container } = await render();

    // Same behaviour as the league import in the signed-in editor: with nothing to sync the
    // button is absent rather than advertising a dead end.
    expect(container.querySelector('.demo-import')).toBeNull();
    expect(container.textContent).not.toContain('Import league');
  });

  it('keeps the import while ESPN is still syncable, even with Yahoo off', async () => {
    environment.yahooSyncDisabled = true;
    environment.espnLeaguesEnabled = true;
    await render();

    // Naming Yahoo here would advertise a sync the editor doesn't offer. The tip is drawn as the
    // link's description.
    const importLink = screen.getByRole('link', { name: 'Import league' });
    const describedBy = importLink.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent).toBe(
      'Sign in to import your ESPN league settings and roster',
    );
  });

  it('shows an error state with retry when the player load fails', async () => {
    mocks.getPlayers.mockRejectedValue(new Error('bff down'));
    const { container } = draw();
    await waitFor(() => expect(container.querySelector('app-error-state')).not.toBeNull());
    expect(mocks.table.size).toBe(0);

    mocks.getPlayers.mockResolvedValue(players);
    fireEvent.click(container.querySelector('app-error-state button')!);

    await waitFor(() => expect(mocks.table.size).toBe(1));
    expect(table().players).toEqual(players);
  });
});
