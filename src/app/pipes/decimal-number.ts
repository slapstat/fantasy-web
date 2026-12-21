/**
 * Angular's `number` pipe (`DecimalPipe`) in `en-US`, the locale the app formats in (no
 * `LOCALE_ID` is provided), free of any framework, so React's tables write a figure character for
 * character as Angular's templates do: `decimalNumber(1234.5, '1.2-2')` is `1,234.50`.
 *
 * Angular rounds the number's decimal digits as `String(number)` writes them, half up, which
 * `toFixed` does not (`1.005` to two decimals is `1.01` here, `1.00` there), and writes a negative
 * number that rounds to nothing without its sign, which `Intl.NumberFormat` does not (`-0.04` to
 * one decimal is `0.0` here, `-0.0` there). So this is Angular's own algorithm (`formatNumberToLocaleString`,
 * `parseNumber` and `roundNumber` in `@angular/common`), cut down to the decimal pattern of
 * `en-US` (`#,##0.###`); `decimal-number.spec.ts` holds it to Angular's `formatNumber`.
 */

/** `{minIntegerDigits}.{minFractionDigits}-{maxFractionDigits}`, as Angular's pipe takes it. */
const NUMBER_FORMAT_REGEXP = /^(\d+)?\.((\d+)(-(\d+))?)?$/;
const MAX_DIGITS = 22;
const MAX_ALLOWED_DIGITS = 100;

/** `en-US`'s decimal pattern, `#,##0.###`, as Angular's `parseNumberFormat` reads it. */
const EN_US_DECIMAL = { minInt: 1, minFrac: 0, maxFrac: 3, gSize: 3, lgSize: 3 } as const;

interface ParsedNumber {
  digits: number[];
  exponent: number;
  integerLen: number;
}

/**
 * The text Angular's `{{ value | number: digitsInfo }}` writes; null where the pipe writes
 * nothing (null, undefined, NaN).
 */
export function decimalNumber(
  value: number | null | undefined,
  digitsInfo?: string,
): string | null {
  if (value == null || Number.isNaN(value)) {
    return null;
  }
  return formatEnUsNumber(value, digitsInfo);
}

function formatEnUsNumber(value: number, digitsInfo: string | undefined): string {
  let formattedText: string;
  let isZero = false;
  if (!isFinite(value)) {
    formattedText = '∞';
  } else {
    const parsedNumber = parseNumber(value);
    let minInt: number = EN_US_DECIMAL.minInt;
    let minFraction: number = EN_US_DECIMAL.minFrac;
    let maxFraction: number = EN_US_DECIMAL.maxFrac;
    if (digitsInfo) {
      const parts = NUMBER_FORMAT_REGEXP.exec(digitsInfo);
      if (parts === null) {
        throw new Error(`${digitsInfo} is not a valid digit info`);
      }
      const minIntPart = parts[1];
      const minFractionPart = parts[3];
      const maxFractionPart = parts[5];
      if (minIntPart != null) {
        minInt = parseIntAutoRadix(minIntPart);
      }
      if (minFractionPart != null) {
        minFraction = parseIntAutoRadix(minFractionPart);
      }
      if (maxFractionPart != null) {
        maxFraction = parseIntAutoRadix(maxFractionPart);
      } else if (minFractionPart != null && minFraction > maxFraction) {
        maxFraction = minFraction;
      }
      if (
        minInt > MAX_ALLOWED_DIGITS ||
        minFraction > MAX_ALLOWED_DIGITS ||
        maxFraction > MAX_ALLOWED_DIGITS
      ) {
        throw new Error(`${digitsInfo} is not a valid digit info.`);
      }
    }
    roundNumber(parsedNumber, minFraction, maxFraction);
    let digits = parsedNumber.digits;
    let integerLen = parsedNumber.integerLen;
    const exponent = parsedNumber.exponent;
    let decimals: number[] = [];
    isZero = digits.every((digit) => !digit);
    for (; integerLen < minInt; integerLen++) {
      digits.unshift(0);
    }
    for (; integerLen < 0; integerLen++) {
      digits.unshift(0);
    }
    if (integerLen > 0) {
      decimals = digits.splice(integerLen, digits.length);
    } else {
      decimals = digits;
      digits = [0];
    }
    const groups: string[] = [];
    if (digits.length >= EN_US_DECIMAL.lgSize) {
      groups.unshift(digits.splice(-EN_US_DECIMAL.lgSize, digits.length).join(''));
    }
    while (digits.length > EN_US_DECIMAL.gSize) {
      groups.unshift(digits.splice(-EN_US_DECIMAL.gSize, digits.length).join(''));
    }
    if (digits.length) {
      groups.unshift(digits.join(''));
    }
    formattedText = groups.join(',');
    if (decimals.length) {
      formattedText += '.' + decimals.join('');
    }
    if (exponent) {
      formattedText += 'E+' + exponent;
    }
  }
  return value < 0 && !isZero ? '-' + formattedText : formattedText;
}

