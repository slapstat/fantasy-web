/**
 * Angular's `date: 'longDate'` in the app's locale (`en-US`, the default LOCALE_ID) and the
 * browser's time zone: "March 1, 2027". A date alone (`2027-03-01`) is that day where the reader
 * is, as Angular's DatePipe reads it, not midnight UTC, which `new Date` would make of it and
 * which west of Greenwich is the day before.
 */
export function longDate(value: string): string {
  const day = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(date);
}
