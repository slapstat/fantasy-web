import { act, render as draw } from '@testing-library/react';
import { createRef, type Ref, useImperativeHandle, useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RowSpacer, type RowWindow, useRowWindow } from './row-window';

// Angular's row-window.spec.ts, case for case, and the spacers Angular's pages draw around it.

const LONG_LIST = Array.from({ length: 1000 }, (_, index) => index);

/** What the table drew last, as Angular's spec reads `host.drawn`. */
const handle = createRef<RowWindow<number>>();

function Host({
  list = LONG_LIST,
  ref,
}: {
  readonly list?: readonly number[];
  readonly ref: Ref<RowWindow<number>>;
}) {
  const body = useRef<HTMLTableSectionElement>(null);
  const drawn = useRowWindow(list, body);
  useImperativeHandle(ref, () => drawn, [drawn]);
  return (
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Player</th>
        </tr>
      </thead>
      <tbody ref={body}>
        {drawn.rows.map((row) => (
          <tr key={row}>
            <td>{row}</td>
            <td>Player {row}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface Geometry {
  rowPx: number;
  scrolledPx: number;
  headerWidths: number[];
}

/**
 * jsdom lays nothing out, so the geometry the window reads is given here: rows `rowPx` tall, the
 * page scrolled `scrolledPx` past the first row, and header cells as wide as `headerWidths` says.
 */
function layOut(container: HTMLElement, geometry: Geometry) {
  const body = container.querySelector('tbody')!;
  // The handle is let go and taken again while a render commits; the window stays where it was.
  let before = 0;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this === body) {
      before = handle.current?.before ?? before;
      const top = before - geometry.scrolledPx;
      return { top, height: body.children.length * geometry.rowPx, width: 0 } as DOMRect;
    }
    const index = Array.from(this.parentElement?.children ?? []).indexOf(this);
    return { top: 0, height: 0, width: geometry.headerWidths[index] ?? 0 } as DOMRect;
  });
}

/** The page scrolled to where the geometry says, and every frame that follows run. */
async function settle(): Promise<void> {
  window.dispatchEvent(new Event('scroll'));
  for (let i = 0; i < 5; i++) {
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  }
}

describe('useRowWindow', () => {
  afterEach(() => vi.restoreAllMocks());

  const drawn = () => handle.current!;

  const render = () => draw(<Host ref={handle} />);

  it('draws the top of a long list before anything is measured', () => {
    render();

    expect(drawn().rows[0]).toEqual(0);
    expect(drawn().rows.length).toBeLessThan(100);
    expect(drawn().before).toEqual(0);
    expect(drawn().after).toBeGreaterThan(0);
  });

  it('draws the rows around the screen, with spacers standing in for the rest', async () => {
    const { container } = render();
    const geometry = { rowPx: 40, scrolledPx: 500 * 40, headerWidths: [30, 120] };
    layOut(container, geometry);

    await settle();

    const rows = drawn().rows;
    const onScreen = Math.ceil(window.innerHeight / 40);
    expect(rows[0]).toBeLessThanOrEqual(500);
    expect(rows[rows.length - 1]).toBeGreaterThanOrEqual(500 + onScreen);
    expect(rows.length).toBeLessThan(onScreen + 50);
    // The spacers and the drawn rows add up to the whole list, at the measured row height.
    expect(drawn().before).toEqual(drawn().start * 40);
    expect(drawn().before + rows.length * 40 + drawn().after).toEqual(1000 * 40);
    // Even starts, so the drawn rows keep the stripes they have in the whole list.
    expect(drawn().start % 2).toEqual(0);
  });

  it('follows a list that shrinks under it', async () => {
    const { container, rerender } = render();
    const geometry = { rowPx: 40, scrolledPx: 500 * 40, headerWidths: [] };
    layOut(container, geometry);
    await settle();

    // A filter leaves three rows, and the page, now much shorter, is back at the table's top.
    rerender(<Host list={[1, 2, 3]} ref={handle} />);
    geometry.scrolledPx = 0;
    await settle();

    expect(drawn().rows).toEqual([1, 2, 3]);
    expect(drawn().before).toEqual(0);
    expect(drawn().after).toEqual(0);
  });

  it('keeps each column at the widest it has been, so rows scrolling past cannot shrink it', async () => {
    const { container } = render();
    const geometry = { rowPx: 40, scrolledPx: 0, headerWidths: [30, 120] };
    layOut(container, geometry);
    await settle();

    const cells = container.querySelectorAll<HTMLElement>('th');
    expect(cells[1].style.minWidth).toEqual('120px');

    // A longer name scrolled in, then out again.
    geometry.headerWidths = [30, 150];
    geometry.scrolledPx = 300 * 40;
    await settle();
    geometry.headerWidths = [30, 110];
    geometry.scrolledPx = 0;
    await settle();

    expect(cells[1].style.minWidth).toEqual('150px');
  });
});

describe('RowSpacer', () => {
  const spacer = (height: number) =>
    draw(
      <table>
        <RowSpacer height={height} />
      </table>,
    ).container.querySelector('tbody');

  it('stands in for the rows not drawn with a hidden row group of their height', () => {
    const body = spacer(1200);

    expect(body?.className).toEqual('row-spacer');
    expect(body?.getAttribute('aria-hidden')).toEqual('true');
    expect(body?.querySelector('td')?.style.height).toEqual('1200px');
  });

  it('draws nothing where there are no rows to stand in for', () => {
    expect(spacer(0)).toBeNull();
  });
});
