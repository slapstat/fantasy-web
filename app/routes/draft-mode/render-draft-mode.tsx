import { render, type RenderResult } from '@testing-library/react';
import { createRoutesStub, useLocation } from 'react-router';
import { DraftModeView } from './draft-mode';
import type { DraftModePage } from './draft-mode-page';
import { useDraftMode } from './use-draft-mode';

/**
 * For Draft Mode's specs (no page imports this): the page at `path`, at its three addresses as
 * `routes.ts` gives them, with the page model it drew read back as Angular's specs read
 * `fixture.point.componentInstance`. Moving to another of the addresses makes a new page, as the
 * route does; `where()` says where the router went, an address of another page included.
 */
export function renderDraftMode(path: string): RenderResult & {
  readonly page: () => DraftModePage;
  readonly where: () => string;
} {
  let page: DraftModePage | null = null;
  let where = path;
  function Visit() {
    const location = useLocation();
    where = location.pathname + location.search + location.hash;
    const visit = useDraftMode();
    page = visit;
    return <DraftModeView page={visit} />;
  }
  function Elsewhere() {
    const location = useLocation();
    where = location.pathname + location.search + location.hash;
    return null;
  }
  const Stub = createRoutesStub([
    { path: '/draft/new/preset/:preset', Component: Visit },
    { path: '/draft/new/board/:board', Component: Visit },
    { path: '/drafts/:id', Component: Visit },
    { path: '*', Component: Elsewhere },
  ]);
  return {
    ...render(<Stub initialEntries={[path]} />),
    page: () => {
      if (!page) {
        throw new Error('Draft Mode has not drawn yet');
      }
      return page;
    },
    where: () => where,
  };
}
