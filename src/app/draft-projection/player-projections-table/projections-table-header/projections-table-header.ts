import { Component, computed, inject, input, model, output, signal } from '@angular/core';
import {
  SCORING_STAT_KEYS,
  ScoringStatKey,
  StatKey,
  UtilityStatKey,
} from '../../../models/stat-key.model';
import {
  ActiveColumns,
  ScoringType,
  SortColumn,
  SortDirection,
} from '../../../models/projection.model';
import { StatLabelPipe } from '../../../pipes/stat-label.pipe';
import { STAT_FULL_NAMES, StatTooltipPipe } from '../../../pipes/stat-tooltip.pipe';
import { TooltipDirective } from '../../../shared/tooltip/tooltip.directive';
import { PopoverTriggerDirective } from '../../../shared/popover/popover-trigger.directive';
import { HelpTipComponent } from '../../../shared/help-tip/help-tip';
import { ToggleSwitchComponent } from '../../projection-settings-section/toggle-switch/toggle-switch';
import {
  DecimalStatKey,
  ScaleConfig,
  scalableScoringStatsFor,
} from '../../projection-settings-section/model';
import { MAX_DECIMAL_SETTING } from '../../projection-settings-section/model-decimals';
import { StatInfoService } from '../../../services/stat-info.service';
import { steppedDecimalInput, typedNumber } from '../../../shared/decimal-input';
import { settleWholeField, typedWhole } from '../../../shared/whole-number-field';
import { IconComponent, type IconName } from '../../../shared/icon/icon';
import {
  WEIGHT_STEP,
  DECIMALS_RANGE,
  isDecimalColumn,
  isUtilityColumn,
  sortIndicatorFor,
  utilityTooltipFor,
} from './projections-table-header-rules';

@Component({
  selector: 'thead[app-projections-table-header]',
  imports: [
    StatLabelPipe,
    StatTooltipPipe,
    TooltipDirective,
    PopoverTriggerDirective,
    ToggleSwitchComponent,
    HelpTipComponent,
    IconComponent,
  ],
  templateUrl: './projections-table-header.html',
  styleUrl: './projections-table-header.css',
  // Where the rule between the utility and the scoring columns sits depends on whether the
  // menu dots fill the utility column's gutter, and the rule is drawn from the scoring cell —
  // which cannot see that. The thead carries the answer for every row at once.
  host: { '[class.has-column-menus]': 'showColumnControls()' },
})
export class ProjectionsTableHeaderComponent {
  protected readonly MAX_DECIMAL_SETTING = MAX_DECIMAL_SETTING;
  private readonly statInfoService = inject(StatInfoService);

  /** The columns actually rendered — already filtered by the table's position filter. */
  activeColumns = input.required<ActiveColumns>();
  scoringType = input.required<ScoringType>();
  statWeights = model.required<Record<ScoringStatKey, number>>();
  decimalSettings = model.required<Record<DecimalStatKey, number>>();
  sortColumn = input.required<SortColumn>();
  sortDirection = input.required<SortDirection>();
  readonly sort = output<SortColumn>();
  readonly showFullSeasonButton = input<boolean>(false);
  // A shared page shows the same header, minus the rows that exist to change things.
  readonly readonly = input<boolean>(false);
  /**
   * Whether the column headings sort the table. Off for a surface holding only part of the board
   * — sorting rows that are already a slice of it would answer with the wrong players, and a
   * heading that looks clickable and isn't is worse than one that never offered.
   */
  readonly sortable = input<boolean>(true);
  /**
   * Whether a read-only table still shows what the totals were scored with. The weight row is
   * normally a row of inputs and goes with them, but a table read for its totals and nothing else
   * — the new-projection page's preview — leaves the reader with a Total Points column and no way
   * to know 4.5 a goal from 6. Shown as text there; a table that can be edited is unaffected.
   */
  readonly showWeights = input<boolean>(false);
  /**
   * Whether a read-only table still lets the weights be changed. The draft picker previews a
   * board nobody can edit the numbers of, but it is where the league a draft is ranked by gets
   * set, and the weights belong under the columns they weight there as much as in the editor.
   */
  readonly editableWeights = input<boolean>(false);
  /**
   * The league the scoring was imported from, which then owns the weights and which stats score:
   * the weights read as text, as on a read-only table, and a scoring column cannot be removed.
   * Null while the scoring is the user's.
   */
  readonly lockedBy = input<string | null>(null);
  /** Whether the weights are drawn as fields; see `readonly`, `editableWeights` and `lockedBy`. */
  readonly weightsEditable = computed(
    () => (!this.readonly() || this.editableWeights()) && this.lockedBy() === null,
  );
  readonly fullSeason = output<void>();

