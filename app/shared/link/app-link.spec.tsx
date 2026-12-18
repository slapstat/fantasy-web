import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderAt } from '../../testing/render-at';
import { AppLink } from './app-link';

describe('AppLink', () => {
  it("follows a link to one of React's pages inside the app", async () => {
    const { where } = renderAt(<AppLink to="/terms#refunds">Terms</AppLink>, '/privacy');
    const link = screen.getByRole('link', { name: 'Terms' });

    expect(link.getAttribute('href')).toBe('/terms#refunds');
    await userEvent.click(link);

    expect(where.current).toBe('/terms#refunds');
  });

  // Angular serves it, so only a page load reaches it: nginx hands the address to Angular's build.
  it("leaves a link to one of Angular's pages to the browser", () => {
    renderAt(
      <AppLink to="/premium?from=%2Fprivacy" className="x">
        Premium
      </AppLink>,
      '/privacy',
    );
    const link = screen.getByRole('link', { name: 'Premium' });

    expect(link.getAttribute('href')).toBe('/premium?from=%2Fprivacy');
    expect(link.className).toBe('x');
    // A plain anchor: clicking it is the browser's to handle, which jsdom does not do.
    expect(link.outerHTML).toBe('<a href="/premium?from=%2Fprivacy" class="x">Premium</a>');
  });
});
