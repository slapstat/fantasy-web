import { render, screen } from '@testing-library/react';
import { createRoutesStub, useLocation, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { clientLoader } from './fa-scout';

function Where() {
  const location = useLocation();
  return <p>{`${useNavigationType()} ${location.pathname + location.search + location.hash}`}</p>;
}

const stub = () =>
  createRoutesStub([
    { path: '/fa-scout', Component: () => null, loader: clientLoader },
    { path: '/player-scout', Component: Where },
  ]);

/**
 * A bookmark to FA Scout, or a link in an old thread, still lands on Player Scout. Angular's
 * app.routes.spec.ts held its relative redirect, which keeps the query and the fragment.
 */
describe('the page Player Scout replaced', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('sends /fa-scout to /player-scout', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/fa-scout']} />);

    expect((await screen.findByText(/\/player-scout/)).textContent).toBe('PUSH /player-scout');
  });

  // As Angular's router writes the address it redirects to: the query parsed and written again.
  it('carries the query, written as Angular writes it', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/fa-scout?from=a+b&tag=x&tag=y']} />);

    expect((await screen.findByText(/\/player-scout/)).textContent).toBe(
      'PUSH /player-scout?from=a%20b&tag=x&tag=y',
    );
  });

  // Back from Player Scout would come back here, and be sent on again. A relative redirect keeps
  // the fragment the page was opened with.
  it('takes the place of the address when the page was opened at it, fragment and all', async () => {
    window.history.replaceState(null, '', '/fa-scout?tag=x#top');
    const Stub = stub();

    render(<Stub initialEntries={['/fa-scout?tag=x#top']} />);

    expect((await screen.findByText(/\/player-scout/)).textContent).toBe(
      'REPLACE /player-scout?tag=x#top',
    );
  });
});
