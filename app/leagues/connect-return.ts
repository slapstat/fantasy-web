import {
  forgetConnectReturn,
  rememberConnectReturn,
  takeCarriedHandBack,
} from '../../src/app/services/yahoo-connect-return-storage';

/**
 * Angular's `YahooConnectReturnService`, as far as React's pages use it: remembering the page a
 * connect starts from, and asking whether this page is the one a connect has just come back to.
 * Its comment says why both exist.
 *
 * Only Angular's landing page hands a page back today (`take`, in `landingRedirectGuard`), and
 * the navigation from it to a page React serves is a page load, which drops what Angular held in
 * memory. Angular carries it over that load (`YahooConnectReturnService.carryOver`, from
 * `servedByReact`), and this reads it, once, the first time a page asks.
 */

/** The page handed back to this document, until that page claims it; undefined until read. */
let handedBack: string | null | undefined;

export function rememberReturn(path: string): void {
  rememberConnectReturn(path);
}

export function forgetReturn(): void {
  forgetConnectReturn();
}

/**
 * Whether `url` is the page a connect has just come back to, answered true once, as Angular's
 * `returnedTo`: a reload later on does not reopen anything.
 */
export function returnedTo(url: string): boolean {
  if (handedBack === undefined) {
    handedBack = takeCarriedHandBack();
  }
  if (handedBack !== url) {
    return false;
  }
  handedBack = null;
  return true;
}

/** For specs: forgets what was read, so the next `returnedTo` reads the storage again. */
export function resetReturnForTests(): void {
  handedBack = undefined;
}
