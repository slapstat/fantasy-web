import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';
import { attachPinnedTableHeader } from './pinned-table-header';

/**
 * Keeps a wide table's `<thead>` against the top of the window while the page scrolls past it:
 * `attachPinnedTableHeader` (`pinned-table-header.ts`) says how and why, and React's
 * `usePinnedTableHeader` runs the same code.
 */
@Directive({
  selector: '[appPinnedTableHeader]',
})
export class PinnedTableHeaderDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const detach = attachPinnedTableHeader(this.host.nativeElement);
      this.destroyRef.onDestroy(detach);
    });
  }
}
