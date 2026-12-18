import { useSyncExternalStore } from 'react';

/**
 * One value for the whole document, which components read with `useValue` and the app's services
 * set: the React counterpart of a signal on a root Angular service. The value is replaced, never
 * changed in place, so a snapshot read twice without a change in between is the same object, as
 * `useSyncExternalStore` requires.
 */
export interface Store<T> {
  readonly get: () => T;
  readonly set: (value: T) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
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

/** The store's value, rendering again whenever it changes. */
export function useValue<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
