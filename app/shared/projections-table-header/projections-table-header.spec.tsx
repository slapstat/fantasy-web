import { useState } from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DECIMAL_SETTINGS,
  type DecimalStatKey,
  type ScaleConfig,
} from '../../../src/app/draft-projection/projection-settings-section/model';
import type {
  ScoringStatKey,
  SkaterUtilityStatKey,
  UtilityStatKey,
} from '../../../src/app/models/stat-key.model';
import { loadPopovers } from '../popover/popover';
import {
  ProjectionsTableHeader,
  type ProjectionsTableHeaderProps,
} from './projections-table-header';

// Angular's projections-table-header.spec.ts, case for case. Where Angular's calls a method of the
// component, this one asks the drawn header the same question.

vi.mock('../icon/icon', () => ({
  Icon: ({ name }: { name: string }) => <app-icon data-name={name} />,
}));

describe('ProjectionsTableHeader', () => {
  const mockStatWeights: Record<ScoringStatKey, number> = {
    stpg: 0,
    stpa: 0,
    stp: 0,
    hatTricks: 0,
    defPoints: 0,
    shifts: 0,
    toi: 0,
    otl: 0,
    winPct: 0,
    goals: 4.5,
    assists: 3,
    points: 0,
    sog: 0.5,
    hits: 0.33,
    blocks: 0.5,
    gwg: 0.5,
    pim: 0.5,
    ppg: 0.5,
    ppa: 0.5,
    ppp: 0,
    shg: 0.5,
    sha: 0.5,
    shp: 0,
    shPct: 0.5,
    fw: 0.5,
    fl: 0.5,
    plusMinus: 0.5,
    gs: 0,
    w: 0,
    l: 0,
    sho: 0,
    sa: 0,
    sv: 0,
    ga: 0,
    gaa: 0,
    svPct: 0,
  };

  beforeAll(async () => {
    await loadPopovers();
  });

  /** Scale settings for the utility columns a case draws, as Angular's spec gives them. */
  const scales = (settings: Partial<Record<UtilityStatKey, ScaleConfig>>) =>
    settings as Record<UtilityStatKey, ScaleConfig>;

  const columns = (scoring: ScoringStatKey[], utility: SkaterUtilityStatKey[]) => ({
    scoring: new Set<ScoringStatKey>(scoring),
    utility: new Set<SkaterUtilityStatKey>(utility),
  });

  const draw = (overrides: Partial<ProjectionsTableHeaderProps> = {}) => {
    const props: ProjectionsTableHeaderProps = {
      activeColumns: columns(['goals', 'assists'], ['gp']),
      scoringType: 'category',
      statWeights: mockStatWeights,
      onStatWeightsChange: vi.fn(),
      decimalSettings: DEFAULT_DECIMAL_SETTINGS,
      onDecimalSettingsChange: vi.fn(),
      sortColumn: 'summary',
      sortDirection: 'desc',
      onSort: vi.fn(),
      showFullSeasonButton: false,
      columnControls: false,
      allActiveScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
      scaleSettings: null,
      gamesPlayedScope: null,
      readonly: false,
      showWeights: false,
      lockedBy: null,
      onFullSeason: vi.fn(),
      onScoringColumnToggled: vi.fn(),
      onUtilityColumnToggled: vi.fn(),
      onScaleToggled: vi.fn(),
      onScaleStatToggled: vi.fn(),
      ...overrides,
    };
    const view = render(
      <table>
        <ProjectionsTableHeader {...props} />
      </table>,
    );
    return { ...view, props };
  };

  const all = (container: HTMLElement, selector: string) => [
    ...container.querySelectorAll<HTMLElement>(selector),
  ];
  const headers = (container: HTMLElement) =>
    all(container, 'th').map((th) => th.textContent.trim());

  /** The menu behind a column's ⋮, opened, as the panel the popover draws outside the table. */
  const openMenu = async (container: HTMLElement, column: string) => {
    const trigger = all(container, '.th-menu').find(
      (button) => button.getAttribute('aria-label') === 'Column settings for ' + column,
    )!;
    await userEvent.click(trigger);
    // A menu already open closes as this one opens: wait for this one alone.
    await waitFor(() => {
      expect(trigger.getAttribute('aria-expanded')).toEqual('true');
      expect(document.querySelectorAll('.column-menu')).toHaveLength(1);
    });
    return document.querySelector<HTMLElement>('.column-menu')!;
  };
  const menuText = () => document.querySelector('.column-menu')?.textContent ?? '';
  const menuItem = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('.column-menu .menu-item')].find((item) =>
      item.textContent.includes(label),
    );

  /** The sort arrow drawn in the heading of `column`, by the icon's name. */
  const arrowOf = (container: HTMLElement, column: string) =>
    all(container, '.th-sort')
      .find((button) => button.textContent.includes(column))
      ?.querySelector('app-icon')
      ?.getAttribute('data-name') ?? null;

  /** What the tooltip on a heading says: the text its trigger is described by. */
  const tooltipOf = (container: HTMLElement, column: string) => {
    const heading = all(container, '.th-sort').find((button) => button.textContent === column);
    const id = heading?.getAttribute('aria-describedby');
    return id ? document.getElementById(id)?.textContent : null;
  };

  describe('summaryLabel', () => {
    it('should return "Total Points" when scoringType is "points"', () => {
      const { container } = draw({ scoringType: 'points' });
      expect(container.querySelector('th.summary-pts-col')?.textContent.trim()).toEqual(
        'Total Points',
      );
    });

    it('should return "Z-Score" when scoringType is "category"', () => {
      const { container } = draw({ scoringType: 'category' });
      expect(container.querySelector('th.summary-pts-col')?.textContent.trim()).toEqual('Z-Score');
    });
  });

  describe('sortIndicator', () => {
    it('shows a down arrow for the descending sorted column', () => {
      const { container } = draw({ sortColumn: 'goals', sortDirection: 'desc' });
      expect(arrowOf(container, 'Goals')).toEqual('arrow-down');
    });

    it('shows an up arrow for the ascending sorted column', () => {
      const { container } = draw({ sortColumn: 'goals', sortDirection: 'asc' });
      expect(arrowOf(container, 'Goals')).toEqual('arrow-up');
    });

    it('shows nothing for a column that is not the sorted one', () => {
      const { container } = draw({ sortColumn: 'goals', sortDirection: 'desc' });
      expect(arrowOf(container, 'Assists')).toBeNull();
    });
  });

  describe('isDecimalColumn', () => {
    it('offers decimals for a counting stat and for games played', async () => {
      const { container } = draw({ columnControls: true });
      await openMenu(container, 'Goals');
      expect(document.querySelector('#menu-decimals-goals')).not.toBeNull();
      await openMenu(container, 'GP');
      expect(document.querySelector('#menu-decimals-gp')).not.toBeNull();
    });

    it('offers none for time on ice, which is written mm:ss whatever the setting', async () => {
      const { container } = draw({
        columnControls: true,
        activeColumns: columns(['toi'], ['toiPerGame']),
      });
      await openMenu(container, 'TOI/G');
      expect(menuText()).toContain('Time on Ice per Game');
      expect(document.querySelector('.column-menu input[type="number"]')).toBeNull();
      await openMenu(container, 'TOI');
      expect(menuText()).toContain('Remove column');
      expect(document.querySelector('.column-menu input[type="number"]')).toBeNull();
    });
  });

  describe('onDecimalInput', () => {
    it('should update decimalSettings when a decimal input changes', async () => {
      const decimalSettings = { gp: 0, goals: 0 } as Record<DecimalStatKey, number>;
      const { container, props } = draw({ columnControls: true, decimalSettings });
      await openMenu(container, 'GP');
      fireEvent.input(document.querySelector('#menu-decimals-gp')!, { target: { value: '2' } });
      expect(props.onDecimalSettingsChange).toHaveBeenCalledWith({ gp: 2, goals: 0 });
    });

    it('keeps decimals past MAX_DECIMAL_SETTING as typed, and caps them once the box is left', async () => {
      const decimalSettings = { gp: 0 } as Record<DecimalStatKey, number>;
      const { container, props } = draw({ columnControls: true, decimalSettings });
      await openMenu(container, 'GP');
      const field = document.querySelector<HTMLInputElement>('#menu-decimals-gp')!;
      fireEvent.input(field, { target: { value: '5' } });
      expect(props.onDecimalSettingsChange).not.toHaveBeenCalled();
      expect(field.value).toEqual('5');

      fireEvent.blur(field);
      expect(props.onDecimalSettingsChange).toHaveBeenCalledWith({ gp: 3 });
      expect(field.value).toEqual('3');
    });

    it('writes nothing for a "-" typed first, which a number field reports as no value', async () => {
      const decimalSettings = { gp: 2 } as Record<DecimalStatKey, number>;
      const { container, props } = draw({ columnControls: true, decimalSettings });
      await openMenu(container, 'GP');
      fireEvent.input(document.querySelector('#menu-decimals-gp')!, { target: { value: '' } });
      expect(props.onDecimalSettingsChange).not.toHaveBeenCalled();
    });
  });

  describe('template', () => {
    it('should render "#" and "Player" as fixed column headers', () => {
      const { container } = draw();
      expect(headers(container)).toContain('#');
      expect(headers(container)).toContain('Player');
    });

    it('should render a header for each active utility column', () => {
      const { container } = draw({ activeColumns: columns(['goals', 'assists'], ['gp']) });
      expect(headers(container)).toContain('GP');
    });

    it('should render a header for each active scoring column', () => {
      const { container } = draw({ activeColumns: columns(['goals', 'assists'], ['gp']) });
      expect(headers(container)).toContain('Goals');
      expect(headers(container)).toContain('Assists');
    });

    it('should show "Z-Score" in the summary column when scoringType is "category"', () => {
      const { container } = draw({ scoringType: 'category' });
      expect(headers(container).some((h) => h.includes('Z-Score'))).toEqual(true);
    });

    it('should show "Total Points" in the summary column when scoringType is "points"', () => {
      const { container } = draw({ scoringType: 'points' });
      expect(headers(container).some((h) => h.includes('Total Points'))).toEqual(true);
    });

    it('should emit the column key when a sortable header is clicked', () => {
      const { container, props } = draw({ activeColumns: columns(['goals'], []) });
      const goalsSort = all(container, '.th-sort').find((button) =>
        button.textContent.includes('Goals'),
      )!;
      fireEvent.click(goalsSort);
      expect(props.onSort).toHaveBeenCalledWith('goals');
    });

    it('should render the weight-row when scoringType is "points"', () => {
      const { container } = draw({ scoringType: 'points' });
      expect(all(container, '.weight-row')).toHaveLength(1);
    });

    it('should not render the weight-row when scoringType is "category"', () => {
      const { container } = draw({ scoringType: 'category' });
      expect(all(container, '.weight-row')).toHaveLength(0);
    });

    it('drops the weight-row on a read-only table', () => {
      const { container } = draw({ scoringType: 'points', readonly: true });
      expect(all(container, '.weight-row')).toHaveLength(0);
    });

    /**
     * A table read for its totals and nothing else has to say what those totals were scored
     * with. The numbers come back, the inputs do not.
     */
    it('keeps the weight-row on a read-only table that asks for it, as text', () => {
      const { container } = draw({ scoringType: 'points', readonly: true, showWeights: true });

      expect(all(container, '.weight-row')).toHaveLength(1);
      expect(all(container, '.weight-row input')).toHaveLength(0);
      expect(all(container, '.weight-row .weight-value').map((cell) => cell.textContent)).toEqual([
        '4.5',
        '3',
      ]);
    });

    it('keeps the weight-row on the surfaces with column menus too', () => {
      // The inputs stand under the columns they weight, which beats any list in a popover for
      // setting eight of them, so the toolbar does not take them over.
      const { container } = draw({ scoringType: 'points', columnControls: true });
      expect(all(container, '.weight-row')).toHaveLength(1);
    });

    it('should populate weight inputs with the current stat weights', () => {
      const { container } = draw({
        scoringType: 'points',
        activeColumns: columns(['goals'], ['gp']),
      });
      const input = container.querySelector<HTMLInputElement>('.weight-row input')!;
      expect(input.value).toEqual('4.5');
    });

    it('should update statWeights when a weight input changes', () => {
      const { container, props } = draw({
        scoringType: 'points',
        activeColumns: columns(['goals'], ['gp']),
      });
      const input = container.querySelector<HTMLInputElement>('.weight-row input')!;
      fireEvent.input(input, { target: { value: '5.5' } });
      expect(props.onStatWeightsChange).toHaveBeenCalledWith({ ...mockStatWeights, goals: 5.5 });
    });

    /** The page's side of Angular's `[(statWeights)]`: it holds each weight said, and draws it. */
    function WeightsHost({
      props,
      said,
    }: {
      readonly props: ProjectionsTableHeaderProps;
      readonly said: number[];
    }) {
      const [statWeights, setStatWeights] = useState(props.statWeights);
      return (
        <table>
          <ProjectionsTableHeader
            {...props}
            statWeights={statWeights}
            onStatWeightsChange={(weights) => {
              said.push(weights.goals);
              setStatWeights(weights);
            }}
          />
        </table>
      );
    }

    it.each([
      // Goals' 4.5: a "-" or "." typed first was a weight of 0, written back before the next key.
      ['-2', -2],
      ['-0.5', -0.5],
      ['.5', 0.5],
    ])('writes nothing for text that is no number yet: "%s" ends at %s', async (text, weight) => {
      // Only for its props: the weights have to be held by a page for the field to be written.
      const { props, unmount } = draw({
        scoringType: 'points',
        activeColumns: columns(['goals'], ['gp']),
      });
      unmount();
      const said: number[] = [];
      const { container } = render(<WeightsHost props={props} said={said} />);
      const input = container.querySelector<HTMLInputElement>('.weight-row input')!;

      // Typed over the weight, selected, a key at a time.
      await userEvent.type(input, text, {
        initialSelectionStart: 0,
        initialSelectionEnd: input.value.length,
      });

      expect(said).not.toContain(0);
      expect(said.at(-1)).toEqual(weight);
      expect(input.value).toEqual(`${weight}`);
    });
  });

  describe('utility / scoring split', () => {
    const scalingHeader = () =>
      draw({
        activeColumns: columns(['goals'], ['gp', 'toiPerGame']),
        scaleSettings: scales({
          gp: { scale: true, scalableStats: new Set<ScoringStatKey>(['goals']) },
          toiPerGame: { scale: false, scalableStats: new Set<ScoringStatKey>() },
        }),
      });

    it('names a utility column in full, and says nothing more', () => {
      expect(tooltipOf(scalingHeader().container, 'GP')).toEqual('Games Played');
    });

    it('keeps expanding the abbreviation, which is the only place TOI/G is spelled out', () => {
      expect(tooltipOf(scalingHeader().container, 'TOI/G')).toEqual('Time on Ice per Game');
      const { container } = draw({ activeColumns: columns(['goals'], ['toiPerGame']) });
      expect(tooltipOf(container, 'TOI/G')).toEqual('Time on Ice per Game');
    });

    it('says what GP counts over on a surface that measures a stretch of the schedule', () => {
      // 14 games of a chosen range is a different claim from 14 games of a season, and the
      // heading alone cannot tell them apart.
      const { container } = draw({ gamesPlayedScope: 'the selected game range' });
      expect(tooltipOf(container, 'GP')).toEqual(
        'Games Played, games within the selected game range',
      );
    });

    it('leaves GP unqualified where the projection is of a whole season', () => {
      expect(tooltipOf(draw().container, 'GP')).toEqual('Games Played');
    });

    it('opens the scoring block at the first scoring column of every header row', () => {
      const { container } = draw({
        scoringType: 'points',
        activeColumns: columns(['goals', 'assists'], ['gp', 'toiPerGame']),
      });
      // The label row and the weight row — the rule runs the full thead height.
      expect(all(container, '.group-start')).toHaveLength(2);
    });

    it('marks only the first scoring column, not every one', () => {
      const { container } = draw({ activeColumns: columns(['goals', 'assists', 'sog'], ['gp']) });
      const divided = all(container, '.group-start');
      expect(divided).toHaveLength(1);
      expect(divided[0].textContent).toContain('Goals');
    });

    it('leaves the rule on the cell boundary when no menu dots fill the gutter', () => {
      const { container } = draw();
      const thead = container.querySelector('thead')!;
      expect(thead.classList.contains('has-column-menus')).toBe(false);
    });

    it('shifts the rule off the boundary once the menu dots take the utility gutter', () => {
      const { container } = draw({ columnControls: true });
      const thead = container.querySelector('thead')!;
      expect(thead.classList.contains('has-column-menus')).toBe(true);
    });

    it('keeps the rule on the boundary on a read-only page, which has no menus either', () => {
      const { container } = draw({ columnControls: true, readonly: true });
      const thead = container.querySelector('thead')!;
      expect(thead.classList.contains('has-column-menus')).toBe(false);
    });

    it('draws no rule when there are no utility columns to divide off', () => {
      const { container } = draw({ activeColumns: columns(['goals', 'assists'], []) });
      expect(all(container, '.group-start')).toHaveLength(0);
    });
  });

  describe('full-season pill', () => {
    it('does not render the pill by default', () => {
      const { container } = draw();
      expect(all(container, '.full-season-pill')).toHaveLength(0);
    });

    it('renders the pill in the GP header when showFullSeasonButton is true', () => {
      const { container } = draw({ showFullSeasonButton: true });
      const pills = all(container, '.full-season-pill');
      expect(pills).toHaveLength(1);
      expect(pills[0].textContent.trim()).toContain('84');
    });

    it('emits fullSeason without sorting when the pill is clicked', () => {
      const { container, props } = draw({ showFullSeasonButton: true });
      fireEvent.click(container.querySelector('.full-season-pill')!);
      expect(props.onFullSeason).toHaveBeenCalled();
      expect(props.onSort).not.toHaveBeenCalled();
    });
  });

  describe('column controls', () => {
    const scaleSettings = scales({
      gp: { scale: true, scalableStats: new Set<ScoringStatKey>(['goals']) },
      toiPerGame: { scale: true, scalableStats: new Set<ScoringStatKey>() },
    });

    it('renders no menu triggers while column controls are off', () => {
      const { container } = draw();
      expect(all(container, '.th-menu')).toHaveLength(0);
    });

    it('renders a menu trigger per stat column and spends no column on adding one', () => {
      const { container } = draw({ columnControls: true });
      // Two scoring columns and one utility column.
      expect(all(container, '.th-menu')).toHaveLength(3);
      // Picking stats lives in the toolbar: a header cell for it is only reachable after
      // scrolling the table fully right.
      expect(all(container, '.col-add')).toHaveLength(0);
    });

    it('routes a removal to the output matching the column kind', async () => {
      const { container, props } = draw({ columnControls: true });

      await openMenu(container, 'Goals');
      fireEvent.click(menuItem('Remove column')!);
      expect(props.onScoringColumnToggled).toHaveBeenCalledWith('goals');

      await openMenu(container, 'GP');
      fireEvent.click(menuItem('Remove column')!);
      expect(props.onUtilityColumnToggled).toHaveBeenCalledWith('gp');
    });

    it('offers only non-rate skater stats to a skater-only utility column', async () => {
      const { container } = draw({
        columnControls: true,
        scaleSettings,
        activeColumns: columns(['goals'], ['toiPerGame']),
        allActiveScoringColumns: new Set<ScoringStatKey>(['goals', 'shPct', 'sv']),
      });

      await openMenu(container, 'TOI/G');
      fireEvent.click(menuItem('Stats to scale')!);

      expect(
        [...document.querySelectorAll('.column-menu .scale-stat')].map((stat) =>
          stat.textContent.trim(),
        ),
      ).toEqual(['Goals']);
    });

    it('summarises how many of the scalable stats are selected', async () => {
      const { container } = draw({
        columnControls: true,
        scaleSettings,
        allActiveScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
      });

      await openMenu(container, 'GP');

      expect(menuItem('Stats to scale')?.querySelector('.menu-item-value')?.textContent).toEqual(
        '1 of 2',
      );
    });

    it('opens the column menu in an overlay and removes the column from it', async () => {
      const { container, props } = draw({ columnControls: true, scaleSettings });

      const menu = await openMenu(container, 'Goals');

      // Drawn outside the table, as CDK's overlay is.
      expect(container.contains(menu)).toBe(false);
      // The heading is the full stat name even for stats whose label already spells it out —
      // `statTooltip` returns null for those, which would have left the menu unheaded.
      expect(menuText()).toContain('Goals');
      expect(menuText()).toContain('Remove column');
      // Sorting is what clicking the heading does; the menu does not repeat it.
      expect(menuText()).not.toContain('Sort highest first');
      expect(menuText()).not.toContain('Sort lowest first');
      // Nor the weight, which has its own input in the row below, on screen at the same time.
      expect(menuText()).not.toContain('Points per');

      fireEvent.click(menuItem('Remove column')!);

      expect(props.onScoringColumnToggled).toHaveBeenCalledWith('goals');
    });

    it('offers a column its decimals without a mode being turned on first', async () => {
      const { container } = draw({ columnControls: true });

      await openMenu(container, 'Goals');

      expect(document.querySelectorAll('.column-menu #menu-decimals-goals')).toHaveLength(1);
    });

    it('closes the column menu when Enter is pressed in its decimals field', async () => {
      const { container } = draw({ columnControls: true });

      await openMenu(container, 'Goals');
      fireEvent.keyDown(document.querySelector('.column-menu #menu-decimals-goals')!, {
        key: 'Enter',
      });

      await waitFor(() => expect(document.querySelector('.column-menu')).toBeNull());
    });

    it('sets decimals typed past the most a column shows to that most on the Enter that closes the menu', async () => {
      const decimalSettings = { ...DEFAULT_DECIMAL_SETTINGS, goals: 0 };
      const { container, props } = draw({ columnControls: true, decimalSettings });

      await openMenu(container, 'Goals');
      const field = document.querySelector<HTMLInputElement>('.column-menu #menu-decimals-goals')!;
      fireEvent.input(field, { target: { value: '5' } });
      // Kept as typed: a 3 written over it would leave the box reading "3" before Enter.
      expect(field.value).toEqual('5');
      fireEvent.keyDown(field, { key: 'Enter' });

      expect(props.onDecimalSettingsChange).toHaveBeenLastCalledWith({
        ...decimalSettings,
        goals: 3,
      });
      await waitFor(() => expect(document.querySelector('.column-menu')).toBeNull());
    });

    it('leaves the weight row as the one place a weight is set', async () => {
      const { container } = draw({ scoringType: 'points', columnControls: true });

      await openMenu(container, 'Goals');

      expect(document.querySelectorAll('.column-menu #menu-weight-goals')).toHaveLength(0);
      expect(all(container, '.weight-row .weight-input').length).toBeGreaterThan(0);
    });

    it('moves the full-season action out of the GP header and into its menu', async () => {
      const { container, props } = draw({ columnControls: true, showFullSeasonButton: true });

      // The GP cell would otherwise hold three targets: sort, the pill and the menu.
      expect(all(container, '.full-season-pill')).toHaveLength(0);

      await openMenu(container, 'GP');

      expect(menuText()).toContain('Set a full 84-game season');
      fireEvent.click(menuItem('84-game season')!);

      expect(props.onFullSeason).toHaveBeenCalled();
    });

    it('offers the full-season action only on the GP column', async () => {
      const { container } = draw({ columnControls: true, showFullSeasonButton: true });

      await openMenu(container, 'Goals');

      expect(menuText()).not.toContain('84-game season');
    });

    it('never renders editing controls on a read-only shared header', () => {
      const { container } = draw({ columnControls: true, readonly: true });

      expect(all(container, '.th-menu')).toHaveLength(0);
    });

    it('expands one scale list at a time', async () => {
      const { container } = draw({ columnControls: true, scaleSettings });

      await openMenu(container, 'GP');
      fireEvent.click(menuItem('Stats to scale')!);
      expect(menuItem('Stats to scale')?.getAttribute('aria-expanded')).toEqual('true');
      expect(document.querySelector('.column-menu .scale-stat-list')).not.toBeNull();

      fireEvent.click(menuItem('Stats to scale')!);
      expect(menuItem('Stats to scale')?.getAttribute('aria-expanded')).toEqual('false');
      expect(document.querySelector('.column-menu .scale-stat-list')).toBeNull();
    });
  });

  describe('held by an imported league', () => {
    it('shows the weights as the league set them, as text', () => {
      const { container } = draw({ scoringType: 'points', lockedBy: 'HHL' });

      expect(all(container, '.weight-row .weight-input')).toHaveLength(0);
      expect(all(container, '.weight-row .weight-value').map((cell) => cell.textContent)).toEqual([
        '4.5',
        '3',
      ]);
    });

    it('keeps a scoring column, and lets a utility column go', async () => {
      const { container } = draw({ columnControls: true, lockedBy: 'HHL' });

      await openMenu(container, 'Goals');
      expect(menuItem('Remove column')).toBeUndefined();

      await openMenu(container, 'GP');
      expect(menuItem('Remove column')).toBeDefined();
    });
  });
});
