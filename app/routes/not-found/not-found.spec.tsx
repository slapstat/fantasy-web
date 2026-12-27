import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderAt } from '../../testing/render-at';
import type { Route } from './+types/not-found';
import NotFound, { clientLoader } from './not-found';

// Every address is React's, whichever route route-owners.json gives back to Angular one day:
// leave-for-angular.spec.ts holds what the page does with an address of Angular's.
vi.mock('../../../src/app/shared/route-owners', async (original) => ({
  ...(await original<typeof import('../../../src/app/shared/route-owners')>()),
  isReactPage: () => true,
}));

const load = (path: string) =>
  clientLoader({
    request: new Request(`http://localhost${path}`),
  } as unknown as Route.ClientLoaderArgs);

/** Angular's not-found.spec.ts, and what Angular's router did with the address before it. */
describe('NotFound', () => {
  it('says the page is not found and offers the way back', () => {
    renderAt(<NotFound />, '/no-such-page');

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found');
    expect(screen.getByRole('link', { name: 'Go to the home page' }).getAttribute('href')).toBe(
      '/',
    );
  });

  it('is drawn for any address with no page', () => {
    expect(load('/no-such-page')).toBeNull();
    expect(load('/index.html/x')).toBeNull();
  });

  it.each([
    ['/index.html', '/'],
    ['/register/index.html', '/register'],
  ])("opens the page itself at its document's name: %s", (path, page) => {
    let turnedAway: unknown;
    try {
      void load(path);
    } catch (response) {
      turnedAway = response;
    }

    expect((turnedAway as Response).headers.get('Location')).toBe(page);
  });
});
