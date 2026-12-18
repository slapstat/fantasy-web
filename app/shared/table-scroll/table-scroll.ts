import { useLayoutEffect, useRef } from 'react';
import { attachTableScroll } from '../../../src/app/shared/table-scroll/table-scroll';

/**
 * Angular's `appTableScroll="…"`: puts a wide table's sideways scroll where it can be reached, and
 * says that there is more of it (`attachTableScroll` says how and why; both apps run it).
 *
 * `scroller` is the table's scroll container, whose parent is the `.table-scroll` shell. Hold it in
 * state from a ref callback (`ref={setScroller}`), so the aids start once the element is drawn and
 * stop when it goes, as the directive lives and dies with its element; `usePinnedTableHeader`
 * takes the same element. `regionLabel` names the region for a screen reader, the table's own
 * heading verbatim; the element carries it as Angular's template writes it (`apptablescroll`).
 */
export function useTableScroll(scroller: HTMLElement | null, regionLabel: string): void {
  const label = useRef(regionLabel);
  useLayoutEffect(() => {
    label.current = regionLabel;
    scroller?.setAttribute('appTableScroll', regionLabel);
  }, [scroller, regionLabel]);

  useLayoutEffect(() => {
    if (!scroller) {
      return undefined;
    }
    return attachTableScroll(scroller, () => label.current);
  }, [scroller]);
}
