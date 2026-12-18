import { useSyncExternalStore } from 'react';

/**
 * One value for the whole document, which components read with `useValue` and the app's services
 * set: the React counterpart of a signal on a root Angular service. The value is replaced, never
 * changed in place, so a snapshot read twice without a change in between is the same object, as
 * `useSyncExternalStore` requires.
 */
export interface Store<T> {
  readonly get: () => T;
  /**
   * What the page read when it was rendered at build time (a prerendered page): nobody signed
   * in, no storage, no answer from the BFF. React renders with it while it hydrates that HTML,
   * so the first render matches what is on screen, and moves to `get()` straight after.
   */
  readonly getServer: () => T;
  readonly set: (value: T) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

/**
 * @param initial the value until the app sets another
 * @param server what a page rendered at build time read; `initial` unless the store starts from
 *     something only a browser has (storage, a session)
 */
export function createStore<T>(initial: T, server: T = initial): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    getServer: () => server,
    set(next) {
      if (Object.is(next, value)) {
        return;
      }
      value = next;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * The store's value, rendering again whenever it changes. While React hydrates a prerendered page
 * it reads the store's server value, the one the HTML was rendered with, and then the live one.
 */
export function useValue<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServer);
}
