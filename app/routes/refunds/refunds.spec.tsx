import { render, screen } from '@testing-library/react';
import { createRoutesStub, useLocation, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { clientLoader } from './refunds';

function Where() {
  const location = useLocation();
  return <p>{`${useNavigationType()} ${location.pathname + location.search + location.hash}`}</p>;
}

const stub = () =>
  createRoutesStub([
    { path: '/refunds', Component: () => null, loader: clientLoader },
    { path: '/terms', Component: Where },
  ]);

describe('refunds', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  // The refund policy was a page of its own and is now a section of the terms; the address stays
  // for links already out there. Like Angular's toRefundTerms, the query does not come along.
  it('sends the old refund policy address to that section of the terms', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/refunds?from=email']} />);

    expect((await screen.findByText(/\/terms/)).textContent).toBe('PUSH /terms#refunds');
  });

  // Back from the terms would come back here, and be sent on again.
  it('takes the place of the address when the page was opened at it', async () => {
    window.history.replaceState(null, '', '/refunds/?from=email');
    const Stub = stub();

    render(<Stub initialEntries={['/refunds/?from=email']} />);

    expect((await screen.findByText(/\/terms/)).textContent).toBe('REPLACE /terms#refunds');
  });
});