function parseNumber(num: number): ParsedNumber {
  let numStr = Math.abs(num) + '';
  let exponent = 0;
  let digits: number[];
  let integerLen: number;
  let i: number;
  let j: number;
  let zeros: number;
  if ((integerLen = numStr.indexOf('.')) > -1) {
    numStr = numStr.replace('.', '');
  }
  if ((i = numStr.search(/e/i)) > 0) {
    if (integerLen < 0) {
      integerLen = i;
    }
    integerLen += +numStr.slice(i + 1);
    numStr = numStr.substring(0, i);
  } else if (integerLen < 0) {
    integerLen = numStr.length;
  }
  for (i = 0; numStr.charAt(i) === '0'; i++) {
    // Leading zeros.
  }
  if (i === (zeros = numStr.length)) {
    digits = [0];
    integerLen = 1;
  } else {
    zeros--;
    while (numStr.charAt(zeros) === '0') {
      zeros--;
    }
    integerLen -= i;
    digits = [];
    for (j = 0; i <= zeros; i++, j++) {
      digits[j] = Number(numStr.charAt(i));
    }
  }
  if (integerLen > MAX_DIGITS) {
    digits = digits.splice(0, MAX_DIGITS - 1);
    exponent = integerLen - 1;
    integerLen = 1;
  }
  return { digits, exponent, integerLen };
}

function roundNumber(parsedNumber: ParsedNumber, minFrac: number, maxFrac: number): void {
  if (minFrac > maxFrac) {
    throw new Error(
      `The minimum number of digits after fraction (${minFrac}) is higher than the maximum (${maxFrac}).`,
    );
  }
  const digits = parsedNumber.digits;
  let fractionLen = digits.length - parsedNumber.integerLen;
  const fractionSize = Math.min(Math.max(minFrac, fractionLen), maxFrac);
  let roundAt = fractionSize + parsedNumber.integerLen;
  const digit = digits[roundAt];
  if (roundAt > 0) {
    digits.splice(Math.max(parsedNumber.integerLen, roundAt));
    for (let j = roundAt; j < digits.length; j++) {
      digits[j] = 0;
    }
  } else {
    fractionLen = Math.max(0, fractionLen);
    parsedNumber.integerLen = 1;
    roundAt = fractionSize + 1;
    digits.length = Math.max(1, roundAt);
    digits[0] = 0;
    for (let i = 1; i < roundAt; i++) {
      digits[i] = 0;
    }
  }
  if (digit >= 5) {
    if (roundAt - 1 < 0) {
      for (let k = 0; k > roundAt; k--) {
        digits.unshift(0);
        parsedNumber.integerLen++;
      }
      digits.unshift(1);
      parsedNumber.integerLen++;
    } else {
      digits[roundAt - 1]++;
    }
  }
  for (; fractionLen < Math.max(0, fractionSize); fractionLen++) {
    digits.push(0);
  }
  let dropTrailingZeros = fractionSize !== 0;
  const minLen = minFrac + parsedNumber.integerLen;
  const carry = digits.reduceRight((carried, d, index, all) => {
    d = d + carried;
    all[index] = d < 10 ? d : d - 10;
    if (dropTrailingZeros) {
      if (all[index] === 0 && index >= minLen) {
        all.pop();
      } else {
        dropTrailingZeros = false;
      }
    }
    return d >= 10 ? 1 : 0;
  }, 0);
  if (carry) {
    digits.unshift(carry);
    parsedNumber.integerLen++;
  }
}

function parseIntAutoRadix(text: string): number {
  const result = parseInt(text);
  if (isNaN(result)) {
    throw new Error('Invalid integer literal when parsing ' + text);
  }
  return result;
}
