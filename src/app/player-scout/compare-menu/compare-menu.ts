import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { IconComponent } from '../../shared/icon/icon';
import { PopoverTriggerDirective } from '../../shared/popover/popover-trigger.directive';
import { TooltipDirective } from '../../shared/tooltip/tooltip.directive';
import { PLANNER_LAYOUT } from '../../streamer-planner/planner-page-size';
import {
  CalendarDay,
  daysBefore,
  daysBetween,
  formatDay,
  formatMonth,
  localToday,
  LONG_DAY,
  monthOf,
  monthWeeks,
  sameDayOf,
  shiftMonth,
  WEEKDAYS,
} from './compare-days';

export {
  daysBefore,
  daysBetween,
  formatDay,
  formatMonth,
  localToday,
  monthOf,
  monthWeeks,
  shiftMonth,
  sinceCaption,
  WEEKDAYS,
} from './compare-days';
export type { CalendarDay } from './compare-days';

/**
 * The comparison, as one menu button: "Projection Change" in rest (Alexander, 2026-11-13),
 * "Change since 15 Oct" with a comparison on, so the pill keeps its noun in both states
 * (Alexander, 2026-11-16). The menu under it holds the two answers there are: the preseason, or,
 * after an "or", a day of the reader's own, picked in a calendar that is the menu itself. A cross
 * on the button switches the comparison off.
 *
 * <p>A calendar rather than the lines it replaces (Alexander, 2026-11-15): the menu listed
 * Nothing, Yesterday, A week ago and the day last picked, with the reader's own day behind a
 * "Pick a day" link that closed the menu and opened the browser's picker. The own day is what the
 * comparison is for, and it was the farthest away: three presses over two surfaces. Now every
 * day is one press in the menu, yesterday and a week ago among them, and "Nothing" is the cross,
 * one press instead of two.
 *
 * <p>One button rather than the three segments before that (Alexander, 2026-10-20): "Off |
 * Preseason | 15 Oct" read as three values of one kind, where one was a switch and one a hidden
 * date field, and none of them said what the comparison does.
 *
 * <p>Nothing is picked for the reader: opening the menu, or turning its months, changes nothing
 * until a day is pressed.
 *
 * <p>Only a day that can be compared with can be pressed: the days before the first on record,
 * and today itself, are drawn pale. Nothing says why in words, which asked the reader to think
 * about what is stored; the months stop where the days do.
 */
