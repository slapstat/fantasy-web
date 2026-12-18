/**
 * The one instant every fixture and every run is pinned to.
 *
 * 22:00 on Tuesday 15 December 2026 in New York, which is already the 16th in UTC. The runs use
 * the America/New_York time zone (playwright.mock.config.ts), so a page that reads a date in the
 * wrong zone (UTC where the browser's was meant, or the other way round) shows another day and
 * fails the comparison, which a run in UTC at noon would never catch. Mid-season, so the
 * in-season pages (planner, Start/Bench, Player Scout, Role Changes) have a schedule to draw.
 */
export const FIXED_NOW = new Date('2026-12-16T03:00:00.000Z');

/** The browser's time zone in every run. */
export const TIME_ZONE = 'America/New_York';

/** The NHL night the fixed instant falls in, as the app counts it (the reader's own date). */
export const TODAY = '2026-12-15';

/** The season in the BFF's own spelling, and its start year. */
export const SEASON = '20262027';
export const SEASON_START_YEAR = 2026;

/** `days` after (or before, if negative) an ISO date (`YYYY-MM-DD`), as an ISO date. */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** An instant `hours` before the fixed one, as the ISO string the BFF sends. */
export function hoursAgo(hours: number): string {
  return new Date(FIXED_NOW.getTime() - hours * 3_600_000).toISOString();
}

/** Every ISO date from `start` to `end`, both included. */
export function datesBetween(start: string, end: string): string[] {
  const dates: string[] = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}
