import { useEffect, useRef } from 'react';
import { FINISH_BEFORE_LEAVING_MS } from '../../src/app/shared/leave-for';

/**
 * What the page on screen must finish before the tab loads a page Angular serves: React's
 * counterpart of Angular's `BeforeLeavingForReact` (`src/app/shared/served-by-react.ts`). That move
 * is a page load (`coexistence/leave-for-angular.ts`), which ends this app without unmounting a page: a cleanup
 * that sends what is still unsaved (the editor's) never runs, and a request still on its way is cut
 * off with the page. A move to another of React's pages unmounts the page as usual, and its own
 * cleanup does the work.
 */
export class BeforeLeaving {
  private readonly finishers = new Set<() => Promise<unknown>>();

  /** Has `finish` run, and waited for, before every move to Angular until the returned call. */
  add(finish: () => Promise<unknown>): () => void {
    this.finishers.add(finish);
    return () => {
      this.finishers.delete(finish);
    };
  }

  /** Whether a page on screen has registered work to finish before the tab leaves for Angular. */
  hasWork(): boolean {
    return this.finishers.size > 0;
  }

  /**
   * Settles once every page has finished, failed included, or after
   * {@link FINISH_BEFORE_LEAVING_MS}; null when no page has anything to finish, so the move
   * leaves at once.
   */
  finish(): Promise<void> | null {
    if (this.finishers.size === 0) {
      return null;
    }
    const finished = Promise.allSettled([...this.finishers].map(async (finish) => finish()));
    return Promise.race([
      finished,
      new Promise((givenUp) => setTimeout(givenUp, FINISH_BEFORE_LEAVING_MS)),
    ]).then(() => undefined);
  }
}

/** The one the catch-all waits on. */
export const beforeLeavingForAngular = new BeforeLeaving();

/**
 * Has `finish` run, and waited for, before every move to an Angular page while the calling
 * component is mounted: Angular's `inject(BeforeLeavingForReact).add(finish, destroyRef)`. The
 * latest `finish` drawn is the one run.
 */
export function useBeforeLeavingForAngular(finish: () => Promise<unknown>): void {
  const latest = useRef(finish);
  useEffect(() => {
    latest.current = finish;
  });
  useEffect(() => beforeLeavingForAngular.add(() => latest.current()), []);
}
