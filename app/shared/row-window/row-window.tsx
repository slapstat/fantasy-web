import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ColumnFloors,
  ESTIMATED_ROW_PX,
  INITIAL_ROWS,
  isNewRowHeight,
  measureDrawnRows,
  type RowRange,
  rowRangeAround,
} from '../../../src/app/shared/row-window/row-window-geometry';

export interface RowWindow<T> {
  /** The rows to draw, a slice of the whole list. */
  readonly rows: readonly T[];
  /** Index in the whole list of the first drawn row. */
  readonly start: number;
  /** Height in px standing in for the rows above the slice. */
  readonly before: number;
  /** Height in px standing in for the rows below it. */
  readonly after: number;
}

/**
 * Draws only the rows of a long, page-scrolled table that are on or near the screen: Angular's
 * `rowWindow` (`src/app/shared/row-window/row-window.ts`, whose comment says why), on the same
 * arithmetic (`row-window-geometry.ts`).
 *
 * The rows scrolled past are stood in for by two `RowSpacer`s, one above the drawn rows and one
 * below, each its own `<tbody>` so the drawn rows keep their stripes. The window is read off the
 * drawn rows' own `<tbody>` (`body`) against the window's viewport, since these tables scroll the
 * page, not a box of their own. Each header cell of that table keeps the widest it has been as a
 * floor (`min-width`), so a column does not jump back and forth as rows come and go.
 *
 * Measured after every render of the component that calls it, where Angular's measures after
 * every render of the app: give it the table's own component.
 */
export function useRowWindow<T>(
  list: readonly T[],
  body: RefObject<HTMLElement | null>,
): RowWindow<T> {
  const [rowHeight, setRowHeight] = useState(ESTIMATED_ROW_PX);
  const [range, setRange] = useState<RowRange>({ start: 0, end: INITIAL_ROWS });

  const start = Math.min(range.start, list.length);
  const end = Math.min(Math.max(range.end, start), list.length);
  const rows = useMemo(() => list.slice(start, end), [list, start, end]);
  const before = start * rowHeight;
  const after = (list.length - end) * rowHeight;

  // What the last render drew, for the frame that places the window from it.
  const drawn = useRef({ before, rowHeight });
  useLayoutEffect(() => {
    drawn.current = { before, rowHeight };
  });

  const frame = useRef(0);
  const [schedule] = useState(() => {
    const place = (): void => {
      const element = body.current;
      if (!element) {
        return;
      }
      // Where row 0 would sit: the drawn rows' top, less the spacer standing in above them.
      const top = element.getBoundingClientRect().top - drawn.current.before;
      const next = rowRangeAround(top, drawn.current.rowHeight, window.innerHeight);
      setRange((current) =>
        next.start !== current.start || next.end !== current.end ? next : current,
      );
    };
    return (): void => {
      if (!frame.current) {
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          place();
        });
      }
    };
  });

  const [floors] = useState(() => new ColumnFloors());
  // After every render, as Angular's `afterEveryRender`: how tall the drawn rows are, and how wide
  // each column came out. A height is set only when it differs, so this settles after one pass.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- every render, by design
  useLayoutEffect(() => {
    const { measured, cells, widths } = measureDrawnRows(body.current);
    if (cells) {
      floors.hold(cells, widths);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the height is only known here
    setRowHeight((current) => (isNewRowHeight(measured, current) ? measured : current));
    // The list may have grown or shrunk under the window (a step, a filter), or the rows turned
    // out another height than assumed: either can leave the window short of the screen.
    schedule();
  });

  // Before the first paint, as Angular adds them in `afterNextRender`.
  useLayoutEffect(() => {
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [schedule]);

  return { rows, start, before, after };
}

export interface RowSpacerProps {
  /** The height of the rows it stands in for: `before` or `after`. */
  readonly height: number;
  /** The page's class for it, which takes the cell's border, padding and stripe away. */
  readonly className?: string;
}

/**
 * Stands in for the rows a `useRowWindow` table does not draw, as Angular's pages write it: a
 * `<tbody>` of its own, so the drawn rows keep their stripes, hidden from screen readers, and
 * nothing at all where there are no rows to stand in for.
 */
export function RowSpacer({ height, className = 'row-spacer' }: RowSpacerProps) {
  if (height <= 0) {
    return null;
  }
  return (
    <tbody className={className} aria-hidden="true">
      <tr>
        <td style={{ height: `${height}px` }}></td>
      </tr>
    </tbody>
  );
}
