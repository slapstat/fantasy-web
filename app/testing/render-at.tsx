import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createRoutesStub, useLocation } from 'react-router';

/** Where a spec's router stands: the path, query and fragment of the page shown. */
export interface Where {
  current: string;
  /** The state the navigation there carried (`navigate(…, { state })`), null for none. */
  state: unknown;
}

/**
 * Renders `element` as the page at `path`, inside a router, as anything with a link needs. Every
 * address shows `element`, so a link followed keeps it on screen; `where.current` says where the
 * router went.
 */
export function renderAt(element: ReactElement, path = '/'): RenderResult & { where: Where } {
  const where: Where = { current: path, state: null };
  function Page() {
    const location = useLocation();
    where.current = location.pathname + location.search + location.hash;
    where.state = location.state;
    return element;
  }
  const Stub = createRoutesStub([{ path: '*', Component: Page }]);
  return { ...render(<Stub initialEntries={[path]} />), where };
}
