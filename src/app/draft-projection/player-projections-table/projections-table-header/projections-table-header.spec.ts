import { MockBuilder, MockRender, ngMocks } from 'ng-mocks';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ProjectionsTableHeaderComponent } from './projections-table-header';
import { ScoringStatKey, SkaterUtilityStatKey } from '../../../models/stat-key.model';
import { DEFAULT_DECIMAL_SETTINGS, DecimalStatKey } from '../../projection-settings-section/model';
import { StatLabelPipe } from '../../../pipes/stat-label.pipe';
import { StatTooltipPipe } from '../../../pipes/stat-tooltip.pipe';
import { PopoverTriggerDirective } from '../../../shared/popover/popover-trigger.directive';

describe('ProjectionsTableHeaderComponent', () => {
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

  const headerTemplate = `
    <table>
      <thead app-projections-table-header
        [activeColumns]="activeColumns"
        [scoringType]="scoringType"
        [(statWeights)]="statWeights"
        [(decimalSettings)]="decimalSettings"
        [sortColumn]="sortColumn"
        [sortDirection]="sortDirection"
        [showFullSeasonButton]="showFullSeasonButton"
        [columnControls]="columnControls"
        [allActiveScoringColumns]="allActiveScoringColumns"
        [scaleSettings]="scaleSettings"
        [gamesPlayedScope]="gamesPlayedScope"
        [readonly]="readonly"
        [showWeights]="showWeights"
        [lockedBy]="lockedBy"
      ></thead>
    </table>
  `;

  beforeEach(() =>
    MockBuilder(ProjectionsTableHeaderComponent)
      .keep(StatLabelPipe)
      .keep(StatTooltipPipe)
      .keep(PopoverTriggerDirective),
  );

  const overlayText = () => {
    TestBed.inject(ApplicationRef).tick();
    return document.querySelector('.cdk-overlay-container')?.textContent ?? '';
  };

  const getFixture = (overrides: object = {}) =>
    MockRender(headerTemplate, {
      activeColumns: {
        scoring: new Set<ScoringStatKey>(['goals', 'assists']),
        utility: new Set<SkaterUtilityStatKey>(['gp']),
      },
      scoringType: 'category',
      statWeights: mockStatWeights,
      decimalSettings: DEFAULT_DECIMAL_SETTINGS,
      maxDecimalSetting: 3,
      sortColumn: 'summary',
      sortDirection: 'desc',
      showFullSeasonButton: false,
      columnControls: false,
      allActiveScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
      scaleSettings: null,
      gamesPlayedScope: null,
      readonly: false,
      showWeights: false,
      lockedBy: null,
      ...overrides,
    });

  const getComponent = (overrides: object = {}) =>
    ngMocks.find(getFixture(overrides).debugElement, ProjectionsTableHeaderComponent)
      .componentInstance;

  describe('summaryLabel', () => {
    it('should return "Total Points" when scoringType is "points"', () => {
      expect(getComponent({ scoringType: 'points' }).summaryLabel()).toEqual('Total Points');
    });

    it('should return "Z-Score" when scoringType is "category"', () => {
      expect(getComponent({ scoringType: 'category' }).summaryLabel()).toEqual('Z-Score');
    });
  });

  describe('sortIndicator', () => {
    it('shows a down arrow for the descending sorted column', () => {
      expect(
        getComponent({ sortColumn: 'goals', sortDirection: 'desc' }).sortIndicator('goals'),
      ).toEqual('arrow-down');
    });

    it('shows an up arrow for the ascending sorted column', () => {
      expect(
        getComponent({ sortColumn: 'goals', sortDirection: 'asc' }).sortIndicator('goals'),
      ).toEqual('arrow-up');
    });

    it('shows nothing for a column that is not the sorted one', () => {
      expect(
        getComponent({ sortColumn: 'goals', sortDirection: 'desc' }).sortIndicator('assists'),
      ).toBeNull();
    });
  });

  describe('isDecimalColumn', () => {
    it('offers decimals for a counting stat and for games played', () => {
      const component = getComponent();
      expect(component.isDecimalColumn('goals')).toEqual(true);
      expect(component.isDecimalColumn('gp')).toEqual(true);
    });

    it('offers none for time on ice, which is written mm:ss whatever the setting', () => {
      const component = getComponent();
      expect(component.isDecimalColumn('toi')).toEqual(false);
      expect(component.isDecimalColumn('toiPerGame')).toEqual(false);
    });
  });

  describe('onDecimalInput', () => {
    it('should update decimalSettings when a decimal input changes', () => {
      const component = getComponent({
        decimalSettings: { gp: 0, goals: 0 } as Record<DecimalStatKey, number>,
      });
      const event = { target: { value: '2' } } as unknown as Event;
      component.onDecimalInput('gp', event);
      expect(component.decimalSettings().gp).toEqual(2);
    });

    it('keeps decimals past MAX_DECIMAL_SETTING as typed, and caps them once the box is left', () => {
      const component = getComponent({
        decimalSettings: { gp: 0 } as Record<DecimalStatKey, number>,
      });
      const event = { target: { value: '5' } } as unknown as Event;
      component.onDecimalInput('gp', event);
      expect(component.decimalSettings().gp).toEqual(0);

      component.onDecimalLeave('gp', event);
      expect(component.decimalSettings().gp).toEqual(3);
      expect((event.target as HTMLInputElement).value).toEqual('3');
    });

    it('writes nothing for a "-" typed first, which a number field reports as no value', () => {
      const component = getComponent({
        decimalSettings: { gp: 2 } as Record<DecimalStatKey, number>,
      });
      component.onDecimalInput('gp', { target: { value: '' } } as unknown as Event);
      expect(component.decimalSettings().gp).toEqual(2);
    });
  });

  describe('template', () => {
    it('should render "#" and "Player" as fixed column headers', () => {
      getFixture();
      const headers = ngMocks.findAll('th').map((th) => th.nativeElement.textContent.trim());
      expect(headers).toContain('#');
      expect(headers).toContain('Player');
    });

    it('should render a header for each active utility column', () => {
      getFixture({
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals', 'assists']),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      });
      const headers = ngMocks.findAll('th').map((th) => th.nativeElement.textContent.trim());
      expect(headers).toContain('GP');
    });

    it('should render a header for each active scoring column', () => {
      getFixture({
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals', 'assists']),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      });
      const headers = ngMocks.findAll('th').map((th) => th.nativeElement.textContent.trim());
      expect(headers).toContain('Goals');
      expect(headers).toContain('Assists');
    });

    it('should show "Z-Score" in the summary column when scoringType is "category"', () => {
      getFixture({ scoringType: 'category' });
      const headers = ngMocks.findAll('th').map((th) => th.nativeElement.textContent.trim());
      expect(headers.some((h) => h.includes('Z-Score'))).toEqual(true);
    });

    it('should show "Total Points" in the summary column when scoringType is "points"', () => {
      getFixture({ scoringType: 'points' });
      const headers = ngMocks.findAll('th').map((th) => th.nativeElement.textContent.trim());
      expect(headers.some((h) => h.includes('Total Points'))).toEqual(true);
    });

    it('should emit the column key when a sortable header is clicked', () => {
      const fixture = getFixture({
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals']),
          utility: new Set<SkaterUtilityStatKey>(),
        },
      });
      const component = ngMocks.find(
        fixture.debugElement,
        ProjectionsTableHeaderComponent,
      ).componentInstance;
      const emit = vi.spyOn(component.sort, 'emit');
      const goalsSort = ngMocks
        .findAll('.th-sort')
        .find((button) => button.nativeElement.textContent.includes('Goals'))!;
      goalsSort.nativeElement.dispatchEvent(new Event('click'));
      expect(emit).toHaveBeenCalledWith('goals');
    });

    it('should render the weight-row when scoringType is "points"', () => {
      getFixture({ scoringType: 'points' });
      expect(ngMocks.findAll('.weight-row')).toHaveLength(1);
    });

    it('should not render the weight-row when scoringType is "category"', () => {
      getFixture({ scoringType: 'category' });
      expect(ngMocks.findAll('.weight-row')).toHaveLength(0);
    });

    it('drops the weight-row on a read-only table', () => {
      getFixture({ scoringType: 'points', readonly: true });
      expect(ngMocks.findAll('.weight-row')).toHaveLength(0);
    });

    /**
     * A table read for its totals and nothing else has to say what those totals were scored
     * with. The numbers come back, the inputs do not.
     */
    it('keeps the weight-row on a read-only table that asks for it, as text', () => {
      getFixture({ scoringType: 'points', readonly: true, showWeights: true });

      expect(ngMocks.findAll('.weight-row')).toHaveLength(1);
      expect(ngMocks.findAll('.weight-row input')).toHaveLength(0);
      expect(
        ngMocks.findAll('.weight-row .weight-value').map((cell) => cell.nativeElement.textContent),
      ).toEqual(['4.5', '3']);
    });

    it('keeps the weight-row on the surfaces with column menus too', () => {
      // The inputs stand under the columns they weight, which beats any list in a popover for
      // setting eight of them, so the toolbar does not take them over.
      getFixture({ scoringType: 'points', columnControls: true });
      expect(ngMocks.findAll('.weight-row')).toHaveLength(1);
    });

    it('should populate weight inputs with the current stat weights', () => {
      getFixture({
        scoringType: 'points',
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals']),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      });
      const input = ngMocks.find('.weight-row input').nativeElement as HTMLInputElement;
      expect(input.value).toEqual('4.5');
    });

    it('should update statWeights when a weight input changes', () => {
      const fixture = getFixture({
        scoringType: 'points',
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals']),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      });
      const component = ngMocks.find(
        fixture.debugElement,
        ProjectionsTableHeaderComponent,
      ).componentInstance;
      const input = ngMocks.find('.weight-row input').nativeElement as HTMLInputElement;
      input.value = '5.5';
      input.dispatchEvent(new Event('input'));
      expect(component.statWeights().goals).toEqual(5.5);
    });

    it.each([
      // Goals' 4.5: a "-" or "." typed first was a weight of 0, written back before the next key.
      ['-2', -2],
      ['-0.5', -0.5],
      ['.5', 0.5],
    ])('writes nothing for text that is no number yet: "%s" ends at %s', (text, weight) => {
      const fixture = getFixture({
        scoringType: 'points',
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals']),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      });
      const component = ngMocks.find(
        fixture.debugElement,
        ProjectionsTableHeaderComponent,
      ).componentInstance;
      const input = ngMocks.find('.weight-row input').nativeElement as HTMLInputElement;
      const said: number[] = [];

      // Typed over the selected weight, a key at a time, the page checked after each.
      [...text].forEach((key, index) => {
        input.value = index === 0 ? key : input.value + key;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        said.push(component.statWeights().goals);
      });

      expect(said).not.toContain(0);
      expect(said.at(-1)).toEqual(weight);
      expect(input.value).toEqual(`${weight}`);
    });
  });

  describe('utility / scoring split', () => {
    const scalingHeader = () =>
      getComponent({
        scaleSettings: {
          gp: { scale: true, scalableStats: new Set<ScoringStatKey>(['goals']) },
          toiPerGame: { scale: false, scalableStats: new Set<ScoringStatKey>() },
        },
      });

    it('names a utility column in full, and says nothing more', () => {
      expect(scalingHeader().utilityTooltip('gp')).toEqual('Games Played');
    });

    it('keeps expanding the abbreviation, which is the only place TOI/G is spelled out', () => {
      expect(scalingHeader().utilityTooltip('toiPerGame')).toEqual('Time on Ice per Game');
      expect(getComponent().utilityTooltip('toiPerGame')).toEqual('Time on Ice per Game');
    });

    it('says what GP counts over on a surface that measures a stretch of the schedule', () => {
      // 14 games of a chosen range is a different claim from 14 games of a season, and the
      // heading alone cannot tell them apart.
      expect(
        getComponent({ gamesPlayedScope: 'the selected game range' }).utilityTooltip('gp'),
      ).toEqual('Games Played, games within the selected game range');
    });

    it('leaves GP unqualified where the projection is of a whole season', () => {
      expect(getComponent().utilityTooltip('gp')).toEqual('Games Played');
    });

    it('opens the scoring block at the first scoring column of every header row', () => {
      getFixture({
        scoringType: 'points',
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals', 'assists']),
          utility: new Set<SkaterUtilityStatKey>(['gp', 'toiPerGame']),
        },
      });
      // The label row and the weight row — the rule runs the full thead height.
      expect(ngMocks.findAll('.group-start')).toHaveLength(2);
    });

    it('marks only the first scoring column, not every one', () => {
      getFixture({
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals', 'assists', 'sog']),
          utility: new Set<SkaterUtilityStatKey>(['gp']),
        },
      });
      const divided = ngMocks.findAll('.group-start');
      expect(divided).toHaveLength(1);
      expect(divided[0].nativeElement.textContent).toContain('Goals');
    });

    it('leaves the rule on the cell boundary when no menu dots fill the gutter', () => {
      const fixture = getFixture();
      const thead = ngMocks.find(fixture.debugElement, 'thead').nativeElement as HTMLElement;
      expect(thead.classList.contains('has-column-menus')).toBe(false);
    });

    it('shifts the rule off the boundary once the menu dots take the utility gutter', () => {
      const fixture = getFixture({ columnControls: true });
      const thead = ngMocks.find(fixture.debugElement, 'thead').nativeElement as HTMLElement;
      expect(thead.classList.contains('has-column-menus')).toBe(true);
    });

    it('keeps the rule on the boundary on a read-only page, which has no menus either', () => {
      const fixture = getFixture({ columnControls: true, readonly: true });
      const thead = ngMocks.find(fixture.debugElement, 'thead').nativeElement as HTMLElement;
      expect(thead.classList.contains('has-column-menus')).toBe(false);
    });

    it('draws no rule when there are no utility columns to divide off', () => {
      getFixture({
        activeColumns: {
          scoring: new Set<ScoringStatKey>(['goals', 'assists']),
          utility: new Set<SkaterUtilityStatKey>(),
        },
      });
      expect(ngMocks.findAll('.group-start')).toHaveLength(0);
    });
  });

  describe('full-season pill', () => {
    it('does not render the pill by default', () => {
      getFixture();
      expect(ngMocks.findAll('.full-season-pill')).toHaveLength(0);
    });

    it('renders the pill in the GP header when showFullSeasonButton is true', () => {
      getFixture({ showFullSeasonButton: true });
      const pills = ngMocks.findAll('.full-season-pill');
      expect(pills).toHaveLength(1);
      expect(pills[0].nativeElement.textContent.trim()).toContain('84');
    });

    it('emits fullSeason without sorting when the pill is clicked', () => {
      const fixture = getFixture({ showFullSeasonButton: true });
      const component = ngMocks.find(
        fixture.debugElement,
        ProjectionsTableHeaderComponent,
      ).componentInstance;
      const fullSeasonEmit = vi.spyOn(component.fullSeason, 'emit');
      const sortEmit = vi.spyOn(component.sort, 'emit');
      ngMocks
        .find('.full-season-pill')
        .nativeElement.dispatchEvent(new Event('click', { bubbles: true }));
      expect(fullSeasonEmit).toHaveBeenCalled();
      expect(sortEmit).not.toHaveBeenCalled();
    });
  });

  describe('column controls', () => {
    const scaleSettings = {
      gp: { scale: true, scalableStats: new Set<ScoringStatKey>(['goals']) },
      toiPerGame: { scale: false, scalableStats: new Set<ScoringStatKey>() },
    };

    it('renders no menu triggers while column controls are off', () => {
      getFixture();
      expect(ngMocks.findAll('.th-menu')).toHaveLength(0);
    });

    it('renders a menu trigger per stat column and spends no column on adding one', () => {
      getFixture({ columnControls: true });
      // Two scoring columns and one utility column.
      expect(ngMocks.findAll('.th-menu')).toHaveLength(3);
      // Picking stats lives in the toolbar: a header cell for it is only reachable after
      // scrolling the table fully right.
      expect(ngMocks.findAll('.col-add')).toHaveLength(0);
    });

    it('routes a removal to the output matching the column kind', () => {
      const component = getComponent({ columnControls: true });
      const scoringEmit = vi.spyOn(component.scoringColumnToggled, 'emit');
      const utilityEmit = vi.spyOn(component.utilityColumnToggled, 'emit');

      component.removeColumn('goals');
      expect(scoringEmit).toHaveBeenCalledWith('goals');

      component.removeColumn('gp');
      expect(utilityEmit).toHaveBeenCalledWith('gp');
    });

    it('offers only non-rate skater stats to a skater-only utility column', () => {
      const component = getComponent({
        columnControls: true,
        scaleSettings,
        allActiveScoringColumns: new Set<ScoringStatKey>(['goals', 'shPct', 'sv']),
      });

      expect(component.scalableStatsFor('toiPerGame')).toEqual(['goals']);
    });

    it('summarises how many of the scalable stats are selected', () => {
      const component = getComponent({
        columnControls: true,
        scaleSettings,
        allActiveScoringColumns: new Set<ScoringStatKey>(['goals', 'assists']),
      });

      expect(component.scaledStatSummary('gp')).toEqual('1 of 2');
    });

    it('opens the column menu in an overlay and removes the column from it', () => {
      const fixture = getFixture({ columnControls: true, scaleSettings });
      const component = ngMocks.find(
        fixture.debugElement,
        ProjectionsTableHeaderComponent,
      ).componentInstance;
      const removed = vi.spyOn(component.scoringColumnToggled, 'emit');

      const goalsMenu = ngMocks
        .findAll('.th-menu')
        .find((trigger) => trigger.nativeElement.getAttribute('aria-label')?.includes('Goals'))!;
      goalsMenu.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));

      // The heading is the full stat name even for stats whose label already spells it out —
      // `statTooltip` returns null for those, which would have left the menu unheaded.
      expect(overlayText()).toContain('Goals');
      expect(overlayText()).toContain('Remove column');
      // Sorting is what clicking the heading does; the menu does not repeat it.
      expect(overlayText()).not.toContain('Sort highest first');
      expect(overlayText()).not.toContain('Sort lowest first');
      // Nor the weight, which has its own input in the row below, on screen at the same time.
      expect(overlayText()).not.toContain('Points per');

      const removeItem = [
        ...document.querySelectorAll<HTMLButtonElement>('.cdk-overlay-container .menu-item'),
      ].find((item) => item.textContent?.includes('Remove column'))!;
      removeItem.dispatchEvent(new Event('click', { bubbles: true }));

      expect(removed).toHaveBeenCalledWith('goals');
    });

    it('offers a column its decimals without a mode being turned on first', () => {
      getFixture({ columnControls: true });

      const goalsMenu = ngMocks
        .findAll('.th-menu')
        .find((trigger) => trigger.nativeElement.getAttribute('aria-label')?.includes('Goals'))!;
      goalsMenu.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));

      expect(document.querySelectorAll('.cdk-overlay-container #menu-decimals-goals')).toHaveLength(
        1,
      );
    });

    it('closes the column menu when Enter is pressed in its decimals field', () => {
      getFixture({ columnControls: true });

      const goalsMenu = ngMocks
        .findAll('.th-menu')
        .find((trigger) => trigger.nativeElement.getAttribute('aria-label')?.includes('Goals'))!;
      goalsMenu.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));
      document
        .querySelector('.cdk-overlay-container #menu-decimals-goals')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(document.querySelector('.cdk-overlay-container .column-menu')).toBeNull();
    });

    it('sets decimals typed past the most a column shows to that most on the Enter that closes the menu', () => {
      const fixture = getFixture({ columnControls: true });

      const goalsMenu = ngMocks
        .findAll('.th-menu')
        .find((trigger) => trigger.nativeElement.getAttribute('aria-label')?.includes('Goals'))!;
      goalsMenu.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));
      const field = document.querySelector<HTMLInputElement>(
        '.cdk-overlay-container #menu-decimals-goals',
      )!;
      field.value = '5';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      // Kept as typed: a 3 written over it would leave the box reading "3" before Enter.
      expect(field.value).toEqual('5');

      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(ngMocks.findInstance(ProjectionsTableHeaderComponent).decimalSettings().goals).toEqual(
        3,
      );
      expect(document.querySelector('.cdk-overlay-container .column-menu')).toBeNull();
    });

    it('leaves the weight row as the one place a weight is set', () => {
      getFixture({ scoringType: 'points', columnControls: true });

      const goalsMenu = ngMocks
        .findAll('.th-menu')
        .find((trigger) => trigger.nativeElement.getAttribute('aria-label')?.includes('Goals'))!;
      goalsMenu.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));

      expect(document.querySelectorAll('.cdk-overlay-container #menu-weight-goals')).toHaveLength(
        0,
      );
      expect(ngMocks.findAll('.weight-row .weight-input').length).toBeGreaterThan(0);
    });

    it('moves the full-season action out of the GP header and into its menu', () => {
      const fixture = getFixture({ columnControls: true, showFullSeasonButton: true });
      const component = ngMocks.find(
        fixture.debugElement,
        ProjectionsTableHeaderComponent,
      ).componentInstance;
      const fullSeasonEmit = vi.spyOn(component.fullSeason, 'emit');

      // The GP cell would otherwise hold three targets: sort, the pill and the menu.
      expect(ngMocks.findAll('.full-season-pill')).toHaveLength(0);

      const gpMenu = ngMocks
        .findAll('.th-menu')
        .find((trigger) => trigger.nativeElement.getAttribute('aria-label')?.includes('GP'))!;
      gpMenu.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));

      expect(overlayText()).toContain('Set a full 84-game season');
      const action = [
        ...document.querySelectorAll<HTMLButtonElement>('.cdk-overlay-container .menu-item'),
      ].find((item) => item.textContent?.includes('84-game season'))!;
      action.dispatchEvent(new Event('click', { bubbles: true }));

      expect(fullSeasonEmit).toHaveBeenCalled();
    });

    it('offers the full-season action only on the GP column', () => {
      getFixture({ columnControls: true, showFullSeasonButton: true });

      const goalsMenu = ngMocks
        .findAll('.th-menu')
        .find((trigger) => trigger.nativeElement.getAttribute('aria-label')?.includes('Goals'))!;
      goalsMenu.nativeElement.dispatchEvent(new Event('click', { bubbles: true }));

      expect(overlayText()).not.toContain('84-game season');
    });

    it('never renders editing controls on a read-only shared header', () => {
      getFixture({ columnControls: true, readonly: true });

      expect(ngMocks.findAll('.th-menu')).toHaveLength(0);
    });

    it('expands one scale list at a time', () => {
      const component = getComponent({ columnControls: true, scaleSettings });

      component.toggleScaleList('gp');
      expect(component.expandedScaleList()).toEqual('gp');

      component.toggleScaleList('gp');
      expect(component.expandedScaleList()).toBeNull();
    });
  });

  describe('held by an imported league', () => {
    it('shows the weights as the league set them, as text', () => {
      getFixture({ scoringType: 'points', lockedBy: 'HHL' });

      expect(ngMocks.findAll('.weight-row .weight-input')).toHaveLength(0);
      expect(
        ngMocks.findAll('.weight-row .weight-value').map((cell) => cell.nativeElement.textContent),
      ).toEqual(['4.5', '3']);
    });

    it('keeps a scoring column, and lets a utility column go', () => {
      const component = getComponent({ lockedBy: 'HHL' });

      expect(component.canRemoveColumn('goals')).toBe(false);
      expect(component.canRemoveColumn('gp')).toBe(true);
    });
  });
});
