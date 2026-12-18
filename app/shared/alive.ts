import { type RefObject, useEffect, useRef } from 'react';

/**
 * Whether the component is still on the page: Angular's `takeUntilDestroyed`, for a request whose
 * answer must not act (navigate, toast, emit) once the page that asked has gone.
 */
export function useAlive(): RefObject<boolean> {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}
