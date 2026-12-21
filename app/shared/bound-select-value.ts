import { type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * Angular's `[value]="x"` on a `<select>` whose options are drawn by a `@for` inside it, which
 * neither React's controlled `value` nor `useBoundValue` is. Angular writes the select's `value`
 * property before the loop has drawn a single option, so on its first pass the value matches
 * nothing, and the options then inserted leave the browser on the first of them: a filter drawn
 * afresh while its value is `EDM` shows "All teams". After that it writes the property only when
 * `x` changes, as `useBoundValue` does. Give the ref to an uncontrolled `<select>`.
 */
export function useBoundSelectValue(value: string): RefObject<HTMLSelectElement | null> {
  const select = useRef<HTMLSelectElement>(null);
  // What was written last; the value the select was first drawn with is never written.
  const written = useRef(value);
  useLayoutEffect(() => {
    if (select.current && written.current !== value) {
      written.current = value;
      select.current.value = value;
    }
  }, [value]);
  return select;
}
