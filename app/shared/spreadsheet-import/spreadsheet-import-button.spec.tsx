import { act, render as renderButton, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { SkaterProjection } from '../../../src/app/models/projection.model';
import type { ImportPlan } from '../../../src/app/shared/spreadsheet-import/spreadsheet-import';
import { POOL } from '../../../src/app/shared/spreadsheet-import/spreadsheet-test-players';
import { environment } from '../../../src/environments/environment';
import { HttpError } from '../../http/http-error';
import { analytics } from '../../reporting/reporting';
import { notifications } from '../toast/notifications';
import type { SpreadsheetImportDialogProps } from './spreadsheet-import-dialog';

// Angular's spreadsheet-import-button.spec.ts, case for case. Its component's open/close/save are
// the button's press and the dialog's callbacks here; the dialog is a stand-in that records what
// it was given, and the model code that builds the board is the real one, as Angular's spec keeps
// the serializer and the stat info.

const mocks = vi.hoisted(() => ({
  getPlayers: vi.fn(),
  createProjection: vi.fn(),
  dialog: null as SpreadsheetImportDialogProps | null,
}));
vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  getPlayers: mocks.getPlayers,
  createProjection: mocks.createProjection,
}));
vi.mock('./spreadsheet-import-parts', async () => ({
  SpreadsheetImportDialog: (props: SpreadsheetImportDialogProps) => {
    mocks.dialog = props;
    return <app-spreadsheet-import-dialog />;
  },
  spreadsheetProjectionData: (await import('../../projections/projection-models'))
    .spreadsheetProjectionData,
}));

const { SpreadsheetImportButton } = await import('./spreadsheet-import-button');

describe('SpreadsheetImportButton', () => {
  const originalFlag = environment.spreadsheetImportEnabled;
  const onImported = vi.fn();
  let notifyError: MockInstance<typeof notifications.error>;
  let capture: MockInstance<typeof analytics.capture>;

  beforeEach(() => {
    environment.spreadsheetImportEnabled = true;
    mocks.getPlayers.mockReset().mockResolvedValue(POOL);
    mocks.createProjection.mockReset().mockResolvedValue({ id: 'new-board' });
    mocks.dialog = null;
    onImported.mockReset();
    notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
    capture = vi.spyOn(analytics, 'capture').mockImplementation(() => undefined);
  });

  afterEach(() => {
    environment.spreadsheetImportEnabled = originalFlag;
  });

  const plan = (stats: ImportPlan['stats']): ImportPlan => ({
    stats,
    notFound: ['Nobody'],
    ambiguous: [],
    respelled: [],
    duplicates: [],
    rowCount: stats.size + 1,
  });

  const render = (label?: string) =>
    renderButton(<SpreadsheetImportButton label={label} onImported={onImported} />).container;

  const dialog = (container: HTMLElement) =>
    container.querySelector('app-spreadsheet-import-dialog');

  /** Presses the button, and waits for the dialog to open. */
  const open = async (container: HTMLElement) => {
    await userEvent.click(screen.getByRole('button', { name: /Import a spreadsheet/ }));
    await waitFor(() => expect(dialog(container)).not.toBeNull());
  };

  it('draws nothing while the build has the import switched off', () => {
    environment.spreadsheetImportEnabled = false;

    expect(render().querySelectorAll('button')).toHaveLength(0);
  });

  it('heads the button with the label a picker gives it, and with nothing otherwise', () => {
    expect(render().querySelectorAll('.import-label')).toHaveLength(0);

    expect(render('Add a projection from a file').querySelector('.import-label')?.textContent).toBe(
      'Add a projection from a file',
    );
  });

  it('keeps the label back too while the import is switched off', () => {
    environment.spreadsheetImportEnabled = false;

    expect(render('Add a projection').querySelectorAll('.import-label')).toHaveLength(0);
  });

  it('loads the player pool once, then opens the dialog', async () => {
    const container = render();

    await open(container);
    act(() => mocks.dialog?.onClosed());
    expect(dialog(container)).toBeNull();
    await open(container);

    expect(mocks.getPlayers).toHaveBeenCalledTimes(1);
    expect(mocks.dialog?.players).toBe(POOL);
  });

  it('says so and stays closed when the pool will not load', async () => {
    mocks.getPlayers.mockRejectedValue(new Error('down'));
    const container = render();

    await userEvent.click(screen.getByRole('button', { name: /Import a spreadsheet/ }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(dialog(container)).toBeNull();
  });

  it('saves the sheet as an imported board holding the whole pool, and hands it back', async () => {
    const container = render();
    await open(container);

    act(() =>
      mocks.dialog?.onImported({ plan: plan(new Map([[1, { goals: 44 }]])), name: 'My sheet' }),
    );

    const request = mocks.createProjection.mock.calls[0][0];
    expect(request.name).toBe('My sheet');
    expect(request.kind).toBe('imported');
    expect(request.source).toBeUndefined();
    expect(request.data.settings.playerBasis).toBe('blank');
    expect(request.data.players).toHaveLength(POOL.length);
    const named = request.data.players.find((line: SkaterProjection) => line.playerId === 1);
    expect(named.stats.scoring.goals).toBe(44);
    expect(named.stats.scoring.points).toBe(44);
    const unnamed = request.data.players.find((line: SkaterProjection) => line.playerId === 2);
    expect(unnamed.stats.scoring.goals).toBe(0);

    await waitFor(() => expect(onImported).toHaveBeenCalledWith({ id: 'new-board' }));
    expect(dialog(container)).toBeNull();
    expect(capture).toHaveBeenCalledWith('projection_spreadsheet_imported', {
      players: 1,
      not_found: 1,
    });
  });

  it('keeps the dialog open and asks for another name when the name is taken', async () => {
    mocks.createProjection.mockRejectedValue(new HttpError(409, '/api/v1/projections'));
    const container = render();
    await open(container);

    act(() =>
      mocks.dialog?.onImported({ plan: plan(new Map([[1, { goals: 44 }]])), name: 'Taken' }),
    );

    await waitFor(() => expect(mocks.dialog?.saveError).toContain('name'));
    expect(dialog(container)).not.toBeNull();
    expect(mocks.dialog?.saving).toBe(false);
  });

  it('reports any other failure in the dialog without closing it', async () => {
    mocks.createProjection.mockRejectedValue(new HttpError(500, '/api/v1/projections'));
    const container = render();
    await open(container);

    act(() =>
      mocks.dialog?.onImported({ plan: plan(new Map([[1, { goals: 44 }]])), name: 'Mine' }),
    );

    await waitFor(() => expect(mocks.dialog?.saveError).toContain("Couldn't import"));
    expect(dialog(container)).not.toBeNull();
  });
});
