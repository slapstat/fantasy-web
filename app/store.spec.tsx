import { act, render } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createStore, useValue } from './store';

function Shows({ store }: { readonly store: ReturnType<typeof createStore<string>> }) {
  return <p>{useValue(store)}</p>;
}

describe('createStore', () => {
  it('holds a value, tells its listeners when it changes, and only then', () => {
    const store = createStore('a');
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.set('a');
    expect(listener).not.toHaveBeenCalled();
    store.set('b');
    expect(store.get()).toBe('b');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.set('c');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('gives a page rendered at build time its server value, the initial one unless told', () => {
    expect(createStore('a').getServer()).toBe('a');
    expect(createStore('signed in', 'signed out').getServer()).toBe('signed out');
  });
});

describe('useValue', () => {
  it('renders again when the value changes', () => {
    const store = createStore('before');
    const { container } = render(<Shows store={store} />);

    act(() => store.set('after'));

    expect(container.textContent).toBe('after');
  });

  // A prerendered page is HTML rendered signed out; the reader may be signed in. Hydrating it
  // with the live value would not match the HTML, so React renders the server value first.
  it('hydrates a page with the server value, then moves to the live one without an error', async () => {
    const store = createStore('signed in', 'signed out');
    const container = document.createElement('div');
    container.innerHTML = renderToString(<Shows store={store} />);
    document.body.append(container);
    expect(container.textContent).toBe('signed out');
    const errors = vi.spyOn(console, 'error');
    const recoverable = vi.fn();

    await act(async () => {
      hydrateRoot(container, <Shows store={store} />, { onRecoverableError: recoverable });
      await Promise.resolve();
    });

    expect(container.textContent).toBe('signed in');
    expect(recoverable).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    container.remove();
  });
});
