import { useSyncExternalStore } from 'react';
import type { PlannerLayout } from '../../src/app/streamer-planner/planner-page-size';

export type { PlannerLayout };

/**
 * Where the planner lays out as a phone: its own narrowest breakpoint, as `PHONE_QUERY` in
 * `src/app/streamer-planner/planner-page-size.ts` has it (not exported there).
 */
const PHONE_QUERY = '(max-width: 640px)';

function phoneQuery(): MediaQueryList | undefined {
  return typeof window !== 'undefined' ? window.matchMedia?.(PHONE_QUERY) : undefined;
}

function subscribe(onChange: () => void): () => void {
  const query = phoneQuery();
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

function layoutNow(): PlannerLayout {
  return phoneQuery()?.matches ? 'phone' : 'desktop';
}

/** What a page rendered without a window gets: no width to measure, so the desktop. */
function layoutWithoutWindow(): PlannerLayout {
  return 'desktop';
}

/**
 * Phone or desktop, following the window as it is resized or turned: Angular's `PLANNER_LAYOUT`
 * (`src/app/streamer-planner/planner-page-size.ts`), the planner's and Player Scout's one
 * breakpoint.
 */
export function usePlannerLayout(): PlannerLayout {
  return useSyncExternalStore(subscribe, layoutNow, layoutWithoutWindow);
}
