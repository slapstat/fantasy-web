import { fireEvent, render as renderDialog, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImportPlan } from '../../../src/app/shared/spreadsheet-import/spreadsheet-import';
import { POOL } from '../../../src/app/shared/spreadsheet-import/spreadsheet-test-players';
import { loadTooltips } from '../tooltip/tooltip';
import {
  candidateLabel,
  SpreadsheetImportDialog,
  type SpreadsheetImport,
} from './spreadsheet-import-dialog';

// Angular's spreadsheet-import-dialog.spec.ts, case for case. Angular's spec calls the
// component's handlers and reads its signals; this one picks the file, changes the selects and
// reads what the dialog shows. The plan, which only the confirm hands out, is read by confirming.

describe('SpreadsheetImportDialog', () => {
  const onImported = vi.fn<(spreadsheetImport: SpreadsheetImport) => void>();
  const onClosed = vi.fn();

  beforeAll(async () => {
    await loadTooltips();
  });

  beforeEach(() => {
    onImported.mockReset();
    onClosed.mockReset();
  });

  const render = (saving = false) => {
    const view = renderDialog(
      <SpreadsheetImportDialog
        players={POOL}
        saving={saving}
        onImported={onImported}
        onClosed={onClosed}
      />,
    );
    return view;
  };

  /** Picks a CSV file holding these cells, which is how every sheet reaches the dialog now. */
  const pick = async (container: HTMLElement, text: string, name = 'sheet.csv') => {
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new File([text], name)],
    });
    fireEvent.change(input);
    await waitFor(() =>
      expect(
        container.querySelector('.column-list') ?? container.querySelector('[role="alert"]'),
      ).not.toBeNull(),
    );
  };

  const columnSelects = (container: HTMLElement) => [
    ...container.querySelectorAll<HTMLSelectElement>('.column-list select'),
  ];

  const setRole = (container: HTMLElement, column: number, value: string) =>
    fireEvent.change(columnSelects(container)[column], { target: { value } });

  const importButton = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Import / });

  /** What the dialog would import now: the plan it hands over on confirm. */
  const plan = (): ImportPlan | undefined => {
    onImported.mockClear();
    fireEvent.click(importButton());
    return onImported.mock.calls[0]?.[0].plan;
  };

  it('reads a file, proposes the columns and counts the players it finds', async () => {
    const { container } = render();
    await pick(
      container,
      'Player\tTeam\tG\tA\nNathan MacKinnon\tCOL\t44\t84\nNobody Here\tEDM\t1\t1\n',
    );

    expect(columnSelects(container).map((select) => select.value)).toEqual([
      'name',
      'team',
      'goals',
      'assists',
    ]);
    expect(plan()?.stats.get(1)).toEqual({ goals: 44, assists: 84 });
    fireEvent.click(screen.getByRole('button', { name: /not found/ }));
    expect(
      [...container.querySelectorAll('.unmatched-list li')].map((li) => li.textContent),
    ).toEqual(['Nobody Here']);
    expect(container.querySelector('.summary-line')?.textContent).toBe('1 of 2 players found.');
  });

  it('shows two values per column, the same rows in each', async () => {
    const { container } = render();
    await pick(
      container,
      [
        'Player,GP,G',
        'Nathan MacKinnon,82,44',
        'Connor McDavid,82,43',
        'Auston Matthews,80,40',
      ].join('\n'),
    );

    expect(
      [...container.querySelectorAll('.column-sample')].map((each) => each.textContent),
    ).toEqual(['Nathan MacKinnon, Connor McDavid', '82, 82', '44, 43']);
  });

  it('gives a role to one column at a time', async () => {
    const { container } = render();
    await pick(container, 'Player\tG\tGoals\nNathan MacKinnon\t44\t45\n');

    setRole(container, 2, 'goals');

    expect(columnSelects(container).map((select) => select.value)).toEqual(['name', '', 'goals']);
    expect(plan()?.stats.get(1)).toEqual({ goals: 45 });
  });

  it('asks for a names column and a stat before it can import', async () => {
    const { container } = render();
    await pick(container, 'Player\tG\nNathan MacKinnon\t44\n');

    setRole(container, 1, '');
    expect(importButton().disabled).toBe(true);
    setRole(container, 1, 'goals');
    setRole(container, 0, '');
    expect(container.textContent).toContain('Choose the column with player names.');
    expect(importButton().disabled).toBe(true);
  });

  it('re-reads the columns from the heading row the user names', async () => {
    const { container } = render();
    await pick(container, 'My sheet\nPlayer\tG\nNathan MacKinnon\t44\n');
    const row = screen.getByLabelText<HTMLInputElement>('Headings on row');
    const firstHeading = () => container.querySelector('.column-heading')?.textContent;
    expect(row.value).toBe('2');
    expect(firstHeading()).toBe('Player');

    fireEvent.change(row, { target: { value: '1' } });
    expect(row.value).toBe('1');
    expect(firstHeading()).toBe('My sheet');
    // A row past the end of the sheet is no row: the one in use stays.
    fireEvent.change(row, { target: { value: '9' } });
    expect(firstHeading()).toBe('My sheet');
  });

  it('says why a file could not be read, and stays on the first step', async () => {
    const { container } = render();

    await pick(container, 'x', 'old.xls');

    expect(screen.getByRole('button', { name: /Choose file/ })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('.xls');
  });

  it('imports a name that fits two players once the user picks one', async () => {
    const { container } = render();
    await pick(container, 'Player\tTeam\tG\nElias Pettersson\tVAN\t20\n');

    expect(
      [...container.querySelectorAll('.ambiguous-name')].map((each) => each.textContent),
    ).toEqual(['Elias Pettersson']);
    expect(importButton().disabled).toBe(true);

    const which = screen.getByLabelText<HTMLSelectElement>('Which Elias Pettersson');
    fireEvent.change(which, { target: { value: '11' } });
    expect(importButton().disabled).toBe(false);
    expect(plan()?.stats.get(11)).toEqual({ goals: 20 });

    fireEvent.change(which, { target: { value: '' } });
    expect(importButton().disabled).toBe(true);
  });

  it('lists a name matched through another spelling, and can leave it out', async () => {
    const { container } = render();
    await pick(container, 'Player\tG\nTommy Novak\t18\nNathan MacKinnon\t44\n');

    fireEvent.click(screen.getByRole('button', { name: /matched by a different spelling/ }));
    const match = screen.getByLabelText<HTMLSelectElement>('Match for Tommy Novak');
    expect(match.selectedOptions[0].textContent).toMatch(/^Thomas Novak/);
    expect(plan()?.stats.get(13)).toEqual({ goals: 18 });

    fireEvent.change(match, { target: { value: '' } });
    const left = plan();
    expect(left?.stats.has(13)).toBe(false);
    expect(left?.stats.size).toBe(1);
  });

  it('labels a candidate with its club and position', () => {
    expect(candidateLabel(POOL.find((player) => player.id === 11)!)).toBe(
      'Elias Pettersson · VAN · D',
    );
  });

  it('emits the plan with the name on confirm', async () => {
    const { container } = render();
    await pick(container, 'Player\tG\nNathan MacKinnon\t44\n');
    const name = screen.getByLabelText<HTMLInputElement>('Name');
    expect(name.value).toBe('sheet');

    fireEvent.change(name, { target: { value: '  My sheet  ' } });
    fireEvent.click(importButton());

    expect(onImported).toHaveBeenCalledOnce();
    expect(onImported.mock.calls[0][0].name).toBe('My sheet');
    expect(onImported.mock.calls[0][0].plan.stats.get(1)).toEqual({ goals: 44 });
  });

  it('names the import after the file it was read from', async () => {
    const { container } = render();

    await pick(container, 'Player,G\nNathan MacKinnon,44\n', 'Apples & Ginos 2024-25.csv');

    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Apples & Ginos 2024-25');
  });

  it('will not import without a name, or a second time while saving', async () => {
    const view = render(true);
    await pick(view.container, 'Player\tG\nNathan MacKinnon\t44\n');

    fireEvent.click(view.container.querySelector('.dialog-actions .btn-primary')!);
    expect(onImported).not.toHaveBeenCalled();

    view.rerender(
      <SpreadsheetImportDialog players={POOL} onImported={onImported} onClosed={onClosed} />,
    );
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' ' } });
    expect(importButton().disabled).toBe(true);
  });

  // Not in Angular's spec: how the dialog closes, which its template pins.
  it('closes on Escape, on Cancel and on its close button, and not on the backdrop', () => {
    const { container } = render();

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(container.querySelector('.dialog-backdrop')!);

    expect(onClosed).toHaveBeenCalledTimes(3);
  });
});
