import { render, screen } from '@testing-library/react';
import { createRoutesStub, useLocation, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { clientLoader } from './drafts-summary';

function Where() {
  const location = useLocation();
  return <p>{`${useNavigationType()} ${location.pathname + location.search + location.hash}`}</p>;
}

const stub = () =>
  createRoutesStub([
    { path: '/drafts/:id/summary', Component: () => null, loader: clientLoader },
    { path: '/drafts/:id', Component: Where },
  ]);

/**
 * A link saved to a draft's old summary opens the draft. Angular's `redirectTo: 'drafts/:id'`
 * keeps the query and the fragment, as its router writes them.
 */
describe("a draft's old summary address", () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('sends /drafts/:id/summary to /drafts/:id', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/drafts/d-7/summary']} />);

    expect((await screen.findByText(/\/drafts/)).textContent).toBe('PUSH /drafts/d-7');
  });

  it('carries the query, written as Angular writes it', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/drafts/d-7/summary?from=a+b']} />);

    expect((await screen.findByText(/\/drafts/)).textContent).toBe('PUSH /drafts/d-7?from=a%20b');
  });

  it('takes the place of the address when the page was opened at it, fragment and all', async () => {
    window.history.replaceState(null, '', '/drafts/d-7/summary#top');
    const Stub = stub();

    render(<Stub initialEntries={['/drafts/d-7/summary#top']} />);

    expect((await screen.findByText(/\/drafts/)).textContent).toBe('REPLACE /drafts/d-7#top');
  });
});
