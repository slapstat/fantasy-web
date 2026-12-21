import { render, screen } from '@testing-library/react';
import { createRoutesStub, useLocation, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { clientLoader as account } from '../account/account';
import { clientLoader as pricing } from '../pricing/pricing';

function Where() {
  const location = useLocation();
  return <p>{`${useNavigationType()} ${location.pathname + location.search + location.hash}`}</p>;
}

const stub = () =>
  createRoutesStub([
    { path: '/pricing', Component: () => null, loader: pricing },
    { path: '/account', Component: () => null, loader: account },
    { path: '/premium', Component: Where },
  ]);

/**
 * The plans and the subscription on them are one page now, and a finished checkout returns to
 * whatever URL it was given when it was created, which for anything already in flight is the old
 * one. So /pricing and /account still have to arrive at /premium, and arrive carrying
 * ?checkout=success: without it the page greets a new subscriber as a visitor and offers them a
 * second checkout. Angular's app.routes.spec.ts held its redirect to the same.
 */
describe('the old payment addresses', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  for (const path of ['/pricing', '/account']) {
    it(`sends ${path} to /premium, query string and all`, async () => {
      const Stub = stub();

      render(<Stub initialEntries={[`${path}?checkout=success`]} />);

      expect((await screen.findByText(/\/premium/)).textContent).toBe(
        'PUSH /premium?checkout=success',
      );
    });
  }

  // As Angular's router writes the address it redirects to: the query parsed and written again,
  // and the fragment left behind.
  it('writes the query as Angular wrote it, and leaves the fragment', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/pricing?from=a+b&tag=x&tag=y#plans']} />);

    expect((await screen.findByText(/\/premium/)).textContent).toBe(
      'PUSH /premium?from=a%20b&tag=x&tag=y',
    );
  });

  // Angular's router holds the query in an object it asks `Object.hasOwn` of, so these are keys
  // like any other there.
  it('carries a query key named after a method of Object like any other', async () => {
    const Stub = stub();

    render(<Stub initialEntries={['/pricing?constructor=x&toString=1&checkout=success']} />);

    expect((await screen.findByText(/\/premium/)).textContent).toBe(
      'PUSH /premium?constructor=x&toString=1&checkout=success',
    );
  });

  // Back from /premium would come back here, and be sent on again.
  it('takes the place of the address when the page was opened at it', async () => {
    window.history.replaceState(null, '', '/account/?checkout=success#plans');
    const Stub = stub();

    render(<Stub initialEntries={['/account/?checkout=success#plans']} />);

    expect((await screen.findByText(/\/premium/)).textContent).toBe(
      'REPLACE /premium?checkout=success',
    );
  });
});
