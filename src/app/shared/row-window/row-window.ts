import {
  afterEveryRender,
  afterNextRender,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Signal,
  signal,
} from '@angular/core';
import {
  ColumnFloors,
  ESTIMATED_ROW_PX,
  INITIAL_ROWS,
  isNewRowHeight,
  measureDrawnRows,
  rowRangeAround,
} from './row-window-geometry';

export interface RowWindow<T> {
  /** The rows to draw, a slice of the whole list. */
  readonly rows: Signal<readonly T[]>;
  /** Index in the whole list of the first drawn row. */
  readonly start: Signal<number>;
  /** Height in px standing in for the rows above the slice. */
  readonly before: Signal<number>;
  /** Height in px standing in for the rows below it. */
  readonly after: Signal<number>;
}

/**
 * Draws only the rows of a long, page-scrolled table that are on or near the screen.
 *
 * A table is laid out whole: every row added to it makes the browser measure all of them again,
 * so 1600 rows of a dozen or more cells held the page still for 1.5 s on a laptop and some 9 s on
 * a phone-speed CPU, and adding them a batch at a time only paid that bill once per batch. Kept to
 * the rows in view, the table is the same size whatever the list is.
 *
 * The rows scrolled past are stood in for by two spacers, one above the drawn rows and one below,
 * each its own `<tbody>` so the drawn rows keep their stripes. The table keeps its full height, so
 * the page's scrollbar, the pinned header and the sideways scroll bar all see the table they
 * always did. The window is read off the drawn rows' own `<tbody>` (`body`) against the window's
 * viewport, since these tables scroll the page, not a box of their own.
 *
 * Columns size to the rows that are drawn, and names differ in length, so each header cell keeps
 * the widest it has been as a floor: a column may widen once when a longer name scrolls in, but
 * does not jump back and forth as rows come and go. Must be called in an injection context.
 */
export function rowWindow<T>(
  list: Signal<readonly T[]>,
  body: Signal<ElementRef<HTMLElement> | undefined>,
): RowWindow<T> {
  const destroyRef = inject(DestroyRef);
  const rowHeight = signal(ESTIMATED_ROW_PX);
  const range = signal({ start: 0, end: INITIAL_ROWS });

  const start = computed(() => Math.min(range().start, list().length));
  const end = computed(() => Math.min(Math.max(range().end, start()), list().length));
  const rows = computed(() => list().slice(start(), end()));
  const before = computed(() => start() * rowHeight());
  const after = computed(() => (list().length - end()) * rowHeight());

  const place = (): void => {
    const element = body()?.nativeElement;
    if (!element) {
      return;
    }
    // Where row 0 would sit: the drawn rows' top, less the spacer standing in above them.
    const top = element.getBoundingClientRect().top - before();
    const next = rowRangeAround(top, rowHeight(), window.innerHeight);
    const current = range();
    if (next.start !== current.start || next.end !== current.end) {
      range.set(next);
    }
  };

  let frame = 0;
  const schedule = (): void => {
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    }
  };

  const floors = new ColumnFloors();
  afterEveryRender({
    // Reads only: how tall the drawn rows are, and how wide each column came out.
    earlyRead: () => measureDrawnRows(body()?.nativeElement),
    write: ({ measured, cells, widths }) => {
      if (cells) {
        floors.hold(cells, widths);
      }
      if (isNewRowHeight(measured, rowHeight())) {
        rowHeight.set(measured);
      }
      // The list may have grown or shrunk under the window (a step, a filter), or the rows turned
      // out another height than assumed: either can leave the window short of the screen.
      schedule();
    },
  });

  afterNextRender(() => {
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    destroyRef.onDestroy(() => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    });
  });

  return { rows, start, before, after };
}
