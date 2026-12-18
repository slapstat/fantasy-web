import { useEffect, useState, useSyncExternalStore } from 'react';
import { reporter } from '../reporting/reporting';
import { createStore, useValue } from '../store';

const noChanges = () => () => undefined;

/**
 * False while React renders a page at build time and while it hydrates that page, true from then
 * on: for what Angular's server rendering leaves out and its browser render adds (a `@defer`
 * block, which the server renders as its empty placeholder).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noChanges,
    () => true,
    () => false,
  );
}

/**
 * Angular's `@defer (when condition)`: false until the condition first holds in the browser, and
 * true from then on, whatever the condition does next. What it guards is loaded and drawn once,
 * and then stays.
 */
export function useDeferWhen(condition: boolean): boolean {
  const hydrated = useHydrated();
  const [triggered, setTriggered] = useState(false);
  if (hydrated && condition && !triggered) {
    setTriggered(true);
    return true;
  }
  return triggered;
}

/** A module loaded on demand: a hook that loads it, and the load itself. */
export interface DeferredModule<T> {
  /** Starts the load once drawn, and gives the module once it is in; null until then. */
  (): T | null;
  /**
   * Loads the module now, for whatever is about to need it (and for specs): the module, or null
   * when the load failed (and was reported).
   */
  readonly load: () => Promise<T | null>;
  /**
   * Gives the module once something has loaded it, and starts no load of its own: for code a
   * press brings in (`load()` in the handler), which a page that is never pressed never loads.
   */
  readonly useLoaded: () => T | null;
}

/**
 * A module of the app loaded on demand, as Angular's `@defer` loads its block: nothing of it is in
 * the bundle a page loads first, and nothing of it renders in a page rendered at build time or
 * while that page hydrates. A load that fails is reported, as Angular's error handler reports a
 * failed `@defer`, and leaves the block undrawn; the next component that asks tries again.
 */
export function deferredModule<T>(load: () => Promise<T>): DeferredModule<T> {
  const loaded = createStore<T | null>(null);
  let pending: Promise<T | null> | null = null;
  const start = (): Promise<T | null> => {
    pending ??= load().then(
      (module) => {
        loaded.set(module);
        return module;
      },
      (error: unknown) => {
        pending = null;
        reporter.report(error);
        return null;
      },
    );
    return pending;
  };
  const useModule = (): T | null => {
    useEffect(() => {
      void start();
    }, []);
    return useValue(loaded);
  };
  const useLoaded = (): T | null => useValue(loaded);
  return Object.assign(useModule, { load: start, useLoaded });
}
