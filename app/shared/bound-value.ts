import { type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * Angular's `[value]="x"` on a field the reader types into, which React's controlled `value` is
 * not: Angular writes the field's `value` property only when `x` changes, and leaves alone what
 * was typed while `x` stays the same. So a number box whose handler clamps what was typed keeps
 * `100` when the clamp comes out at the 84 it already held, and shows the 84 when the clamp moves
 * it; a controlled input would write the 84 back on every render.
 *
 * Give the returned ref to an uncontrolled field (no `value` or `defaultValue`) and read what is
 * typed from its `onChange`, as Angular's `(input)` does.
 */
export function useBoundValue<E extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
  value: string | number | null | undefined,
): RefObject<E | null> {
  const field = useRef<E>(null);
  useLayoutEffect(() => {
    if (field.current) {
      // Angular sets the property as given: null writes an empty field, a number its digits.
      field.current.value = value == null ? '' : String(value);
    }
  }, [value]);
  return field;
}
