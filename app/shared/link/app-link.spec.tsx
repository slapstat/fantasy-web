import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { beforeLeavingForAngular } from '../../coexistence/before-leaving';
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
  // The landing page, which stays Angular's until wave 12 (`/draft`, the page used here first, moved
  // in wave 11a).
  it("leaves a link to one of Angular's pages to the browser", () => {
    renderAt(
      <AppLink to="/?from=%2Fprivacy" className="x">
        SlapStat
      </AppLink>,
      '/privacy',
    );
    const link = screen.getByRole('link', { name: 'SlapStat' });

    expect(link.getAttribute('href')).toBe('/?from=%2Fprivacy');
    expect(link.className).toBe('x');
    // A plain anchor: clicking it is the browser's to handle, which jsdom does not do.
    expect(link.outerHTML).toBe('<a href="/?from=%2Fprivacy" class="x">SlapStat</a>');
  });

  // The editor's save waiting on its debounce: a page load would cut it off, so the press goes to
  // the catch-all, which finishes the work and then loads the page (`routes/other-app.tsx`).
  it("takes a link to one of Angular's pages through the router while a page has work to finish", async () => {
    const done = beforeLeavingForAngular.add(() => Promise.resolve());
    try {
      const { where } = renderAt(<AppLink to="/?from=%2Fprivacy">SlapStat</AppLink>, '/privacy');

      await userEvent.click(screen.getByRole('link', { name: 'SlapStat' }));

      expect(where.current).toBe('/?from=%2Fprivacy');
    } finally {
      done();
    }
  });

  it('leaves a press that opens another tab to the browser, work or not', async () => {
    const done = beforeLeavingForAngular.add(() => Promise.resolve());
    try {
      const { where } = renderAt(<AppLink to="/?from=%2Fprivacy">SlapStat</AppLink>, '/privacy');

      // A Ctrl+click: the browser opens the link in another tab, and this one stays.
      const user = userEvent.setup();
      await user.keyboard('{Control>}');
      await user.click(screen.getByRole('link', { name: 'SlapStat' }));
      await user.keyboard('{/Control}');

      expect(where.current).toBe('/privacy');
    } finally {
      done();
    }
  });
});