  /**
   * Per-column settings live on the column itself instead of a separate panel. Off by default so
   * surfaces that keep the settings panel (the landing demo) render exactly as before.
   */
  readonly columnControls = input<boolean>(false);
  /**
   * Unfiltered, unlike `activeColumns`: which scoring stats a utility column may scale depends on
   * what the projection tracks, not on what the current position filter leaves visible.
   */
  readonly allActiveScoringColumns = input<Set<ScoringStatKey>>(new Set<ScoringStatKey>());
  readonly scaleSettings = input<Record<UtilityStatKey, ScaleConfig> | null>(null);
  /**
   * What GP counts over, where that is not a whole season. The leaderboard measures a chosen
   * stretch of the schedule, so 14 there means fourteen games *of that stretch* — a different
   * claim from fourteen games of a year, and the one the reader has to have to read the row.
   * Named by the caller rather than inferred, since only the caller knows what it picked.
   */
  readonly gamesPlayedScope = input<string | null>(null);

  /**
   * A shared page renders this same header, so the two flags are resolved in one place: nothing
   * that edits the projection may appear on a read-only surface, whatever it passes in.
   */
  readonly showColumnControls = computed(() => this.columnControls() && !this.readonly());

  readonly scoringColumnToggled = output<ScoringStatKey>();
  readonly utilityColumnToggled = output<UtilityStatKey>();
  readonly scaleToggled = output<UtilityStatKey>();
  readonly scaleStatToggled = output<{ utilityKey: UtilityStatKey; statKey: ScoringStatKey }>();

  summaryLabel = computed(() => (this.scoringType() === 'points' ? 'Total Points' : 'Z-Score'));

  /** No utility columns, nothing to divide the header into — the rule would sit at its left edge. */
  readonly hasUtilityColumns = computed(() => this.activeColumns().utility.size > 0);

  /** What a utility column's heading says on hover; see `utilityTooltipFor`. */
  utilityTooltip(statKey: UtilityStatKey): string {
    return utilityTooltipFor(statKey, this.scaleSettings(), this.gamesPlayedScope());
  }

  /** Which column's "stats to scale" list is expanded; only one menu is open at a time. */
  readonly expandedScaleList = signal<UtilityStatKey | null>(null);

  private readonly activeScoringColumnsSorted = computed(() =>
    Array.from(this.allActiveScoringColumns()).sort(
      (a, b) => SCORING_STAT_KEYS.indexOf(a) - SCORING_STAT_KEYS.indexOf(b),
    ),
  );

  sortIndicator(column: SortColumn): IconName | null {
    return sortIndicatorFor(column, this.sortColumn(), this.sortDirection());
  }

  /** Decimals as they are typed: set once the box can keep them, held to the range when left. */
  onDecimalInput(statKey: DecimalStatKey, event: Event): void {
    const decimals = typedWhole((event.target as HTMLInputElement).value, DECIMALS_RANGE);
    if (decimals !== null) {
      this.setDecimals(statKey, decimals);
    }
  }

