import { DecimalPipe, formatNumber } from '@angular/common';
import { describe, expect, it } from 'vitest';
import { decimalNumber } from './decimal-number';

/** `decimalNumber` is Angular's `number` pipe in `en-US`; this holds it to the pipe itself. */
describe('decimalNumber', () => {
  const pipe = new DecimalPipe('en-US');

  const values = [
    0,
    -0,
    1,
    -1,
    0.5,
    1.005,
    2.675,
    0.125,
    0.0049,
    0.005,
    0.0051,
    9.995,
    99.995,
    999.9995,
    1234.5,
    -1234.5,
    1234567.891,
    0.1 + 0.2,
    1 / 3,
    -1 / 3,
    2 / 3,
    272,
    1107.5,
    18.25,
    -0.001,
    -0.004,
    -0.005,
    1e21,
    1.5e-7,
    123456789012345678901234,
    0.000001,
    3.14159265,
    42.0,
    Infinity,
    -Infinity,
  ];
  const digitsInfos = [
    undefined,
    '1.0-0',
    '1.0-2',
    '1.1-1',
    '1.2-2',
    '1.3-3',
    '1.0-3',
    '2.1-4',
    '1.2',
    '.0-1',
    '1.',
  ];

  for (const digitsInfo of digitsInfos) {
    it(`writes what Angular writes with ${digitsInfo ?? 'no digits info'}`, () => {
      for (const value of values) {
        expect(decimalNumber(value, digitsInfo), `${value}`).toBe(
          formatNumber(value, 'en-US', digitsInfo),
        );
        expect(decimalNumber(value, digitsInfo), `${value}`).toBe(
          pipe.transform(value, digitsInfo),
        );
      }
    });
  }

  it('writes nothing where the pipe writes nothing', () => {
    expect(decimalNumber(null, '1.0-2')).toBe(pipe.transform(null, '1.0-2'));
    expect(decimalNumber(undefined, '1.0-2')).toBe(pipe.transform(undefined, '1.0-2'));
    expect(decimalNumber(NaN, '1.0-2')).toBe(pipe.transform(NaN, '1.0-2'));
  });

  it('refuses a digits info Angular refuses', () => {
    expect(() => decimalNumber(1, 'x')).toThrow();
    expect(() => pipe.transform(1, 'x')).toThrow();
  });
});
