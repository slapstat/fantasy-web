/**
 * Sends the browser to another site, and calls `onReturn` if the visitor comes back with Back.
 *
 * A button that leaves for Stripe or Yahoo shows a busy state while it waits for the URL, and the
 * page is still in that state when the browser leaves. Back does not reload it: the browser
 * restores the page from its back/forward cache exactly as it was, so the button came back
 * disabled and saying "Opening…" for good. The restore fires `pageshow` with `persisted` set, and
 * that is where `onReturn` puts the page right. A page that is reloaded instead starts fresh and
 * needs nothing.
 *
 * `replace` takes the current history entry instead of adding one, for a navigation that was
 * itself to replace this page's entry (a link into a page React serves, `served-by-react.ts`).
 */
export function leaveFor(
  url: string,
  onReturn: () => void,
  win: Window = window,
  { replace = false }: { replace?: boolean } = {},
): void {
  const restored = (event: PageTransitionEvent): void => {
    if (!event.persisted) {
      return;
    }
    win.removeEventListener('pageshow', restored);
    onReturn();
  };
  win.addEventListener('pageshow', restored);
  if (replace) {
    win.location.replace(url);
  } else {
    win.location.href = url;
  }
}

/**
 * The longest the work a page has left holds a move to the other app (a page load): past it, the
 * tab leaves anyway. Angular's `BeforeLeavingForReact` and React's `beforeLeavingForAngular`
 * (`app/coexistence/before-leaving.ts`) both wait this long.
 */
export const FINISH_BEFORE_LEAVING_MS = 3000;
