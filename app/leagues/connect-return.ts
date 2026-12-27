import {
  forgetConnectReturn,
  rememberConnectReturn,
  takeCarriedHandBack,
  takeConnectReturn,
} from '../../src/app/services/yahoo-connect-return-storage';

/**
 * Angular's `YahooConnectReturnService`: remembering the page a connect starts from, handing it back
 * where the connect ends, and asking whether this page is the one a connect has just come back to.
 * Its comment says why all three exist.
 *
 * The landing page's guard hands a page back (`takeReturn`). Should `/` be given back to Angular,
 * Angular's guard does, and the navigation from it to a page React serves is a page load, which
 * drops what Angular held in memory. Angular carries it over that load (`YahooConnectReturnService.carryOver`, from
 * `servedByReact`) for a few seconds, and this claims it as the page load starts
 * (`claimHandBack`, from `entry.client.tsx`, as the carried toasts are taken), so the time
 * a slow first render takes does not count against it: from then on it is held in memory, as
 * Angular holds it, until the page it names asks.
 */

/** The page handed back to this document, until that page claims it; undefined until read. */
let handedBack: string | null | undefined;

export function rememberReturn(path: string): void {
  rememberConnectReturn(path);
}

export function forgetReturn(): void {
  forgetConnectReturn();
}

/** The remembered path, if it is still a safe app path; read once and cleared. */
export function takeReturn(): string | null {
  handedBack = takeConnectReturn();
  return handedBack;
}

/** Takes over the page the app before carried over this page load, once; see the top. */
export function claimHandBack(): void {
  if (handedBack === undefined) {
    handedBack = takeCarriedHandBack();
  }
}

/**
 * Whether `url` is the page a connect has just come back to, answered true once, as Angular's
 * `returnedTo`: a reload later on does not reopen anything.
 */
export function returnedTo(url: string): boolean {
  claimHandBack();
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
