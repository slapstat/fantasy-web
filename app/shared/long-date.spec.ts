import { describe, expect, it } from 'vitest';
import { longDate } from './long-date';

// What Angular's `{{ value | date: 'longDate' }}` prints for the same value, in `en-US`.
describe('longDate', () => {
  it('writes a timestamp as the day it falls on where the reader is', () => {
    const value = '2027-03-01T12:00:00Z';

    expect(longDate(value)).toBe(
      new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(new Date(value)),
    );
    expect(longDate(value)).toMatch(/^(February 28|March 1|March 2), 2027$/);
  });

  // `new Date('2027-03-01')` is midnight UTC, the day before anywhere west of Greenwich.
  it('writes a date alone as that very day', () => {
    expect(longDate('2027-03-01')).toBe('March 1, 2027');
    expect(longDate('2026-12-31')).toBe('December 31, 2026');
  });
});
