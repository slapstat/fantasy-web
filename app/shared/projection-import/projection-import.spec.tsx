import { render as renderImport } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectionResponse } from '../../../src/app/api/models/projection-response';
import { environment } from '../../../src/environments/environment';

// Angular's projection-import.spec.ts, case for case: the two imports are stand-ins, as
// ng-mocks makes them, that hand a board back when a spec says so.

type Handed = (board: ProjectionResponse) => void;
const handed = vi.hoisted(() => ({
  followed: null as Handed | null,
  imported: null as Handed | null,
}));
vi.mock('../share-import/share-import', () => ({
  ShareImport: ({ onFollowed }: { onFollowed: Handed }) => {
    handed.followed = onFollowed;
    return <app-share-import />;
  },
}));
vi.mock('../spreadsheet-import/spreadsheet-import-button', () => ({
  SpreadsheetImportButton: ({ onImported }: { onImported: Handed }) => {
    handed.imported = onImported;
    return <app-spreadsheet-import-button />;
  },
}));

const { ProjectionImport } = await import('./projection-import');

describe('ProjectionImport', () => {
  const originalFlag = environment.spreadsheetImportEnabled;

  beforeEach(() => {
    environment.spreadsheetImportEnabled = true;
  });

  afterEach(() => {
    environment.spreadsheetImportEnabled = originalFlag;
  });

  const render = (onImported: Handed = vi.fn()) =>
    renderImport(<ProjectionImport onImported={onImported} />).container;

  it('offers following a link and uploading a spreadsheet as alternatives', () => {
    const root = render();

    expect(root.querySelector('app-share-import')).not.toBeNull();
    expect(root.querySelector('.or')?.textContent?.trim()).toEqual('or');
    expect(root.querySelector('app-spreadsheet-import-button')).not.toBeNull();
  });

  /** An "or" with nothing after it separates the field from the bottom of the panel. */
  it('drops the separator with the spreadsheet import off', () => {
    environment.spreadsheetImportEnabled = false;

    const root = render();

    expect(root.querySelector('.or')).toBeNull();
    expect(root.querySelector('app-spreadsheet-import-button')).toBeNull();
    expect(root.querySelector('app-share-import')).not.toBeNull();
  });

  it('hands the page whichever board came in', () => {
    const imported = vi.fn();
    render(imported);
    const board = { id: 'b1' } as ProjectionResponse;

    handed.followed?.(board);
    handed.imported?.(board);

    expect(imported).toHaveBeenCalledTimes(2);
    expect(imported).toHaveBeenCalledWith(board);
  });
});
