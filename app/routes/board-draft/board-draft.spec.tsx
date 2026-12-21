import { render, screen } from '@testing-library/react';
import { createRoutesStub, useLocation, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { clientLoader } from './board-draft';

function Where() {
  const location = useLocation();
  return <p>{`${useNavigationType()} ${location.pathname + location.search + location.hash}`}</p>;
}

const stub = () =>
  createRoutesStub([
    { path: '/projections/:board/draft', Component: () => null, loader: clientLoader },
    { path: '/draft/new/board/:board', Component: Where },
  ]);

/**
 * A link saved to a board's old draft address opens the setup for a new draft against it.
 * Angular's `redirectTo: 'draft/new/board/:board'` keeps the query and the fragment, as its router
 * writes them.
 */
describe("a board's old draft address", () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('sends /projections/:board/draft to /draft/new/board/:board', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/projections/b-7/draft']} />);

    expect((await screen.findByText(/\/draft/)).textContent).toBe('PUSH /draft/new/board/b-7');
  });

  it('carries the query, written as Angular writes it', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/projections/b-7/draft?from=a+b']} />);

    expect((await screen.findByText(/\/draft/)).textContent).toBe(
      'PUSH /draft/new/board/b-7?from=a%20b',
    );
  });

  it('takes the place of the address when the page was opened at it, fragment and all', async () => {
    window.history.replaceState(null, '', '/projections/b-7/draft#top');
    const Stub = stub();

    render(<Stub initialEntries={['/projections/b-7/draft#top']} />);

    expect((await screen.findByText(/\/draft/)).textContent).toBe(
      'REPLACE /draft/new/board/b-7#top',
    );
  });
});
