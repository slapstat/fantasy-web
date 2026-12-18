import { useState } from 'react';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import type { Player } from '../../../src/app/models/player.model';
import { environment } from '../../../src/environments/environment';
import { HttpError } from '../../http/http-error';
import { createProjection, getPlayers } from '../../projections/projection-api';
import { analytics } from '../../reporting/reporting';
import { useAlive } from '../alive';
import { moduleClasses } from '../class-names';
import { deferredModule } from '../defer';
import { Icon } from '../icon/icon';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import { notifications } from '../toast/notifications';
import type { SpreadsheetImport } from './spreadsheet-import-dialog';
import styles from './spreadsheet-import-button.module.css';

const cx = moduleClasses(styles);

/** The dialog and the model code, loaded on the first press (`spreadsheet-import-parts.tsx`). */
const useParts = deferredModule(() => import('./spreadsheet-import-parts'));

/** Loads the import's heavy half now (and for specs). */
export const loadSpreadsheetImport = useParts.load;

export interface SpreadsheetImportButtonProps {
  /**
   * A line over the button, for the pickers: under a grid of cards a bare button reads as the
   * last card's footnote. The home page sets it beside the share-link field and needs none.
   */
  readonly label?: string;
  readonly onImported: (projection: ProjectionResponse) => void;
}

/**
 * Imports a projection kept in a spreadsheet as a board of its own: Angular's
 * `<app-spreadsheet-import-button>`, whose comment says where it is offered. It draws nothing
 * unless the build turns the import on (`SPREADSHEET_IMPORT_ENABLED`). The player pool is loaded
 * the first time the dialog is asked for, and the dialog's code with it.
 */
export function SpreadsheetImportButton({ label, onImported }: SpreadsheetImportButtonProps) {
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  /** The pool the sheet is matched against, loaded the first time the dialog is asked for. */
  const [players, setPlayers] = useState<readonly Player[] | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const parts = useParts.useLoaded();
  const alive = useAlive();

  if (!environment.spreadsheetImportEnabled) {
    return <app-spreadsheet-import-button className={styles['host']} />;
  }

  const open = () => {
    setSaveError(null);
    if (players) {
      setDialogOpen(true);
      return;
    }
    setLoadingPlayers(true);
    Promise.all([getPlayers(), loadSpreadsheetImport()]).then(
      ([pool, module]) => {
        if (!alive.current) {
          return;
        }
        setLoadingPlayers(false);
        // An empty pool cannot match a single name, and a board built from it would hold nothing.
        // So is a dialog whose code did not come (the load reports that): Angular's dialog is in
        // the button's own bundle, and never meets this. The next press tries both again.
        if (!pool.length || !module) {
          notifications.error("Couldn't load player data. Please try again.");
          return;
        }
        setPlayers(pool);
        setDialogOpen(true);
      },
      () => {
        if (!alive.current) {
          return;
        }
        setLoadingPlayers(false);
        notifications.error("Couldn't load player data. Please try again.");
      },
    );
  };

  /** Closing mid-save is ignored: the board may already exist, and the result is still to come. */
  const close = () => {
    if (!saving) {
      setDialogOpen(false);
    }
  };

  const save = ({ plan, name }: SpreadsheetImport) => {
    if (!players || !parts || saving) {
      return;
    }
    const data = parts.spreadsheetProjectionData(players, plan);
    setSaving(true);
    setSaveError(null);
    createProjection({ name, kind: 'imported', data }).then(
      (projection) => {
        if (!alive.current) {
          return;
        }
        setSaving(false);
        setDialogOpen(false);
        analytics.capture('projection_spreadsheet_imported', {
          players: plan.stats.size,
          not_found: plan.notFound.length + plan.ambiguous.length,
        });
        onImported(projection);
      },
      (error: unknown) => {
        if (!alive.current) {
          return;
        }
        setSaving(false);
        // A name already taken is the importer's to settle, in the name field of the dialog.
        if (error instanceof HttpError && error.status === 409) {
          setSaveError('You already have a projection with that name. Choose another.');
          return;
        }
        setSaveError("Couldn't import the spreadsheet. Please try again.");
      },
    );
  };

  return (
    <app-spreadsheet-import-button className={styles['host']}>
      {label && <span className={cx('import-label')}>{label}</span>}
      <button
        type="button"
        className={cx('btn btn-secondary btn-sm')}
        disabled={loadingPlayers}
        onClick={open}
      >
        {loadingPlayers ? (
          <LoadingIndicator variant="inline" label="Loading players" />
        ) : (
          <>
            <span className={cx('spreadsheet-icon')}>
              <Icon name="spreadsheet" />
            </span>
            Import a spreadsheet
          </>
        )}
      </button>

      {dialogOpen && players && parts && (
        <parts.SpreadsheetImportDialog
          players={players}
          saving={saving}
          saveError={saveError}
          onImported={save}
          onClosed={close}
        />
      )}
    </app-spreadsheet-import-button>
  );
}
