import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  type CalendarDay,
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
} from '../../../../src/app/player-scout/compare-menu/compare-days';
import { moduleClasses } from '../../../shared/class-names';
import { Icon } from '../../../shared/icon/icon';
import { useLinkedState } from '../../../shared/linked-state';
import { usePlannerLayout } from '../../../shared/planner-layout';
import { Popover, type PopoverHandle } from '../../../shared/popover/popover';
import { Tooltip } from '../../../shared/tooltip/tooltip';
import styles from './compare-menu.module.css';

const cx = moduleClasses(styles);

export interface CompareMenuProps {
  /** Whether a comparison is on at all. Off, the day below is kept but not asked. */
  readonly on: boolean;
  /** The day picked, as an ISO date, or null for the preseason projection. */
  readonly since: string | null;
  readonly today?: string;
  /**
   * The first day a projection is kept for this season, as the BFF reports it, or null while it
   * has not said (or none is kept). No earlier day can be pressed: the preseason line stands for
   * everything before it.
   */
  readonly earliestKept?: string | null;
  /** The preseason (null) or a day picked, which also switches the comparison on. */
  readonly onSinceChange?: (day: string | null) => void;
  /** The cross: the comparison switched off, the day kept for next time. */
  readonly onCleared?: () => void;
}

/** A day the arrows moved to, to be focused once the calendar is drawn with it. */
interface FocusAfterRender {
  readonly grid: HTMLElement;
  readonly day: string;
}

/**
 * The comparison, as one menu button: "Projection Change" in rest (Alexander, 2026-11-13),
 * "Change since 15 Oct" with a comparison on, so the pill keeps its noun in both states
 * (Alexander, 2026-11-16). The menu under it holds the two answers there are: the preseason, or,
 * after an "or", a day of the reader's own, picked in a calendar that is the menu itself. A cross
 * on the button switches the comparison off. Angular's `CompareMenuComponent`, whose doc comment
 * keeps the history of the design; the days' arithmetic is `compare-days.ts`, which both apps run.
 *
 * <p>Nothing is picked for the reader: opening the menu, or turning its months, changes nothing
 * until a day is pressed.
 *
 * <p>Only a day that can be compared with can be pressed: the days before the first on record,
 * and today itself, are drawn pale. Nothing says why in words, which asked the reader to think
 * about what is stored; the months stop where the days do.
 */
