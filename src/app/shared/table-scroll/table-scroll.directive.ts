import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { attachTableScroll } from './table-scroll';

/**
 * Puts a wide table's sideways scroll where it can be reached, and says that there is more of it:
 * `attachTableScroll` (`table-scroll.ts`) says how and why, and React's `useTableScroll` runs the
 * same code. The host is the scroll container. Its parent has to be the `.table-scroll` shell,
 * which is the box the fade is positioned against and must be the table's own box, nothing wider.
 */
@Directive({
  selector: '[appTableScroll]',
})
export class TableScrollDirective {
  /** Names the scrollable region for a screen reader. The table's own heading, verbatim. */
  readonly regionLabel = input.required<string>({ alias: 'appTableScroll' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const detach = attachTableScroll(this.host.nativeElement, () => this.regionLabel());
      this.destroyRef.onDestroy(detach);
    });
  }
}
