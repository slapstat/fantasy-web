import { typedNumber } from './decimal-input';

/**
 * The number boxes that take a whole number between two ends (`<input type="number">` with a
 * `min` and a `max`): a league's size, its goalie minimum, a roster slot, a column's decimals.
 *
 * Each box's `[value]` is bound to what it sets, so a number set while it is still being typed is
 * written over the text before the next key whenever it differs from what was held. Rounded and
 * held to the range as it was typed, the "1" of 14 in a box from 2 to 30 was set as 2 and shown as
 * "2", and the "4" that followed made it 24. So a box sets as it is typed only what it can keep as
 * typed, a whole number in range, and leaves anything else in the box until it is left, when the
 * number is rounded and held to the range.
 */

/** The whole numbers a box takes, from `min` to `max`. */
export interface WholeRange {
  readonly min: number;
  readonly max: number;
}

/**
 * What a box sets as it is typed: a whole number in range, or null for anything else (no number
 * yet, a fraction, or a number past either end), which stays in the box as typed until it is left.
 * The arrow keys step a box to a whole number in range, so a step is set at once.
 */
export function typedWhole(raw: string, range: WholeRange): number | null {
  const value = typedNumber(raw);
  return value !== null && Number.isInteger(value) && value >= range.min && value <= range.max
    ? value
    : null;
}

/**
 * What a box settles on when it is left, by a blur or by the Enter that closes the menu it sits
 * in: its number rounded and held to the range, written into the box, and returned to be set.
 * Text that is no number sets nothing, and the box shows `current`, what it holds, again.
 */
export function settleWholeField(
  field: HTMLInputElement,
  range: WholeRange,
  current: number,
): number | null {
  const text = field.value.trim();
  const value = text === '' ? NaN : Number(text);
  // `Math.max` reads -0 as below 0, so a "-0" left in a box from 0 settles on 0, not on -0.
  const settled = Number.isFinite(value)
    ? Math.min(range.max, Math.max(range.min, Math.round(value)))
    : null;
  field.value = String(settled ?? current);
  return settled;
}
