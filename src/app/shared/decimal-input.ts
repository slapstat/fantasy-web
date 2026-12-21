/**
 * The fields that hold a decimal number are plain text fields, not `<input type="number">`.
 *
 * Chromium writes and reads a number input in the machine's own locale and ignores the document's
 * `lang`, so on a Swedish computer a stat weight of 4.5 shows as `4,5` while the table right
 * beside it prints `4.5`. The app writes a decimal point everywhere, and a text field is the only
 * field whose text is ours to write. Typing a comma still works, because a keyboard may well put
 * it under the thumb.
 *
 * The cost of leaving `type="number"` behind is that the browser no longer parses the field or
 * steps it with the arrow keys, so both live here.
 */

/** The field's text as a number, a typed comma read as the point; NaN while it is none. */
function textAsNumber(raw: string): number {
  const text = raw.trim().replace(',', '.');
  return text === '' ? NaN : Number(text);
}

/**
 * What the field holds, with a typed comma read as the decimal point it stands in for. An empty or
 * half-typed field reads as zero, which is what a number input reported for it: for a field that
 * keeps its own text while it is typed in, as the table's stat cells do.
 */
export function parseDecimalInput(raw: string): number {
  const value = textAsNumber(raw);
  return Number.isFinite(value) ? value : 0;
}

/**
 * What a field holds, or null while what is typed is no number yet: empty, a first "-" or ".",
 * or a minus with only zeros after it ("-0", "-0."), a negative number on its way. A number
 * field (`type="number"`) reports such text as an empty value, which reads the same.
 *
 * A field whose `[value]` is bound to what it sets writes nothing for null. Read as 0, the
 * binding wrote the 0 back over the text before the next key: "-2" typed over -1 ended at 2, and
 * "-" typed over a league size of 12 showed 2.
 */
export function typedNumber(raw: string): number | null {
  const value = textAsNumber(raw);
  return Number.isFinite(value) && !Object.is(value, -0) ? value : null;
}

/** How many decimals a step of this size can land on: 0.01 steps to two, 1 steps to none. */
function decimalsIn(step: number): number {
  const [, fraction = ''] = step.toString().split('.');
  return fraction.length;
}

/**
 * The value an arrow key steps the field to, or null for any other key. Up and down move by the
 * smallest amount the field can show, the way they did while the browser owned the stepping.
 */
export function steppedDecimalInput(raw: string, key: string, step: number): number | null {
  if (key !== 'ArrowUp' && key !== 'ArrowDown') {
    return null;
  }
  const stepped = parseDecimalInput(raw) + (key === 'ArrowUp' ? step : -step);
  // Rounded back to the step's own precision: 4.5 + 0.01 is 4.510000000000001 in binary floating
  // point, and the field would print every digit of it.
  return Number(stepped.toFixed(decimalsIn(step)));
}
