import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  it('opens once the code is in when asked for with an arrow, at its first item', async () => {
    renderAt(
      <Menu trigger={<button type="button">Open</button>}>
        <MenuLinkItem to="/terms">Terms</MenuLinkItem>
        <MenuLinkItem to="/privacy">Privacy</MenuLinkItem>
      </Menu>,
      '/privacy',
    );
    const early = screen.getByRole('button', { name: 'Open' });
    expect(early.getAttribute('aria-haspopup')).toBe('menu');
    expect(early.getAttribute('aria-expanded')).toBe('false');
    early.focus();

    await userEvent.keyboard('{ArrowDown}');
    expect(screen.queryByRole('menu')).toBeNull();
    await act(async () => {
      arrival.resolve();
      await arrival.promise;
    });

    // Base UI's module loads under a full run's load too, which can take a while.
    await waitFor(
      () => expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Terms' })),
      { timeout: 10_000 },
    );
  });
});
