import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import { environment } from '../../../src/environments/environment';
import { moduleClasses } from '../class-names';
import { ShareImport } from '../share-import/share-import';
import { SpreadsheetImportButton } from '../spreadsheet-import/spreadsheet-import-button';
import styles from './projection-import.module.css';

const cx = moduleClasses(styles);

export interface ProjectionImportProps {
  readonly onImported: (projection: ProjectionResponse) => void;
}

/**
 * The two ways a board somebody else made comes in, offered as a choice: following a share link,
 * or uploading a spreadsheet. Angular's `<app-projection-import>`.
 */
export function ProjectionImport({ onImported }: ProjectionImportProps) {
  // Read here as well as in the button itself: with the spreadsheet import off in the build, the
  // button draws nothing, and an "or" with nothing after it is worse than no "or" at all.
  const spreadsheetEnabled = environment.spreadsheetImportEnabled;
  return (
    <app-projection-import className={styles['host']}>
      <ShareImport onFollowed={onImported} />
      {spreadsheetEnabled && (
        <>
          <p className={cx('or')}>or</p>
          <SpreadsheetImportButton onImported={onImported} />
        </>
      )}
    </app-projection-import>
  );
}