export function CompareMenu({
  on,
  since,
  today: todayInput,
  earliestKept = null,
  onSinceChange,
  onCleared,
}: CompareMenuProps) {
  const layout = usePlannerLayout();
  const host = useRef<HTMLElement>(null);
  const menu = useRef<PopoverHandle>(null);
  // Angular's `input(localToday())`: the default is read once, as the component is made.
  const [ownToday] = useState(localToday);
  const today = todayInput ?? ownToday;

  /** The latest day: yesterday, since today's projection is the one everything is compared with. */
  const latest = daysBefore(today, 1);

  /** No day to pick: the season has only just opened, or nothing is kept yet. */
  const noDayYet = earliestKept === null || earliestKept > latest;

  /** Whether the preseason is what the comparison is with. */
  const preseasonPicked = on && since === null;

  /** The day the comparison is with, or null: off, or the preseason. */
  const pickedDay = on ? since : null;

  /** Whether a projection is kept for a day: on or after the first kept, and before today. */
  const offered = (day: string): boolean =>
    earliestKept !== null && day >= earliestKept && day <= latest;

  /**
   * The month the menu opens on: the day picked, or the day kept from last time while it can
   * still be pressed, and otherwise the latest month with a day in it.
   */
  const homeMonth = monthOf(since !== null && (on || offered(since)) ? since : latest);

  /** The month on show. Turned with the arrows, and back at `homeMonth` on each opening. */
  const [month, setMonth] = useLinkedState([homeMonth], () => homeMonth);

  /** The first month to turn to: the first day on record, or the day picked if that is earlier. */
  const firstMonth = [earliestKept, pickedDay, latest]
    .filter((day): day is string => day !== null)
    .map(monthOf)
    .reduce((first, next) => (next < first ? next : first), monthOf(latest));

  const monthLabel = formatMonth(month);
  const hasEarlier = month > firstMonth;
  const hasLater = month < monthOf(latest);

  /** The month on show, as six weeks of days. */
  const weeks: readonly (CalendarDay | null)[][] = monthWeeks(month).map((week) =>
    week.map((iso) => {
      if (iso === null) {
        return null;
      }
      const [year, monthIndex, date] = iso.split('-').map(Number);
      const label = LONG_DAY.format(new Date(year, monthIndex - 1, date));
      return {
        iso,
        date,
        label: iso === today ? `${label}, today` : label,
        offered: offered(iso),
        picked: iso === pickedDay,
        today: iso === today,
      };
    }),
  );

  /** The day the arrows last moved to, while the menu is open. */
  const [cursor, setCursor] = useState<string | null>(null);

  /**
   * The calendar's one tab stop: where the arrows last went, else the day picked, else the latest
   * day of the month that can be pressed. Null in a month with none.
   */
  const pressable = weeks.flat().filter((day): day is CalendarDay => day !== null && day.offered);
  const tabStop =
    (
      pressable.find((day) => day.iso === cursor) ??
      pressable.find((day) => day.picked) ??
      pressable.at(-1)
    )?.iso ?? null;

  /**
   * What the button says after "Change since" while a comparison is on: the day, or the preseason.
   * Not how long ago as well (Alexander, 2026-11-16): the date already says it, and the pill read
   * as three things.
   */
  const value = since === null ? 'preseason' : formatDay(since);

  /**
   * The button's whole face on a phone with a comparison on: only "vs 15 Oct", so the button and
   * the two chips beside it fit on one line. Null where the sentence fits.
   */
  const short = shortFace(layout === 'phone' && on, since);

  /** Angular's `afterNextRender`: the day the arrows moved to takes the focus once it is drawn. */
  const [focusAfterRender, setFocusAfterRender] = useState<FocusAfterRender | null>(null);
  useLayoutEffect(() => {
    focusAfterRender?.grid
      .querySelector<HTMLElement>(`[data-day="${focusAfterRender.day}"]`)
      ?.focus();
  }, [focusAfterRender]);

  /** The button pressed, to open or to close: the calendar starts over from its home month. */
  const startOver = () => {
    setMonth(homeMonth);
    setCursor(null);
  };

  /** A day pressed, or the preseason (null): the comparison is with it, and the menu closes. */
  const pick = (day: string | null) => {
    menu.current?.close();
    onSinceChange?.(day);
  };

  /**
   * The cross. It leaves the page with the comparison, so focus goes to the button it sat on
   * rather than nowhere.
   */
  const clear = () => {
    onCleared?.();
    host.current?.querySelector<HTMLButtonElement>('.compare-btn')?.focus();
  };

  /** A month back or on, no further than the days there are. */
  const turn = (by: -1 | 1) => {
    if (by < 0 ? hasEarlier : hasLater) {
      setMonth(shiftMonth(month, by));
      setCursor(null);
    }
  };

  /**
   * The arrows walk the days, a day or a week at a time, Home and End reach the ends of the week
   * and Page Up and Page Down the same day a month away, as in any date grid. They stop at the
   * first and last day that can be pressed, turn the month when they cross its edge, and only
   * move: a day is picked with Enter or Space, since picking closes the menu and reloads the list.
   */
  const onDayKey = (event: KeyboardEvent<HTMLTableElement>) => {
    const from = (event.target as HTMLElement).dataset['day'];
    const earliest = earliestKept;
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
    const held = target > latest ? latest : target;
    const to = held < earliest ? earliest : held;
    const grid = event.currentTarget;
    setMonth(monthOf(to));
    setCursor(to);
    setFocusAfterRender({ grid, day: to });
  };

  let face: ReactNode;
  if (short !== null) {
    face = <span className={cx('compare-value')}>{short}</span>;
  } else if (!on) {
    face = <span className={cx('compare-value')}>Projection Change</span>;
  } else {
    face = (
      <>
        <span className={cx('compare-lead')}>Change since </span>
        <span className={cx('compare-value')}>{value}</span>
      </>
    );
  }

  return (
    <app-compare-menu ref={host} className={styles['host']}>
      {/* One pill: white in rest, navy with the day on it once a comparison is on, and then two
          buttons, as the player filter's pill is. The words open the menu; the cross switches
          the comparison off in one press. */}
      <span className={cx('compare')}>
        <Popover
          handle={menu}
          align="start"
          label="Projection change since"
          trigger={
            <button
              type="button"
              className={cx('compare-btn', on && 'compare-btn--on')}
              onClick={startOver}
            >
              {face}
              <Icon className={cx('chevron')} name="chevron-down" size={14} />
            </button>
          }
        >
          {/* The menu holds the two answers to "change since when": the preseason, or a day
              pressed in the calendar, with an "or" between them. No title: the pill that opened
              it already says what it is for. The days are one tab stop, walked with the arrows;
              the month's two arrows turn it without picking anything. */}
          <div className={cx('menu')}>
            <button
              type="button"
              className={cx('preseason')}
              aria-pressed={preseasonPicked}
              data-popover-initial-focus={preseasonPicked ? '' : undefined}
              onClick={() => pick(null)}
            >
              Preseason
            </button>
            {!noDayYet && (
              <>
                <p className={cx('or')} aria-hidden="true">
                  or
                </p>
                <div className={cx('month')}>
                  {/* At the first and last month the arrow stays in the tab order and only stops
                      answering: a button disabled under the finger that pressed it drops focus
                      out of the menu. */}
                  <button
                    type="button"
                    className={cx('month-turn')}
                    aria-label="Previous month"
                    aria-disabled={hasEarlier ? undefined : 'true'}
                    onClick={() => turn(-1)}
                  >
                    <Icon name="chevron-left" size={16} />
                  </button>
                  <p id="compare-menu-month" className={cx('month-name')} aria-live="polite">
                    {monthLabel}
                  </p>
                  <button
                    type="button"
                    className={cx('month-turn')}
                    aria-label="Next month"
                    aria-disabled={hasLater ? undefined : 'true'}
                    onClick={() => turn(1)}
                  >
                    <Icon name="chevron-right" size={16} />
                  </button>
                </div>
                <table
                  className={cx('days')}
                  aria-labelledby="compare-menu-month"
                  onKeyDown={onDayKey}
                >
                  <thead>
                    <tr>
                      {WEEKDAYS.map((weekday) => (
                        <th key={weekday.name} scope="col" abbr={weekday.name}>
                          {weekday.short}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {/* By place, as Angular's `track $index`: a month turned redraws the same
                        cells, the focused one included. */}
                    {weeks.map((week, row) => (
                      <tr key={row}>
                        {week.map((day, column) => (
                          <td key={column}>
                            {day && (
                              <button
                                type="button"
                                className={cx(
                                  'day',
                                  day.picked && 'day--picked',
                                  day.today && 'day--today',
                                )}
                                disabled={!day.offered}
                                aria-pressed={day.offered ? day.picked : undefined}
                                aria-current={day.today ? 'date' : undefined}
                                aria-label={day.label}
                                data-day={day.iso}
                                tabIndex={day.iso === tabStop ? 0 : -1}
                                data-popover-initial-focus={day.picked ? '' : undefined}
                                onClick={() => pick(day.iso)}
                              >
                                {day.date}
                              </button>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </Popover>
        {on && (
          <Tooltip text="Stop comparing">
            <button
              type="button"
              className={cx('compare-clear')}
              aria-label="Stop comparing"
              onClick={clear}
            >
              <Icon name="close" size={14} />
            </button>
          </Tooltip>
        )}
      </span>
    </app-compare-menu>
  );
}

/** The phone's face for the button, with a comparison on: "vs 15 Oct", or "vs preseason". */
function shortFace(phoneAndOn: boolean, since: string | null): string | null {
  if (!phoneAndOn) {
    return null;
  }
  return since === null ? 'vs preseason' : `vs ${formatDay(since)}`;
}
