import { type ChangeEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Player } from '../../../src/app/models/player.model';
import {
  GOALIE_SCORING_STAT_KEYS,
  SKATER_SCORING_STAT_KEYS,
  SKATER_UTILITY_STAT_KEYS,
  type StatKey,
} from '../../../src/app/models/stat-key.model';
import { STAT_FULL_NAMES } from '../../../src/app/pipes/stat-names';
import {
  type ColumnRole,
  findHeadingRow,
} from '../../../src/app/shared/spreadsheet-import/spreadsheet-columns';
import {
  buildImportPlan,
  type ImportPlan,
  proposeColumnRoles,
  type RowChoices,
} from '../../../src/app/shared/spreadsheet-import/spreadsheet-import';
import { PlayerMatcher } from '../../../src/app/shared/spreadsheet-import/spreadsheet-players';
import {
  type Cell,
  readSpreadsheetFile,
  SpreadsheetReadError,
  type SpreadsheetSheet,
} from '../../../src/app/shared/spreadsheet-import/spreadsheet-table';
import { moduleClasses } from '../class-names';
import { Dialog } from '../dialog/dialog';
import { HelpTip } from '../help-tip/help-tip';
import { Icon } from '../icon/icon';
import { LoadingIndicator } from '../loading-indicator/loading-indicator';
import styles from './spreadsheet-import-dialog.module.css';

const cx = moduleClasses(styles);

/** What a column select's value can be: a stat key, `name`, `team`, `position`, or empty for skip. */
type RoleValue = StatKey | 'name' | 'team' | 'position' | '';

export interface ColumnOption {
  readonly value: RoleValue;
  readonly label: string;
}

export interface ColumnRow {
  readonly index: number;
  readonly heading: string;
  readonly sample: string;
  readonly value: RoleValue;
}

const READ_ERRORS: Record<SpreadsheetReadError['reason'], string> = {
  'legacy-xls': 'This is an old .xls file. Save it as .xlsx or .csv and try again.',
  unsupported: 'Choose an .xlsx or .csv file.',
  unreadable: "Couldn't read this file. Save it as .xlsx or .csv and try again.",
  empty: 'This file has no rows to import.',
};

/** A sheet the dialog has read and the user has confirmed, with the name to save it under. */
export interface SpreadsheetImport {
  readonly plan: ImportPlan;
  readonly name: string;
}

const FALLBACK_NAME = 'Spreadsheet import';

/** How many of a column's values are shown under its heading. */
const SAMPLE_VALUES = 2;

/** The longest name the server stores for a projection. */
export const MAX_NAME_LENGTH = 100;

const NO_ROWS: Cell[][] = [];

/** "Apples & Ginos 2024-25.xlsx" as "Apples & Ginos 2024-25". */
function nameFromFile(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '').trim();
  return (withoutExtension || FALLBACK_NAME).slice(0, MAX_NAME_LENGTH);
}

/** Goalies' own stats, after the skaters' and the two that both have. */
const GOALIE_ONLY = GOALIE_SCORING_STAT_KEYS.filter((key) => key !== 'toi');

const COLUMN_OPTIONS: readonly ColumnOption[] = [
  { value: '', label: "Don't import" },
  { value: 'name', label: 'Player name' },
  { value: 'team', label: 'Team' },
  { value: 'position', label: 'Position' },
  ...[...SKATER_UTILITY_STAT_KEYS, ...SKATER_SCORING_STAT_KEYS, ...GOALIE_ONLY].map((key) => ({
    value: key,
    label: STAT_FULL_NAMES[key],
  })),
];

const HEADING_ROW_TIP = 'The row with the column names; rows above it are ignored';

const NO_CHOICES: RowChoices = new Map();

export interface SpreadsheetImportDialogProps {
  readonly players: readonly Player[];
  /** Set by the host while it saves the import, so the dialog can show it is waiting. */
  readonly saving?: boolean;
  /** Why the host could not save the import, shown beside the button that tried. */
  readonly saveError?: string | null;
  readonly onClosed: () => void;
  readonly onImported: (spreadsheetImport: SpreadsheetImport) => void;
}

/**
 * Reads a projection kept in a spreadsheet: Angular's `<app-spreadsheet-import-dialog>`, whose
 * comment says how. The file is read in the browser and never uploaded, and nothing is imported
 * on a guess the user has not seen. Escape closes it, anywhere on the page.
 */