@Component({
  selector: 'app-compare-menu',
  imports: [IconComponent, PopoverTriggerDirective, TooltipDirective],
  templateUrl: './compare-menu.html',
  styleUrl: './compare-menu.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompareMenuComponent {
  /** Whether a comparison is on at all. Off, the day below is kept but not asked. */
  readonly on = input.required<boolean>();
  /** The day picked, as an ISO date, or null for the preseason projection. */
  readonly since = input.required<string | null>();
  readonly today = input<string>(localToday());
  /**
   * The first day a projection is kept for this season, as the BFF reports it, or null while it
   * has not said (or none is kept). No earlier day can be pressed: the preseason line stands for
   * everything before it.
   */
  readonly earliestKept = input<string | null>(null);
  /** The preseason (null) or a day picked, which also switches the comparison on. */
  readonly sinceChange = output<string | null>();
  /** The cross: the comparison switched off, the day kept for next time. */
  readonly cleared = output<void>();

  private readonly opener = viewChild.required<ElementRef<HTMLButtonElement>>('opener');
  private readonly layout = inject(PLANNER_LAYOUT);
  private readonly injector = inject(Injector);

  readonly weekdays = WEEKDAYS;

  /** The latest day: yesterday, since today's projection is the one everything is compared with. */
  readonly latest = computed(() => daysBefore(this.today(), 1));

  /** No day to pick: the season has only just opened, or nothing is kept yet. */
  readonly noDayYet = computed(() => {
    const earliest = this.earliestKept();
    return earliest === null || earliest > this.latest();
  });

  /** Whether the preseason is what the comparison is with. */
  readonly preseasonPicked = computed(() => this.on() && this.since() === null);

  /** The day the comparison is with, or null: off, or the preseason. */
  private readonly pickedDay = computed(() => (this.on() ? this.since() : null));

  /** Whether a projection is kept for a day: on or after the first kept, and before today. */
  private offered(day: string): boolean {
    const earliest = this.earliestKept();
    return earliest !== null && day >= earliest && day <= this.latest();
  }

  /**
   * The month the menu opens on: the day picked, or the day kept from last time while it can
   * still be pressed, and otherwise the latest month with a day in it.
   */
  private readonly homeMonth = computed(() => {
    const since = this.since();
    return monthOf(since !== null && (this.on() || this.offered(since)) ? since : this.latest());
  });

  /** The month on show. Turned with the arrows, and back at {@link homeMonth} on each opening. */
  readonly month = linkedSignal(() => this.homeMonth());

  /** The first month to turn to: the first day on record, or the day picked if that is earlier. */
  private readonly firstMonth = computed(() =>
    [this.earliestKept(), this.pickedDay(), this.latest()]
      .filter((day): day is string => day !== null)
      .map(monthOf)
      .reduce((first, month) => (month < first ? month : first), monthOf(this.latest())),
  );

  readonly monthLabel = computed(() => formatMonth(this.month()));
  readonly hasEarlier = computed(() => this.month() > this.firstMonth());
  readonly hasLater = computed(() => this.month() < monthOf(this.latest()));

  /** The month on show, as six weeks of days. */
  readonly weeks = computed<readonly (CalendarDay | null)[][]>(() => {
    const today = this.today();
    const picked = this.pickedDay();
    return monthWeeks(this.month()).map((week) =>
      week.map((iso) => {
        if (iso === null) {
          return null;
        }
        const [year, month, date] = iso.split('-').map(Number);
        const label = LONG_DAY.format(new Date(year, month - 1, date));
        return {
          iso,
          date,
          label: iso === today ? `${label}, today` : label,
          offered: this.offered(iso),
          picked: iso === picked,
          today: iso === today,
        };
      }),
    );
  });

  /** The day the arrows last moved to, while the menu is open. */
  private readonly cursor = signal<string | null>(null);

  /**
   * The calendar's one tab stop: where the arrows last went, else the day picked, else the latest
   * day of the month that can be pressed. Null in a month with none.
   */
  readonly tabStop = computed(() => {
    const days = this.weeks()
      .flat()
      .filter((day): day is CalendarDay => day !== null && day.offered);
    const cursor = this.cursor();
    const stop =
      days.find((day) => day.iso === cursor) ?? days.find((day) => day.picked) ?? days.at(-1);
    return stop?.iso ?? null;
  });

  /**
   * What the button says after "Change since" while a comparison is on: the day, or the preseason.
   * Not how long ago as well (Alexander, 2026-11-16): the date already says it, and the pill read
   * as three things.
   */
  readonly value = computed(() => {
    const since = this.since();
    return since === null ? 'preseason' : formatDay(since);
  });

  /**
   * The button's whole face on a phone with a comparison on: only "vs 15 Oct", so the button and
   * the two chips beside it fit on one line. Null where the sentence fits.
   */
  readonly short = computed(() => {
    if (this.layout() !== 'phone' || !this.on()) {
      return null;
    }
    const since = this.since();
    return since === null ? 'vs preseason' : `vs ${formatDay(since)}`;
  });

  /** The button pressed, to open or to close: the calendar starts over from its home month. */
  startOver(): void {
    this.month.set(this.homeMonth());
    this.cursor.set(null);
  }

  /** A day pressed, or the preseason (null): the comparison is with it, and the menu closes. */
  pick(day: string | null, menu: PopoverTriggerDirective): void {
    menu.close();
    this.sinceChange.emit(day);
  }

  /**
   * The cross. It leaves the page with the comparison, so focus goes to the button it sat on
   * rather than nowhere.
   */
  clear(): void {
    this.cleared.emit();
    this.opener().nativeElement.focus();
  }

  /** A month back or on, no further than the days there are. */
  turn(by: -1 | 1): void {
    if (by < 0 ? this.hasEarlier() : this.hasLater()) {
      this.month.update((month) => shiftMonth(month, by));
      this.cursor.set(null);
    }
  }

  /**
   * The arrows walk the days, a day or a week at a time, Home and End reach the ends of the week
   * and Page Up and Page Down the same day a month away, as in any date grid. They stop at the
   * first and last day that can be pressed, turn the month when they cross its edge, and only
   * move: a day is picked with Enter or Space, since picking closes the menu and reloads the list.
   */
  onDayKey(event: KeyboardEvent): void {
    const from = (event.target as HTMLElement).dataset['day'];
    const earliest = this.earliestKept();
    if (!from || earliest === null) {
      return;
    }
    // 2024-01-01 was a Monday: the place in the week, Monday as 0.
    const weekday = daysBetween('2024-01-01', from) % 7;
    const moved = new Map<string, () => string>([
      ['ArrowLeft', () => daysBefore(from, 1)],
      ['ArrowRight', () => daysBefore(from, -1)],
      ['ArrowUp', () => daysBefore(from, 7)],
      ['ArrowDown', () => daysBefore(from, -7)],
      ['Home', () => daysBefore(from, weekday)],
      ['End', () => daysBefore(from, weekday - 6)],
      ['PageUp', () => sameDayOf(shiftMonth(monthOf(from), -1), from)],
      ['PageDown', () => sameDayOf(shiftMonth(monthOf(from), 1), from)],
    ]).get(event.key);
    if (!moved) {
      return;
    }
    event.preventDefault();
    const target = moved();
    const latest = this.latest();
    const held = target > latest ? latest : target;
    const to = held < earliest ? earliest : held;
    const grid = event.currentTarget as HTMLElement;
    this.month.set(monthOf(to));
    this.cursor.set(to);
    afterNextRender(() => grid.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus(), {
      injector: this.injector,
    });
  }
}
