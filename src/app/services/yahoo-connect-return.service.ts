import { Injectable } from '@angular/core';
import {
  carryHandBack,
  forgetConnectReturn,
  rememberConnectReturn,
  takeConnectReturn,
} from './yahoo-connect-return-storage';

/**
 * Remembers the page a user's own Yahoo connect started from, so the claim on the way back can
 * return there instead of to projections.
 *
 * Yahoo's consent is a full-page round trip through Yahoo and yahoo-service in the same tab, so
 * the tab's sessionStorage is still there when the callback sends the browser back to the landing
 * route. Only an app path is ever handed back: anything that is not a single leading slash (a
 * scheme, a protocol-relative `//host`, a `/\host` that browsers read as one) is dropped, so the
 * stored value can never turn into a redirect off the site. Storage-only, like
 * `PendingProjectionService`, so a guard can depend on it freely.
 *
 * The page alone is not where the connect started: it started in the import dialog, which is
 * page state the round trip reloads away. So the page handed back is also held in memory until
 * that page asks, once, whether it is the one being returned to, and opens the dialog again.
 */
@Injectable({ providedIn: 'root' })
export class YahooConnectReturnService {
  /** The page `take` last handed back, until that page claims it with `returnedTo`. */
  private handedBack: string | null = null;

  remember(path: string): void {
    rememberConnectReturn(path);
  }

  /** The remembered path, if it is still a safe app path; read once and cleared. */
  take(): string | null {
    const path = takeConnectReturn();
    this.handedBack = path;
    return path;
  }

  /**
   * Whether `url` is the page a connect has just come back to, answered true once. Only this app
   * instance's own hand-back counts, never storage, so a reload later on does not reopen anything.
   */
  returnedTo(url: string): boolean {
    if (this.handedBack !== url) {
      return false;
    }
    this.handedBack = null;
    return true;
  }

  forget(): void {
    forgetConnectReturn();
  }

  /**
   * Carries the page handed back, not yet claimed, over a navigation that leaves for a page React
   * serves (`servedByReact`): that page load drops this memory, and the page there asks React's
   * `returnedTo` (`app/leagues/connect-return.ts`) instead.
   */
  carryOver(): void {
    if (this.handedBack !== null) {
      carryHandBack(this.handedBack);
    }
  }
}
