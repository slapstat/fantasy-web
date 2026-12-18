import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { useDeferWhen, useHydrated } from './defer';

function Hydrated() {
  return <p>{useHydrated() ? 'browser' : 'build'}</p>;
}

function Deferred({ shown }: { readonly shown: boolean }) {
  return <p>{useDeferWhen(shown) ? 'loaded' : 'placeholder'}</p>;
}

describe('useHydrated', () => {
  it('is false in a page rendered at build time and true in the browser', () => {
    expect(renderToString(<Hydrated />)).toBe('<p>build</p>');
    expect(render(<Hydrated />).container.textContent).toBe('browser');
  });
});

// Angular's `@defer (when …)`: the server renders the placeholder; the browser loads the block
// once the condition holds, and keeps it.
describe('useDeferWhen', () => {
  it('leaves the block out of a page rendered at build time, even when the condition holds', () => {
    expect(renderToString(<Deferred shown />)).toBe('<p>placeholder</p>');
  });

  it('waits for the condition, then keeps the block when it stops holding', () => {
    const { container, rerender } = render(<Deferred shown={false} />);
    expect(container.textContent).toBe('placeholder');

    rerender(<Deferred shown />);
    expect(container.textContent).toBe('loaded');

    rerender(<Deferred shown={false} />);
    expect(container.textContent).toBe('loaded');
  });
});