  /** The decimals box left, by a blur or by the Enter that closes the column menu. */
  onDecimalLeave(statKey: DecimalStatKey, event: Event): void {
    const field = event.target as HTMLInputElement;
    const decimals = settleWholeField(field, DECIMALS_RANGE, this.decimalSettings()[statKey]);
    if (decimals !== null) {
      this.setDecimals(statKey, decimals);
    }
  }

  /** New decimals, and only new ones: a box left as it was changes no setting. */
  private setDecimals(statKey: DecimalStatKey, decimals: number): void {
    if (this.decimalSettings()[statKey] !== decimals) {
      this.decimalSettings.update((settings) => ({ ...settings, [statKey]: decimals }));
    }
  }

  onWeightInput(statKey: ScoringStatKey, event: Event): void {
    // Text that is no number yet stays as typed: a weight set for it would be written over it.
    const weight = typedNumber((event.target as HTMLInputElement).value);
    if (weight !== null) {
      this.setWeight(statKey, weight);
    }
  }

  onWeightKeydown(statKey: ScoringStatKey, event: KeyboardEvent): void {
    const field = event.target as HTMLInputElement;
    const stepped = steppedDecimalInput(field.value, event.key, WEIGHT_STEP);
    if (stepped === null) {
      return;
    }
    // The arrow would otherwise jump the caret to the end of the text it just changed.
    event.preventDefault();
    field.value = `${stepped}`;
    this.setWeight(statKey, stepped);
  }

  /**
   * Whatever the field is left holding, it goes back to showing the weight that is stored: text
   * the browser is no longer policing can be left half-typed, or not a number at all.
   */
  onWeightBlur(statKey: ScoringStatKey, event: Event): void {
    (event.target as HTMLInputElement).value = `${this.statWeights()[statKey]}`;
  }

  private setWeight(statKey: ScoringStatKey, weight: number): void {
    this.statWeights.update((weights) => ({ ...weights, [statKey]: weight }));
  }

  isUtilityColumn(statKey: StatKey): statKey is UtilityStatKey {
    return isUtilityColumn(statKey);
  }

  isDecimalColumn(statKey: StatKey): statKey is DecimalStatKey {
    return isDecimalColumn(statKey);
  }

  /** The column menu's own heading — always the full name, even where it matches the label. */
  fullNameOf(statKey: StatKey): string {
    return STAT_FULL_NAMES[statKey];
  }

  decimalsFor(statKey: StatKey): number {
    return this.isDecimalColumn(statKey) ? this.decimalSettings()[statKey] : 0;
  }

  /** A scoring column held by the league stays; a utility column only shows numbers. */
  canRemoveColumn(statKey: StatKey): boolean {
    return this.isUtilityColumn(statKey) || this.lockedBy() === null;
  }

  removeColumn(statKey: StatKey): void {
    if (this.isUtilityColumn(statKey)) {
      this.utilityColumnToggled.emit(statKey);
    } else {
      this.scoringColumnToggled.emit(statKey);
    }
  }

  isScaleActive(utilityKey: UtilityStatKey): boolean {
    return this.scaleSettings()?.[utilityKey].scale ?? false;
  }

  scalableStatsFor(utilityKey: UtilityStatKey): ScoringStatKey[] {
    return scalableScoringStatsFor(utilityKey, this.activeScoringColumnsSorted(), (statKey) =>
      this.statInfoService.isRateStat(statKey),
    );
  }

  isScaleStatActive(statKey: ScoringStatKey, utilityKey: UtilityStatKey): boolean {
    return this.scaleSettings()?.[utilityKey].scalableStats.has(statKey) ?? false;
  }

  scaledStatSummary(utilityKey: UtilityStatKey): string {
    const scalable = this.scalableStatsFor(utilityKey);
    const selected = scalable.filter((statKey) => this.isScaleStatActive(statKey, utilityKey));
    return `${selected.length} of ${scalable.length}`;
  }

  toggleScaleList(utilityKey: UtilityStatKey): void {
    this.expandedScaleList.update((open) => (open === utilityKey ? null : utilityKey));
  }
}
