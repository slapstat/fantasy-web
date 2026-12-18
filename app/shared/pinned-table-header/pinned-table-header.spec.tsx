import { render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePinnedTableHeader } from './pinned-table-header';

// Angular's pinned-table-header.directive.spec.ts, case for case.

const HEAD_HEIGHT = 60;

/** jsdom lays nothing out, so it has no ResizeObserver; this one never reports a resize. */
class InertResizeObserver implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/**
 * The table as Angular's spec draws it. `attached` stands in for Angular's first change
 * detection: the elements are drawn first, given their geometry, and only then handed to the hook.
 */
function Table({ attached }: { readonly attached: boolean }) {
  const [wrapper, setWrapper] = useState<HTMLDivElement | null>(null);
  usePinnedTableHeader(attached ? wrapper : null);
  return (
    <div className="table-wrapper" ref={setWrapper}>
      <table>
        <thead>
          <tr>
            <th>Player</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Nathan MacKinnon</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

describe('usePinnedTableHeader', () => {
  let supportsScrollTimelines = false;
  let isIos = false;

  beforeEach(() => {
    // jsdom lays nothing out, so the geometry the hook reads is supplied per test. Nothing
    // asks for an animation frame: a browser can stop serving them through a momentum scroll, so
    // the fallback writes the header's offset in the scroll handler itself. Frames are stubbed
    // out here to keep that honest — a test that only passed because one ran would fail.
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    // Which of the two paths runs is stated per test rather than left to what jsdom claims to
    // support: the scroll handler below is the fallback, and every browser we ship to takes the
    // timeline instead.
    supportsScrollTimelines = false;
    isIos = false;
    vi.spyOn(CSS, 'supports').mockImplementation((property: string) =>
      property === '-webkit-touch-callout' ? isIos : supportsScrollTimelines,
    );
    vi.stubGlobal('ResizeObserver', InertResizeObserver);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /** @param top where the table's top edge sits relative to the window */
  function setup(top: number, height = 1000, inset?: string) {
    const view = render(<Table attached={false} />);
    const wrapper = view.container.querySelector('.table-wrapper') as HTMLElement;
    const head = view.container.querySelector('thead') as HTMLElement;

    if (inset) {
      wrapper.style.setProperty('--pinned-header-inset', inset);
    }
    wrapper.getBoundingClientRect = () => ({ top, height }) as DOMRect;
    vi.spyOn(head, 'offsetHeight', 'get').mockReturnValue(HEAD_HEIGHT);

    view.rerender(<Table attached />);
    return { ...view, wrapper, head };
  }

  function scroll(): void {
    window.dispatchEvent(new Event('scroll'));
  }

  it('leaves the header alone while the table is still below the top of the window', () => {
    const { head } = setup(120);
    scroll();

    expect(head.style.transform).toEqual('');
  });

  it('holds the header at the top of the window once the page scrolls past the table', () => {
    const { head } = setup(-250);
    scroll();

    expect(head.style.transform).toEqual('translateY(250px)');
  });

  /**
   * The offset used to be written from a `requestAnimationFrame` callback, which draws the header
   * a frame behind the rows it sits above — and on a phone, which stops serving frames through a
   * momentum scroll, leaves it part-way down the table for the length of the flick.
   */
  it('moves the header in the scroll handler rather than waiting for a frame', () => {
    const { head } = setup(-250);
    const framesBefore = vi.mocked(window.requestAnimationFrame).mock.calls.length;

    scroll();

    expect(head.style.transform).toEqual('translateY(250px)');
    expect(vi.mocked(window.requestAnimationFrame).mock.calls.length).toEqual(framesBefore);
  });

  it('rests the header below a bar the page floats over its top', () => {
    const { head } = setup(-250, 1000, '61px');
    scroll();

    expect(head.style.transform).toEqual('translateY(311px)');
  });

  it('holds the header under that bar rather than pinning it while the table is still below', () => {
    const { head } = setup(200, 1000, '61px');
    scroll();

    expect(head.style.transform).toEqual('');
  });

  it('stops the header at the last row rather than letting it hang below the table', () => {
    const { head } = setup(-980, 1000);
    scroll();

    expect(head.style.transform).toEqual(`translateY(${1000 - HEAD_HEIGHT}px)`);
  });

  it('drops the transform again when the table scrolls back into place', () => {
    const { wrapper, head } = setup(-250);
    scroll();
    expect(head.style.transform).toEqual('translateY(250px)');

    wrapper.getBoundingClientRect = () => ({ top: 40, height: 1000 }) as DOMRect;
    scroll();

    expect(head.style.transform).toEqual('');
  });

  /**
   * The row group holds the sticky identity columns, and asking for it to be composited stopped
   * WebKit painting them: a header with its stat columns and nothing where the rank and the
   * player name belong. The pin is smoother on a promoted layer; the frozen columns are worth
   * more than that.
   */
  it('never promotes the header to its own layer, pinned or not', () => {
    const { head } = setup(-250);
    scroll();

    expect(head.style.transform).toEqual('translateY(250px)');
    expect(head.style.willChange).toEqual('');
  });

  it('stops tracking the window once the table is destroyed', () => {
    const { unmount, wrapper, head } = setup(-250);
    scroll();

    unmount();
    wrapper.getBoundingClientRect = () => ({ top: -800, height: 1000 }) as DOMRect;
    scroll();

    expect(head.style.transform).toEqual('translateY(250px)');
  });

  // Angular's template writes the directive's attribute on the element, and `styles.css` hangs the
  // scroll timeline on it; React's hook writes it.
  it('marks the wrapper as styles.css looks for it', () => {
    const { wrapper } = setup(120);

    expect(wrapper.hasAttribute('appPinnedTableHeader')).toBe(true);
  });

  describe('where the browser drives animations from the scroll position', () => {
    beforeEach(() => {
      supportsScrollTimelines = true;
    });

    it('hands the timeline the distance the header may travel', () => {
      const { wrapper } = setup(120, 1000);

      expect(wrapper.style.getPropertyValue('--pinned-header-travel')).toEqual(
        `${1000 - HEAD_HEIGHT}px`,
      );
    });

    it('asks for no travel at all from a table no taller than its own header', () => {
      const { wrapper } = setup(120, HEAD_HEIGHT - 10);

      expect(wrapper.style.getPropertyValue('--pinned-header-travel')).toEqual('0px');
    });

    it('leaves the header itself alone, since the timeline is what follows the scroll', () => {
      const { head } = setup(-250);
      scroll();

      expect(head.style.transform).toEqual('');
    });

    /**
     * Where the pin begins is the window's height, and a copy of it kept here is a copy that can
     * go out of date — a zoom step, a phone collapsing its toolbars. The header then tracks the
     * scroll from a start point that is no longer the top of the window and parks that many
     * pixels down the table for the rest of the scroll. The range names the edge crossing
     * instead, so the only number handed over is the table's own.
     */
    it('hands the timeline nothing that a change of window height could invalidate', () => {
      const { wrapper } = setup(120, 1000);

      expect(wrapper.style.getPropertyValue('--pinned-header-pin-start')).toEqual('');
      expect(wrapper.style.getPropertyValue('--pinned-header-pin-end')).toEqual('');
    });

    it('stops measuring the table once it is destroyed', () => {
      const disconnect = vi.spyOn(ResizeObserver.prototype, 'disconnect');
      const { unmount } = setup(120, 1000);

      unmount();

      expect(disconnect).toHaveBeenCalled();
    });
  });

  describe('on iOS, where the page scrolls ahead of anything the pin could do', () => {
    beforeEach(() => {
      isIos = true;
      // iOS has the timelines too; it is the one engine where they are not taken.
      supportsScrollTimelines = true;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    it('switches the timeline pin off, since it would trail the rows from the main thread', () => {
      const { head } = setup(-250);

      expect(head.style.animation).toEqual('none');
    });

    it('places the header where the page has come to rest', () => {
      const { head } = setup(-250);

      expect(head.style.transform).toEqual('translateY(250px)');
      expect(head.style.opacity).toEqual('');
    });

    it('follows the page while it moves slowly enough to be followed', () => {
      const { wrapper, head } = setup(-250);

      wrapper.getBoundingClientRect = () => ({ top: -270, height: 1000 }) as DOMRect;
      scroll();

      expect(head.style.transform).toEqual('translateY(270px)');
      expect(head.style.opacity).toEqual('');
    });

    it('hides a pinned header the moment the page flicks, and puts it back once it settles', () => {
      const { wrapper, head } = setup(-250);

      wrapper.getBoundingClientRect = () => ({ top: -400, height: 1000 }) as DOMRect;
      scroll();
      expect(head.style.opacity).toEqual('0');
      expect(head.style.transform).toEqual('translateY(250px)');

      vi.advanceTimersByTime(119);
      expect(head.style.opacity).toEqual('0');

      vi.advanceTimersByTime(1);
      expect(head.style.transform).toEqual('translateY(400px)');
      expect(head.style.opacity).toEqual('');
      expect(head.style.transition).toEqual('opacity 150ms ease-out');
    });

    it('stays hidden through a flick that is caught and slowed, until the page rests', () => {
      const { wrapper, head } = setup(-250);

      wrapper.getBoundingClientRect = () => ({ top: -400, height: 1000 }) as DOMRect;
      scroll();
      wrapper.getBoundingClientRect = () => ({ top: -410, height: 1000 }) as DOMRect;
      scroll();
      expect(head.style.opacity).toEqual('0');
      expect(head.style.transform).toEqual('translateY(250px)');

      vi.advanceTimersByTime(120);
      expect(head.style.transform).toEqual('translateY(410px)');
      expect(head.style.opacity).toEqual('');
    });

    it('does not pin a header mid-flick that was still in the flow when the flick began', () => {
      const { wrapper, head } = setup(120);

      wrapper.getBoundingClientRect = () => ({ top: -200, height: 1000 }) as DOMRect;
      scroll();
      expect(head.style.transform).toEqual('');
      expect(head.style.opacity).toEqual('');

      vi.advanceTimersByTime(120);
      expect(head.style.transform).toEqual('translateY(200px)');
    });

    it('leaves a header still in the flow of the table alone while the page scrolls', () => {
      const { head } = setup(120);

      scroll();

      expect(head.style.opacity).toEqual('');
      expect(head.style.transform).toEqual('');
    });

    it('lets the header go once the table scrolls back into view', () => {
      const { wrapper, head } = setup(-250);

      wrapper.getBoundingClientRect = () => ({ top: 40, height: 1000 }) as DOMRect;
      scroll();
      vi.advanceTimersByTime(120);

      expect(head.style.transform).toEqual('');
      expect(head.style.opacity).toEqual('');
    });

    it('stops placing the header once the table is destroyed', () => {
      const { unmount, wrapper, head } = setup(-250);

      unmount();
      wrapper.getBoundingClientRect = () => ({ top: -800, height: 1000 }) as DOMRect;
      scroll();
      vi.advanceTimersByTime(120);

      expect(head.style.transform).toEqual('translateY(250px)');
      expect(head.style.opacity).toEqual('');
    });
  });
});
