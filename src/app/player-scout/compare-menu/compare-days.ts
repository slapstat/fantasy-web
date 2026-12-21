import { ScoutSince } from '../../api/models/scout-since';

// The compare menu's days, framework-free so React's port of the menu and the page reads the same
// code (docs/REACT-MIGRATION.md): moved here from compare-menu.ts as they were, which re-exports
// them.

/** Today as an ISO date in the reader's own clock, the way a date input writes one. */
export function localToday(): string {
  const now = new Date();
  return isoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

/** `days` before an ISO date, as an ISO date. A negative count is that many days after. */
export function daysBefore(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const then = new Date(year, month - 1, date - days);
  return isoDate(then.getFullYear(), then.getMonth(), then.getDate());
}

/** Whole days from one ISO date to a later one. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

function isoDate(year: number, monthIndex: number, date: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
export const LONG_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

/** The calendar's columns, Monday first: the week a fantasy matchup runs. */
export const WEEKDAYS = [
  { short: 'Mo', name: 'Monday' },
  { short: 'Tu', name: 'Tuesday' },
  { short: 'We', name: 'Wednesday' },
  { short: 'Th', name: 'Thursday' },
  { short: 'Fr', name: 'Friday' },
  { short: 'Sa', name: 'Saturday' },
  { short: 'Su', name: 'Sunday' },
] as const;

/** An ISO date as the page writes one: "7 Oct". */
export function formatDay(day: string | null | undefined): string {
  if (!day) {
    return '';
  }
  const [year, month, date] = day.split('-').map(Number);
  return DAY.format(new Date(year, month - 1, date));
}

/** The month an ISO date falls in, as `YYYY-MM`. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** A `YYYY-MM` month `by` months on (or back), as `YYYY-MM`. */
export function shiftMonth(month: string, by: number): string {
  const [year, index] = month.split('-').map(Number);
  const then = new Date(year, index - 1 + by, 1);
  return monthOf(isoDate(then.getFullYear(), then.getMonth(), 1));
}

/** A `YYYY-MM` month as the calendar heads it: "November 2026". */
export function formatMonth(month: string): string {
  const [year, index] = month.split('-').map(Number);
  return MONTH.format(new Date(year, index - 1, 1));
}

/**
 * A month as the calendar lays it out: six weeks of seven, Monday first, each place the ISO day
 * that falls there or null outside the month. Always six, so the menu keeps its height from one
 * month to the next.
 */
export function monthWeeks(month: string): (string | null)[][] {
  const [year, index] = month.split('-').map(Number);
  const lead = (new Date(year, index - 1, 1).getDay() + 6) % 7;
  const length = new Date(year, index, 0).getDate();
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const date = week * 7 + weekday - lead + 1;
      return date >= 1 && date <= length ? isoDate(year, index - 1, date) : null;
    }),
  );
}

/** The day of `month` with the same date as `day`, or the month's last where it has no such day. */
export function sameDayOf(month: string, day: string): string {
  const [year, index] = month.split('-').map(Number);
  const length = new Date(year, index, 0).getDate();
  return isoDate(year, index - 1, Math.min(Number(day.slice(8)), length));
}

/**
 * The line under the control when the day on the button is not the day in the columns: nothing
 * to compare with at all, or a nearer day answered than the one asked for. The calendar offers no
 * day before the first kept, so the second is only a gap in the kept days (a night the snapshot
 * never ran), but it is a gap the reader cannot see, so the line stays.
 */
export function sinceCaption(answer: ScoutSince | null): string {
  if (!answer) {
    return '';
  }
  if (answer.kind === 'NONE') {
    return 'No earlier projection to compare with yet.';
  }
  if (
    answer.kind === 'SNAPSHOT' &&
    answer.resolved &&
    answer.requested &&
    answer.resolved !== answer.requested
  ) {
    return `Compared with ${formatDay(answer.resolved)}, the nearest day kept.`;
  }
  return '';
}

/** One day of the calendar. */
export interface CalendarDay {
  readonly iso: string;
  /** The day of the month, as the cell shows it. */
  readonly date: number;
  /** What a screen reader calls the cell: "15 October", with "today" on today's. */
  readonly label: string;
  /** Whether there is a projection to compare with for the day. */
  readonly offered: boolean;
  readonly picked: boolean;
  readonly today: boolean;
}