export function SpreadsheetImportDialog({
  players,
  saving = false,
  saveError = null,
  onClosed,
  onImported,
}: SpreadsheetImportDialogProps) {
  /** What the imported board is called: the file's name, until the user renames it. */
  const [name, setName] = useState('');
  const [step, setStep] = useState<'source' | 'columns'>('source');
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [sheets, setSheets] = useState<SpreadsheetSheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headingRow, setHeadingRow] = useState(0);
  const [roles, setRoles] = useState<(ColumnRole | null)[]>([]);
  const [showUnmatched, setShowUnmatched] = useState(false);
  /** What the user picked for the rows the dialog asks about, keyed by the row's place. */
  const [choices, setChoices] = useState<RowChoices>(NO_CHOICES);
  const [showRespelled, setShowRespelled] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const headingRowInput = useRef<HTMLInputElement>(null);

  const matcher = useMemo(() => new PlayerMatcher(players), [players]);
  const sheet: SpreadsheetSheet | null = sheets[sheetIndex] ?? null;
  const rows: Cell[][] = sheet?.rows ?? NO_ROWS;
  const rowCount = rows.length;

  const columns: ColumnRow[] = useMemo(() => {
    const headings = rows[headingRow] ?? [];
    const data = rows.slice(headingRow + 1);
    return roles
      .map((role, index) => ({
        index,
        heading: text(headings[index]),
        // Two values, not three: a column of names ran past the row's width and the third name
        // was cut off. Two is also what the narrowest column can show, so every column reads
        // from the same players.
        sample: data
          .map((row) => row[index])
          .filter((cell) => (cell ?? null) !== null)
          .slice(0, SAMPLE_VALUES)
          .map(text)
          .join(', '),
        value: roleValue(role),
      }))
      .filter((column) => column.heading || column.sample);
  }, [rows, headingRow, roles]);

  const hasNameColumn = roles.some((role) => role?.kind === 'name');
  const statCount = roles.filter((role) => role?.kind === 'stat').length;
  const plan: ImportPlan | null = useMemo(
    () => (hasNameColumn ? buildImportPlan(rows, headingRow, roles, matcher, choices) : null),
    [hasNameColumn, rows, headingRow, roles, matcher, choices],
  );
  const notFound = plan?.notFound ?? [];
  const ambiguous = plan?.ambiguous ?? [];
  const respelled = plan?.respelled ?? [];
  const canImport = (plan?.stats.size ?? 0) > 0 && name.trim().length > 0;
  /** What the columns still lack before there is anything to import, if anything. */
  let summaryError: string | null = null;
  if (!hasNameColumn) {
    summaryError = 'Choose the column with player names.';
  } else if (!statCount) {
    summaryError = 'Choose at least one stat to import.';
  }

  const selectSheet = (index: number, all: SpreadsheetSheet[] = sheets) => {
    setSheetIndex(index);
    const sheetRows = all[index]?.rows ?? [];
    const heading = findHeadingRow(sheetRows);
    setHeadingRow(heading);
    setRoles(proposeColumnRoles(sheetRows, heading, matcher));
    setShowUnmatched(false);
    setChoices(new Map());
  };

  const open = (read: SpreadsheetSheet[]) => {
    setSheets(read);
    // The sheet naming the most players, so a workbook that opens on instructions or keeps a short
    // goalie list beside the skaters starts on the projection.
    const counts = read.map((each) => matcher.countMatches(each.rows.flat()));
    selectSheet(counts.indexOf(Math.max(...counts)), read);
    setStep('columns');
  };

  const onFilePicked = async (event: ChangeEvent<HTMLInputElement>) => {
    const inputElement = event.target;
    const file = inputElement.files?.[0];
    // Cleared so picking the same file again, after fixing it, still fires a change.
    inputElement.value = '';
    if (!file) {
      return;
    }
    setReading(true);
    setReadError(null);
    try {
      open(await readSpreadsheetFile(file));
      setName(nameFromFile(file.name));
    } catch (error) {
      setReadError(readErrorMessage(error));
    } finally {
      setReading(false);
    }
  };

  const onHeadingRowChange = (value: string) => {
    const row = Math.round(Number(value));
    if (!Number.isFinite(row) || row < 1 || row > rowCount) {
      return;
    }
    setHeadingRow(row - 1);
    setRoles(proposeColumnRoles(rows, row - 1, matcher));
    setChoices(new Map());
  };
  const latestHeadingRowChange = useRef(onHeadingRowChange);
  useLayoutEffect(() => {
    latestHeadingRowChange.current = onHeadingRowChange;
  });
  // React's onChange is the `input` event; Angular's `(change)` is the native one.
  const onColumnsStep = step === 'columns';
  useEffect(() => {
    const field = headingRowInput.current;
    if (!field) {
      return undefined;
    }
    const onChange = () => latestHeadingRowChange.current(field.value);
    field.addEventListener('change', onChange);
    return () => field.removeEventListener('change', onChange);
  }, [onColumnsStep]);
  // The field follows the row in use, as `[value]="headingRow() + 1"` writes it when it changes.
  useLayoutEffect(() => {
    if (headingRowInput.current) {
      headingRowInput.current.value = String(headingRow + 1);
    }
  }, [headingRow, onColumnsStep]);

  /** Picks the player a row means, or none, which leaves the row out of the import. */
  const onChoice = (row: number, event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    setChoices((current) => new Map(current).set(row, value ? Number(value) : null));
  };

  const onColumnRoleChange = (column: number, event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value as RoleValue;
    const role = roleFrom(value);
    setRoles((current) =>
      current.map((each, index) => {
        if (index === column) {
          return role;
        }
        // One column per role: choosing a column for a stat, the names or the team takes the job
        // away from whichever column had it.
        return role && each && roleValue(each) === value ? null : each;
      }),
    );
  };

  const back = () => {
    setStep('source');
    setReadError(null);
  };

  const confirm = () => {
    const trimmed = name.trim();
    if (plan && plan.stats.size && trimmed && !saving) {
      onImported({ plan, name: trimmed });
    }
  };

  const importCount = plan?.stats.size ?? 0;

  return (
    <app-spreadsheet-import-dialog>
      <Dialog
        labelledBy="spreadsheet-import-title"
        backdropClassName={cx('dialog-backdrop')}
        className={cx('dialog-card')}
        onEscape={onClosed}
      >
        <div className={cx('dialog-header')}>
          <h2 id="spreadsheet-import-title" className={cx('dialog-title')}>
            Import from a spreadsheet
          </h2>
          <button
            type="button"
            className={cx('dialog-close')}
            aria-label="Close"
            onClick={onClosed}
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        {step === 'source' ? (
          <>
            <div className={cx('source-option')}>
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,.csv"
                hidden
                onChange={(event) => void onFilePicked(event)}
              />
              <button
                type="button"
                className={cx('btn btn-secondary')}
                disabled={reading}
                onClick={() => fileInput.current?.click()}
              >
                {reading ? (
                  <LoadingIndicator variant="inline" label="Reading file" />
                ) : (
                  <>
                    <span className={cx('spreadsheet-icon')}>
                      <Icon name="spreadsheet" />
                    </span>
                    Choose file
                  </>
                )}
              </button>
              <span className={cx('source-hint')}>.xlsx or .csv</span>
            </div>

            {readError && (
              <p className={cx('field-error')} role="alert">
                {readError}
              </p>
            )}

            <div className={cx('dialog-actions')}>
              <button type="button" className={cx('btn btn-secondary btn-sm')} onClick={onClosed}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={cx('setting name-setting')}>
              <label className={cx('field-label')} htmlFor="spreadsheet-name">
                Name
              </label>
              <input
                id="spreadsheet-name"
                className={cx('name-input')}
                type="text"
                autoComplete="off"
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className={cx('sheet-settings')}>
              {sheets.length > 1 && (
                <div className={cx('setting')}>
                  <label className={cx('field-label')} htmlFor="spreadsheet-sheet">
                    Sheet
                  </label>
                  <select
                    id="spreadsheet-sheet"
                    value={String(sheetIndex)}
                    onChange={(event) => selectSheet(Number(event.target.value))}
                  >
                    {sheets.map((each, index) => (
                      <option key={index} value={index}>
                        {each.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className={cx('setting')}>
                <div className={cx('setting-label')}>
                  <label className={cx('field-label')} htmlFor="spreadsheet-heading-row">
                    Headings on row
                  </label>
                  <HelpTip label="What the headings row is" text={HEADING_ROW_TIP} />
                </div>
                {/* Uncontrolled, as Angular's `[value]` binding is: written when the row in use
                    changes, so a row typed out of range stays in the field, and read on the
                    native `change` (Enter, leaving the field, a spinner step), not each key. */}
                <input
                  ref={headingRowInput}
                  id="spreadsheet-heading-row"
                  className={cx('row-input')}
                  type="number"
                  min="1"
                  max={rowCount}
                  defaultValue={headingRow + 1}
                />
              </div>
            </div>

            <ul className={cx('column-list')} aria-label="Columns">
              {columns.map((column) => (
                <li key={column.index} className={cx('column-row')}>
                  <div className={cx('column-text')}>
                    <span className={cx('column-heading')}>{column.heading || 'No heading'}</span>
                    <span className={cx('column-sample')}>{column.sample}</span>
                  </div>
                  <select
                    aria-label={'Column ' + (column.heading || column.index + 1)}
                    value={column.value}
                    onChange={(event) => onColumnRoleChange(column.index, event)}
                  >
                    {COLUMN_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>

            <div className={cx('summary')} aria-live="polite">
              {/* A new line per message, as Angular's @if / @else if draws one, for the live region. */}
              {summaryError && (
                <p key={summaryError} className={cx('field-error')}>
                  {summaryError}
                </p>
              )}
              {!summaryError && plan && (
                <>
                  <p className={cx('summary-line')}>
                    <strong>{plan.stats.size}</strong> of {plan.rowCount} players found.
                  </p>
                  {ambiguous.length > 0 && (
                    <div className={cx('ambiguous')}>
                      <p className={cx('source-hint')}>
                        {ambiguous.length === 1 ? 'This name fits' : 'These names fit'} more than
                        one player. Pick who you mean, or leave the row out.
                      </p>
                      <ul className={cx('ambiguous-list')}>
                        {ambiguous.map((row) => (
                          <li key={row.row} className={cx('ambiguous-row')}>
                            <span className={cx('ambiguous-name')}>{row.name}</span>
                            <select
                              aria-label={'Which ' + row.name}
                              value={String(choices.get(row.row) || '')}
                              onChange={(event) => onChoice(row.row, event)}
                            >
                              <option value="">Leave out</option>
                              {row.candidates.map((candidate) => (
                                <option key={candidate.id} value={candidate.id}>
                                  {candidateLabel(candidate)}
                                </option>
                              ))}
                            </select>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {respelled.length > 0 && (
                    <>
                      <button
                        type="button"
                        className={cx('unmatched-toggle')}
                        aria-expanded={showRespelled}
                        onClick={() => setShowRespelled(!showRespelled)}
                      >
                        <Icon name={showRespelled ? 'chevron-down' : 'chevron-right'} size={14} />
                        {respelled.length} matched by a different spelling
                      </button>
                      {showRespelled && (
                        <ul className={cx('ambiguous-list')}>
                          {respelled.map((row) => (
                            <li key={row.row} className={cx('ambiguous-row')}>
                              <span className={cx('ambiguous-name')}>{row.name}</span>
                              <select
                                aria-label={'Match for ' + row.name}
                                value={choices.get(row.row) === null ? '' : String(row.player.id)}
                                onChange={(event) => onChoice(row.row, event)}
                              >
                                <option value={row.player.id}>{candidateLabel(row.player)}</option>
                                <option value="">Leave out</option>
                              </select>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                  {notFound.length > 0 && (
                    <>
                      <button
                        type="button"
                        className={cx('unmatched-toggle')}
                        aria-expanded={showUnmatched}
                        onClick={() => setShowUnmatched(!showUnmatched)}
                      >
                        <Icon name={showUnmatched ? 'chevron-down' : 'chevron-right'} size={14} />
                        {notFound.length} not found
                      </button>
                      {showUnmatched && (
                        <>
                          <p className={cx('source-hint')}>These rows are skipped.</p>
                          <ul className={cx('unmatched-list')}>
                            {notFound.map((each, index) => (
                              <li key={index}>{each}</li>
                            ))}
                          </ul>
                        </>
                      )}
                    </>
                  )}
                  {plan.duplicates.length > 0 && (
                    <p className={cx('source-hint')}>
                      {plan.duplicates.length}{' '}
                      {plan.duplicates.length === 1 ? 'row names' : 'rows name'} a player twice. The
                      first row is used.
                    </p>
                  )}
                </>
              )}
            </div>

            {saveError && (
              <p className={cx('field-error')} role="alert">
                {saveError}
              </p>
            )}

            <div className={cx('dialog-actions')}>
              <button
                type="button"
                className={cx('btn btn-secondary btn-sm')}
                disabled={saving}
                onClick={back}
              >
                Back
              </button>
              <button
                type="button"
                className={cx('btn btn-primary btn-sm')}
                disabled={!canImport || saving}
                onClick={confirm}
              >
                {saving ? (
                  <LoadingIndicator variant="inline" label="Importing" />
                ) : (
                  <>
                    Import {importCount} {importCount === 1 ? 'player' : 'players'}
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </Dialog>
    </app-spreadsheet-import-dialog>
  );
}

/** How a candidate reads in the picker: enough to tell two players of one name apart. */
export function candidateLabel(player: Player): string {
  const position = player.type === 'goalie' ? 'G' : [...player.positions].join(', ');
  return [player.name, player.teamAbbrev, position].filter(Boolean).join(' · ');
}

function text(cell: Cell | undefined): string {
  return cell === null || cell === undefined ? '' : String(cell);
}

function roleValue(role: ColumnRole | null): RoleValue {
  if (!role) {
    return '';
  }
  return role.kind === 'stat' ? role.stat : role.kind;
}

function roleFrom(value: RoleValue): ColumnRole | null {
  if (value === '') {
    return null;
  }
  if (value === 'name' || value === 'team' || value === 'position') {
    return { kind: value };
  }
  return { kind: 'stat', stat: value };
}

function readErrorMessage(error: unknown): string {
  return error instanceof SpreadsheetReadError ? READ_ERRORS[error.reason] : READ_ERRORS.unreadable;
}
