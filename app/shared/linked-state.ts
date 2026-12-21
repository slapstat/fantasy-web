import { useCallback, useState } from 'react';

/** What a linked value was last worked out from, and what it holds now. */
export interface Linked<T> {
  readonly deps: readonly unknown[];
  readonly value: T;
}

/**
 * Angular's `linkedSignal`: a value the component sets itself, which starts again from `compute`
 * whenever what it is linked to changes. `deps` are what Angular's computation read the last time
 * it ran, each compared with `Object.is` as a signal compares its value; a `??` that stopped early
 * read no further, so its right-hand side is left out of `deps` while it is not read. `compute`
 * is given the previous deps and the value held now, as `linkedSignal`'s `previous`, and should
 * be pure: it runs while rendering.
 */
export function useLinkedState<T>(
  deps: readonly unknown[],
  compute: (previous: Linked<T> | undefined) => T,
): [T, (value: T) => void] {
  const [linked, setLinked] = useState<Linked<T>>(() => ({ deps, value: compute(undefined) }));
  let current = linked;
  if (!sameDeps(linked.deps, deps)) {
    // React's "adjusting state when a prop changes": set while rendering, so the stale value is
    // never painted, as a signal read after its source changed never returns the old one.
    current = { deps, value: compute(linked) };
    setLinked(current);
  }
  const set = useCallback(
    (value: T) => setLinked((now) => (Object.is(now.value, value) ? now : { ...now, value })),
    [],
  );
  return [current.value, set];
}

function sameDeps(previous: readonly unknown[], next: readonly unknown[]): boolean {
  return previous.length === next.length && previous.every((dep, i) => Object.is(dep, next[i]));
}
