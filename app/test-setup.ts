import { afterEach } from 'vitest';

// Testing Library unmounts what a spec rendered after each test only when it finds the test
// runner's globals, which React's specs do without; specs that run without a DOM render nothing.
if (typeof document !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  afterEach(cleanup);
}

// What jsdom leaves out and React's components reach for, stubbed as Angular's own
// `src/test-setup.ts` stubs them, so a page that draws a table renders in a spec without one of
// its own. A spec that needs an answer other than these gives its own.
if (typeof window !== 'undefined') {
  /**
   * jsdom lays nothing out, so it ships no ResizeObserver, and a component that observes its own
   * box would throw on construction. This one never reports a resize, which is the truth in a
   * document that never reflows; a spec that cares about the callback supplies its own geometry.
   */
  class InertResizeObserver implements ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver ??= InertResizeObserver;

  /**
   * jsdom has no media queries either. This answers no to everything, which is the truth in a
   * document with no window to measure and nobody pointing at it; a spec that wants a capability
   * turned on says so itself.
   */
  globalThis.matchMedia ??= (media: string) =>
    ({
      media,
      matches: false,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
