import { useLayoutEffect } from 'react';
import { attachPinnedTableHeader } from '../../../src/app/shared/pinned-table-header/pinned-table-header';

/**
 * Angular's `appPinnedTableHeader`: keeps a wide table's `<thead>` against the top of the window
 * while the page scrolls past it (`attachPinnedTableHeader` says how and why; both apps run it).
 *
 * `wrapper` is the table's scroll container. Hold it in state from a ref callback
 * (`ref={setWrapper}`), so the pin starts once the element is drawn and stops when it goes, as the
 * directive lives and dies with its element; `useTableScroll` takes the same element. The element
 * gets the `appPinnedTableHeader` attribute Angular's template writes, which is what `styles.css`
 * hangs the scroll timeline on, before the pin reads a thing.
 */
export function usePinnedTableHeader(wrapper: HTMLElement | null): void {
  useLayoutEffect(() => {
    if (!wrapper) {
      return undefined;
    }
    wrapper.setAttribute('appPinnedTableHeader', '');
    return attachPinnedTableHeader(wrapper);
  }, [wrapper]);
}
