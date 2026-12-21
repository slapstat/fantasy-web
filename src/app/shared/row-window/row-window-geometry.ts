/**
 * The arithmetic of a row window, free of any framework: Angular's `rowWindow` and React's
 * `useRowWindow` draw the same rows, at the same heights, with the same column floors.
 */

/** A row's height before one has been measured: a compact row with a headshot. */
export const ESTIMATED_ROW_PX = 45;

/**
 * Rows drawn beyond each edge of the screen, so a scroll uncovers rows that are already there.
 * Kept small: a jump past it redraws the whole window, and at 4x CPU throttle 20 rows a side
 * made a fast scroll hitch for up to 160 ms where 10 kept it near 100.
 */
const OVERSCAN_ROWS = 10;

/**
 * The window's edges move in steps of this many rows. It keeps a slow scroll from redrawing on
 * every event, and it is even, so the drawn rows keep the stripes `:nth-child(even)` gives them.
 */
const EDGE_STEP_ROWS = 10;

/** Rows drawn before anything has been measured — the top of the list, about a screen and more. */
export const INITIAL_ROWS = 60;

/** Which rows of the whole list are drawn: from `start`, up to but not including `end`. */
export interface RowRange {
  readonly start: number;
  readonly end: number;
}

/**
 * The rows on or near the screen, given where row 0 would sit against the top of the window
 * (`top`), how tall a row is, and how tall the window is.
 */
export function rowRangeAround(top: number, rowHeight: number, viewportHeight: number): RowRange {
  const first = Math.floor(-top / rowHeight) - OVERSCAN_ROWS;
  const last = Math.ceil((viewportHeight - top) / rowHeight) + OVERSCAN_ROWS;
  return {
    start: Math.max(Math.floor(first / EDGE_STEP_ROWS) * EDGE_STEP_ROWS, 0),
    end: Math.max(Math.ceil(last / EDGE_STEP_ROWS) * EDGE_STEP_ROWS, 0),
  };
}

/** What a render left to measure: how tall the drawn rows are, and how wide each column came out. */
export interface DrawnRows {
  readonly measured: number;
  readonly cells: HTMLCollectionOf<HTMLTableCellElement> | undefined;
  readonly widths: number[];
}

/** Reads only: how tall the drawn rows of `body` are, and how wide each column of its table came out. */
export function measureDrawnRows(body: HTMLElement | undefined | null): DrawnRows {
  const drawn = body?.children.length ?? 0;
  const measured = drawn ? body!.getBoundingClientRect().height / drawn : 0;
  const cells = body?.closest('table')?.tHead?.rows[0]?.cells;
  const widths = cells ? Array.from(cells, (cell) => cell.getBoundingClientRect().width) : [];
  return { measured, cells, widths };
}

/**
 * The widest each header cell has been, held as its `min-width`. Columns size to the rows that are
 * drawn, and names differ in length: a column may widen once when a longer name scrolls in, but
 * does not jump back and forth as rows come and go.
 */
export class ColumnFloors {
  private floorCells: readonly HTMLTableCellElement[] = [];
  private floors: number[] = [];

  /** Writes only: raises each header cell's floor to the width it was just measured at. */
  hold(cells: HTMLCollectionOf<HTMLTableCellElement>, widths: readonly number[]): void {
    // Other header cells than last time: a column was added, dropped or swapped, and the old
    // floors belong to columns that are gone.
    const current = Array.from(cells);
    if (
      current.length !== this.floorCells.length ||
      current.some((c, i) => c !== this.floorCells[i])
    ) {
      this.floorCells.forEach((cell) => (cell.style.minWidth = ''));
      this.floorCells = current;
      this.floors = current.map(() => 0);
    }
    widths.forEach((width, index) => {
      if (width > this.floors[index] + 0.5) {
        this.floors[index] = width;
        current[index].style.minWidth = `${width}px`;
      }
    });
  }
}

/** Whether a newly measured row height differs enough from the one in use to replace it. */
export function isNewRowHeight(measured: number, rowHeight: number): boolean {
  // jsdom lays nothing out; a zero is no measurement.
  return measured > 0 && Math.abs(measured - rowHeight) > 0.5;
}
