import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderAt } from '../../testing/render-at';
import { Menu, MenuLinkItem } from './menu';

/** Holds Base UI's half of the menu back until a test lets it through. */
const arrival = vi.hoisted(() => Promise.withResolvers<void>());

vi.mock('./menu-parts', async (importOriginal) => {
  await arrival.promise;
  return importOriginal();
});

/** A menu drawn before its code has arrived, as it is for a moment after a page opens. */
describe('Menu, before its code has arrived', () => {
  it('hands the focus its trigger had to the one that replaces it', async () => {
    renderAt(
      <Menu trigger={<button type="button">Open</button>}>
        <MenuLinkItem to="/terms">Terms</MenuLinkItem>
      </Menu>,
      '/privacy',
    );
    const early = screen.getByRole('button', { name: 'Open' });
    early.focus();

    await act(async () => {
      arrival.resolve();
      await arrival.promise;
    });

    // Base UI's module loads under a full run's load too, which can take a while.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open' })).not.toBe(early), {
      timeout: 10_000,
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
