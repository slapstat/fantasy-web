/**
 * Loads an Angular page with a navigation state for it, as Angular's `router.navigate(…, { state })`
 * hands one to the page it opens: Angular's router reads its first navigation's state from
 * `history.state` (`navigateToSyncWithBrowser`), so the entry is added with the state on it and the
 * document reloaded there. A page load through the catch-all (`routes/other-app.tsx`) would start
 * the entry afresh, with none.
 *
 * Only for a state that asks the next page for something once, as the rename a copy opens with
 * (`draft-projection/rename-intent.ts`): a URL must not be able to assert it, so it cannot ride in
 * the address.
 */
export function loadWithState(
  url: string,
  state: Readonly<Record<string, unknown>>,
  win: Window = window,
): void {
  win.history.pushState(state, '', url);
  win.location.reload();
}
