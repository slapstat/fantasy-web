import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type DecimalStatKey,
  DEFAULT_DECIMAL_SETTINGS,
} from '../../../../src/app/draft-projection/projection-settings-section/model';
import type { ScoringStatKey, UtilityStatKey } from '../../../../src/app/models/stat-key.model';
import { loadTooltips } from '../../tooltip/tooltip';
import { DecimalsMenu, type DecimalsMenuProps } from './decimals-menu';

// Angular's decimals-menu.spec.ts, case for case. Where Angular's calls a method of the component
// or reads one of its computeds, this one presses what a reader presses on the drawn menu and
// reads what it draws: the rows listed, the buttons pressed, the label of the shared row.
describe('DecimalsMenu', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  const draw = (
    scoringColumns: ScoringStatKey[] = ['goals', 'assists', 'svPct'],
    decimalSettings: Record<DecimalStatKey, number> = DEFAULT_DECIMAL_SETTINGS,
    usingDefaults = true,
    overrides: Partial<DecimalsMenuProps> = {},
  ) => {
    const props = {
      scoringColumns: new Set<ScoringStatKey>(scoringColumns),
      utilityColumns: new Set<UtilityStatKey>(['gp', 'toiPerGame']),
      decimalSettings,
      usingDefaults,
      onDecimalSettingsChange: vi.fn<(settings: Record<DecimalStatKey, number>) => void>(),
      onResetToDefaults: vi.fn<() => void>(),
      ...overrides,
    };
    return { ...render(<DecimalsMenu {...props} />), props };
  };

  /** The stats listed, by the key each row's label is named for. */
  const listed = () =>
    [...document.querySelectorAll('.decimals-list .decimals-name')].map((name) =>
      name.id.replace('decimals-label-', ''),
    );
  /** The buttons of the row the element with this id labels. */
  const choices = (labelId: string) => [
    ...document.querySelectorAll<HTMLButtonElement>(`[aria-labelledby="${labelId}"] button`),
  ];
  const choice = (labelId: string, decimals: number) =>
    choices(labelId).find((button) => button.textContent === String(decimals))!;
  const pressed = (labelId: string) =>
    choices(labelId)
      .filter((button) => button.getAttribute('aria-pressed') === 'true')
      .map((button) => button.textContent);
  const reset = () => document.querySelector<HTMLButtonElement>('.decimals-reset')!;

  it('lists games played first, then the scoring stats in table order', () => {
    draw(['svPct', 'assists', 'goals']);

    expect(listed()).toEqual(['gp', 'goals', 'assists', 'svPct']);
  });

  it('leaves out time on ice, which is written mm:ss whatever the setting', () => {
    draw(['goals', 'toi']);

    expect(listed()).toEqual(['gp', 'goals']);
  });

  it('spells out an abbreviation and leaves a heading that is already the name alone', () => {
    draw();

    // The tip's text describes its trigger, as CDK's AriaDescriber writes it.
    const tip = screen.getByRole('button', { name: 'What SV% means' });
    const description = document.getElementById(tip.getAttribute('aria-describedby')!);
    expect(description?.textContent).toEqual('Save Percentage');
    expect(document.querySelector('#decimals-label-goals')?.textContent).toEqual('Goals');
    expect(document.querySelector('#decimals-label-goals app-help-tip')).toBeNull();
  });

  it('sets every counting stat at once and leaves the rate stats where they were', async () => {
    const { props } = draw();

    await userEvent.click(choice('decimals-bulk-label', 1));

    expect(props.onDecimalSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_DECIMAL_SETTINGS,
      gp: 1,
      goals: 1,
      assists: 1,
    });
  });

  it('does not touch a counting stat the projection does not carry', async () => {
    const { props } = draw(['goals']);

    await userEvent.click(choice('decimals-bulk-label', 2));

    expect(props.onDecimalSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_DECIMAL_SETTINGS,
      gp: 2,
      goals: 2,
    });
  });

  it('sets a single stat without moving the others', async () => {
    const { props } = draw();

    await userEvent.click(choice('decimals-label-svPct', 2));

    expect(props.onDecimalSettingsChange).toHaveBeenCalledWith({
      ...DEFAULT_DECIMAL_SETTINGS,
      svPct: 2,
    });
  });

  it('shows what the counting stats share, and nothing when they differ', () => {
    const { unmount } = draw();
    expect(pressed('decimals-bulk-label')).toEqual(['0']);
    unmount();

    draw(undefined, { ...DEFAULT_DECIMAL_SETTINGS, goals: 1 });
    expect(pressed('decimals-bulk-label')).toEqual([]);
  });

  it('presses no button in the shared row while the counting stats differ', () => {
    draw(undefined, { ...DEFAULT_DECIMAL_SETTINGS, goals: 1 });

    const pressedButtons = [...document.querySelectorAll('.decimals-row--bulk button')].filter(
      (button) => button.getAttribute('aria-pressed') === 'true',
    );
    expect(pressedButtons).toEqual([]);
  });

  it('names the shared row for counting stats only while a rate stat is in the table', () => {
    const { unmount } = draw();
    expect(document.querySelector('#decimals-bulk-label')?.textContent).toEqual(
      'All counting stats',
    );
    unmount();

    draw(['goals', 'assists']);
    expect(document.querySelector('#decimals-bulk-label')?.textContent).toEqual('All stats');
  });

  it('drops the shared row when there is a single counting stat to set', () => {
    draw(['goals', 'svPct'], DEFAULT_DECIMAL_SETTINGS, true, {
      utilityColumns: new Set<UtilityStatKey>(),
    });

    expect(listed()).toEqual(['goals', 'svPct']);
    expect(document.querySelectorAll('.decimals-row--bulk')).toHaveLength(0);
  });

  it('offers the reset only once something has been set by hand', () => {
    const { unmount } = draw();
    expect(reset().disabled).toEqual(true);
    unmount();

    draw(undefined, DEFAULT_DECIMAL_SETTINGS, false);
    expect(reset().disabled).toEqual(false);
  });

  it('emits the reset', async () => {
    const { props } = draw(undefined, DEFAULT_DECIMAL_SETTINGS, false);

    await userEvent.click(reset());

    expect(props.onResetToDefaults).toHaveBeenCalled();
  });

  // Beyond Angular's spec: the table draws the menu as `id="stats-menu-decimals"`, which its
  // decimals toggle names in `aria-controls`, so the id has to land on the host element.
  it('puts the id it is given on its host element', () => {
    const { container } = draw(undefined, undefined, undefined, { id: 'stats-menu-decimals' });

    expect(container.querySelector('app-decimals-menu')?.id).toEqual('stats-menu-decimals');
  });

  // Beyond Angular's spec: Angular's `@empty` branch, for a projection with nothing to set.
  it('says so when no stat in the projection takes decimals', () => {
    draw(['toi'], DEFAULT_DECIMAL_SETTINGS, true, { utilityColumns: new Set<UtilityStatKey>() });

    expect(listed()).toEqual([]);
    expect(document.querySelector('.decimals-empty')?.textContent).toEqual(
      'No stats with decimals in this projection.',
    );
    expect(document.querySelectorAll('.decimals-row--bulk')).toHaveLength(0);
  });
});
