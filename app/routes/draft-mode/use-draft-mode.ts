import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { type Location, useLocation, useMatches, useNavigate } from 'react-router';
import { buildFlags } from '../../features/build-flags';
import { returnedTo } from '../../leagues/connect-return';
import { analytics, reporter } from '../../reporting/reporting';
import { routerUrl } from '../../shared/link/router-href';
import { notifications } from '../../shared/toast/notifications';
import { draftModeCalls } from './draft-mode-api';
import { createDraftModePage, type DraftModeAddress, type DraftModePage } from './draft-mode-page';

/** Where the page is: the route's params, and the address as Angular's `Router.url` spells it. */
function addressOf(
  location: Location,
  params: Readonly<Record<string, string | undefined>>,
): DraftModeAddress {
  return {
    url: routerUrl(
      new URL(location.pathname + location.search, 'http://router.url'),
      location.hash,
    ),
    preset: params['preset'] ?? null,
    board: params['board'] ?? null,
    id: params['id'] ?? null,
  };
}

/**
 * Draft Mode's page for one visit to one address: the page model (`draft-mode-page.ts`), made
 * once, drawn again whenever one of its signals changes, its effects run after each draw before
 * the browser paints, and its Escape heard on the document, as Angular's `@HostListener` hears it.
 * Leaving the page detaches it, which drops the replies on their way and stops following.
 */
export function useDraftMode(): DraftModePage {
  // React Router's navigation, the same function for as long as the page is on this route.
  const navigate = useNavigate();
  const location = useLocation();
  const params = useMatches().at(-1)?.params ?? {};
  const [page] = useState(() =>
    createDraftModePage({
      calls: draftModeCalls,
      navigate: (url, options) => void navigate(url, { replace: options?.replace }),
      notifications,
      capture: (event) => analytics.capture(event),
      report: (error) => reporter.report(error),
      returnedTo,
      tiersEnabled: buildFlags.tiersEnabled,
    }),
  );
  // The address as the page opened on it: Angular's `route.snapshot`, read once in `ngOnInit`.
  const [address] = useState(() => addressOf(location, params));
  useSyncExternalStore(page.subscribe, page.snapshot, page.snapshot);

  useLayoutEffect(() => {
    page.attach(address);
    return () => page.detach();
  }, [page, address]);

  useLayoutEffect(() => {
    page.runEffects();
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // `keydown.escape` in Angular: Escape on its own, with no modifier held.
      if (
        event.key === 'Escape' &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey
      ) {
        page.onEscape();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [page]);

  return page;
}
