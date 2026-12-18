import { render } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { signIn } from '../../testing/session';
import { LazyUnverifiedBanner } from './lazy-unverified-banner';

describe('LazyUnverifiedBanner', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('draws the nudge for a signed-in account that has not verified its address', async () => {
    signIn({ emailVerified: false });
    const { findByRole } = render(<LazyUnverifiedBanner />);

    // The banner's module loads on demand, which under a full run's load can take a while.
    const banner = await findByRole('status', {}, { timeout: 10_000 });

    expect(banner.className).toContain('unverified-banner');
  });

  it('loads nothing for a verified account', async () => {
    signIn({ emailVerified: true });
    const { container } = render(<LazyUnverifiedBanner />);
    await settle();

    expect(container.innerHTML).toBe('<app-lazy-unverified-banner></app-lazy-unverified-banner>');
  });

  it('loads nothing for a signed-out visitor', async () => {
    const { container } = render(<LazyUnverifiedBanner />);
    await settle();

    expect(container.innerHTML).toBe('<app-lazy-unverified-banner></app-lazy-unverified-banner>');
  });

  // A page rendered at build time is signed out; a reader who is not gets the nudge once it runs.
  it('leaves the nudge out of a page rendered at build time', () => {
    signIn({ emailVerified: false });

    expect(renderToString(<LazyUnverifiedBanner />)).toBe(
      '<app-lazy-unverified-banner></app-lazy-unverified-banner>',
    );
  });
});
