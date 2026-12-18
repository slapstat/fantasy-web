/**
 * What a client loader cannot be told about the navigation it runs for, read from the router React
 * Router keeps on `window` for its own use (`__reactRouterDataRouter`, set by `HydratedRouter`).
 * Before that router has drawn its first page, a loader runs for the document's first navigation,
 * and these answer for that.
 */

/** React Router's router, as far as this app reads and drives it. */
export interface NavigatingRouter {
  readonly state: NavigatingRouterState;
  subscribe(listener: (state: NavigatingRouterState) => void): () => void;
  navigate(
    to: { pathname: string; search: string; hash: string },
    options: { replace: true; state: unknown },
  ): Promise<void>;
}

export interface NavigatingRouterState {
  /** False until the document's first navigation has ended. */
  readonly initialized: boolean;
  /** The page shown. */
  readonly location: {
    readonly pathname: string;
    readonly search: string;
    readonly hash: string;
    readonly state: unknown;
  };
  /** The navigation under way; its fields are absent while none is. */
  readonly navigation: {
    readonly historyAction?: string;
    /** Where it goes, a new object for each navigation. */
    readonly location?: { readonly hash: string };
    readonly matches?: readonly { readonly route: { readonly id: string } }[];
  };
}

export function dataRouter(): NavigatingRouter | undefined {
  return (window as { __reactRouterDataRouter?: NavigatingRouter }).__reactRouterDataRouter;
}

/**
 * Whether the navigation under way takes the place of the current history entry: the document's
 * first one, Back and Forward, or a `replace`. Angular's router replaces the entry exactly there
 * when a guard turns a navigation away, and adds one after a link, so a loader's redirect that
 * stands for a guard's is `replace()` or `redirect()` by this, and a page load that leaves for
 * Angular replaces the entry or adds one by it too.
 */
export function replacesEntry(): boolean {
  const state = dataRouter()?.state;
  return !state?.initialized || state.navigation.historyAction !== 'PUSH';
}

/**
 * The fragment of the navigation under way, which a loader's request has dropped. The document's
 * first navigation is the address the browser opened, fragment included, and React Router keeps
 * no navigation for it while it hydrates, so that one is read off the address bar; a redirect
 * from it is a navigation of its own, with its own fragment.
 */
export function pendingFragment(): string {
  const location = dataRouter()?.state.navigation.location;
  return location ? location.hash : (window.location?.hash ?? '');
}
