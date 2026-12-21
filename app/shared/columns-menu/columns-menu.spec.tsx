import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ScoringStatKey, UtilityStatKey } from '../../../src/app/models/stat-key.model';
import { ColumnsMenu, type ColumnsMenuProps } from './columns-menu';

// Angular's columns-menu.spec.ts, case for case. Where Angular's calls a method of the component
// or reads one of its signals, this one does what a reader does on the drawn menu and reads it.
describe('ColumnsMenu', () => {
  const draw = (overrides: Partial<ColumnsMenuProps> = {}) => {
    const props = {
      activeScoringColumns: new Set<ScoringStatKey>(['goals']),
      activeUtilityColumns: new Set<UtilityStatKey>(),
      onScoringToggled: vi.fn<(statKey: ScoringStatKey) => void>(),
      onUtilityToggled: vi.fn<(statKey: UtilityStatKey) => void>(),
      ...overrides,
    };
    return { ...render(<ColumnsMenu {...props} />), props };
  };

  /** The stats listed, by the abbreviation each row shows. */
  const listed = () =>
    [...document.querySelectorAll('.add-row .add-key')].map((key) => key.textContent);
  const row = (abbreviation: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.add-row')].find(
      (each) => each.querySelector('.add-key')?.textContent === abbreviation,
    )!;
  const tab = (name: string) => screen.getByRole('tab', { name });
  const search = () => screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search stats' });

  it('starts on the skater group and lists only skater scoring stats', () => {
    draw();

    expect(tab('Skater').getAttribute('aria-selected')).toEqual('true');
    expect(tab('Goalie').getAttribute('aria-selected')).toEqual('false');
    expect(listed()).toContain('Goals');
    expect(listed()).not.toContain('SV');
  });

  it('marks an already active stat as ticked', () => {
    draw({ activeScoringColumns: new Set<ScoringStatKey>(['goals']) });

    expect(row('Goals').getAttribute('aria-checked')).toEqual('true');
    expect(row('Assists').getAttribute('aria-checked')).toEqual('false');
  });

  it('filters by the stat full name', async () => {
    draw();

    await userEvent.type(search(), 'power play');

    expect(listed()).toEqual(['PPG', 'PPA', 'PPP']);
  });

  it('filters by the stat abbreviation too', async () => {
    draw();

    await userEvent.type(search(), 'shp');

    expect(listed()).toEqual(['SHP']);
  });

  it('emits on the matching output for a scoring and a utility stat', async () => {
    const { props } = draw();

    await userEvent.click(row('Assists'));
    expect(props.onScoringToggled).toHaveBeenCalledWith('assists');

    await userEvent.click(tab('Utility'));
    await userEvent.click(row('GP'));
    expect(props.onUtilityToggled).toHaveBeenCalledWith('gp');
  });

  it('clears the search when the group changes so the new group is not filtered by it', async () => {
    draw();
    await userEvent.type(search(), 'goals');

    await userEvent.click(tab('Goalie'));

    expect(search().value).toEqual('');
    expect(listed()).toContain('SV');
  });

  it('offers the utility group alongside the two scoring ones', async () => {
    const { container } = draw();

    expect(
      [...container.querySelectorAll('.add-tabs .add-tab')].map((each) => each.textContent),
    ).toEqual(['Skater', 'Goalie', 'Utility']);

    await userEvent.click(tab('Utility'));
    expect(listed()).toEqual(['GP', 'TOI/G']);
  });

  it('says nothing about decimals, which belong to the column they format', () => {
    const { container } = draw();

    expect(container.querySelectorAll('#default-decimals-label')).toHaveLength(0);
    expect(container.querySelectorAll('app-toggle-switch')).toHaveLength(0);
  });

  describe('held by an imported league', () => {
    const drawLocked = () =>
      draw({
        activeScoringColumns: new Set<ScoringStatKey>(['goals']),
        activeUtilityColumns: new Set<UtilityStatKey>(),
        lockedBy: 'HHL',
      });

    it('keeps the scoring stats as the league set them, and says so', async () => {
      const { container, props } = drawLocked();

      await userEvent.click(row('Goals'));

      expect(props.onScoringToggled).not.toHaveBeenCalled();
      expect(container.querySelector<HTMLButtonElement>('.add-row')!.disabled).toBe(true);
      expect(container.textContent).toContain('The scoring stats come from HHL.');
    });

    it('leaves the utility columns, which score nothing, to the user', async () => {
      const { container, props } = drawLocked();
      await userEvent.click(tab('Utility'));

      await userEvent.click(container.querySelector<HTMLButtonElement>('.add-row')!);

      expect(props.onUtilityToggled).toHaveBeenCalled();
      expect(container.querySelector('.add-locked')).toBeNull();
    });
  });

  // Beyond Angular's spec: the rest of what the template draws.
  it('says so when no stat matches, and draws each row as Angular does', async () => {
    const { container } = draw({ activeScoringColumns: new Set<ScoringStatKey>(['goals']) });

    const goals = row('Goals');
    expect(goals.getAttribute('type')).toEqual('button');
    expect(goals.querySelector('.add-check')?.getAttribute('aria-hidden')).toEqual('true');
    expect(goals.querySelector('.add-check app-icon')).not.toBeNull();
    expect(goals.querySelector('.add-desc')?.textContent).toEqual('Goals');
    expect(search().getAttribute('placeholder')).toEqual('Search stats…');
    expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toEqual(
      'Stat group',
    );

    await userEvent.type(search(), 'zzz');

    expect(listed()).toEqual([]);
    expect(container.querySelector('.add-empty')?.textContent).toEqual(
      'No stats match your search.',
    );
  });
});
