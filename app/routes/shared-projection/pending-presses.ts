import { PendingPresses } from '../../../src/app/shared-projection/pending-press';

/** This tab's sessionStorage, or null where there is none (the build) or the browser refuses it. */
function tabStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The press carried across the account form, as Angular's `PendingCopyService` keeps it. */
export const pendingPresses = new PendingPresses(tabStorage());
