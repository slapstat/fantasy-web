import { InjectionToken, Signal, signal } from '@angular/core';
import { PHONE_QUERY, PlannerLayout } from './planner-page-size-core';

/** The page sizes, framework-free, so React's pages read the same rules (`planner-page-size-core.ts`). */
export * from './planner-page-size-core';

/** Phone or desktop, following the window as it is resized or turned. */
export const PLANNER_LAYOUT = new InjectionToken<Signal<PlannerLayout>>('PLANNER_LAYOUT', {
  providedIn: 'root',
  factory: () => {
    const query = typeof window !== 'undefined' ? window.matchMedia?.(PHONE_QUERY) : undefined;
    const layout = signal<PlannerLayout>(query?.matches ? 'phone' : 'desktop');
    query?.addEventListener('change', (event) => layout.set(event.matches ? 'phone' : 'desktop'));
    return layout.asReadonly();
  },
});
