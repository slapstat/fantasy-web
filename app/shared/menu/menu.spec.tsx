import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { renderAt } from '../../testing/render-at';
import { loadMenus, Menu, MenuItem, MenuLinkItem } from './menu';

function setup() {
  const signOut = vi.fn();
  const rendered = renderAt(
    <>
      <Menu
        className="nav-menu"
        trigger={
          <button type="button" className="nav-trigger">
            Open
          </button>
        }
      >
        <MenuLinkItem to="/terms" className="nav-menu-item">
          Terms
        </MenuLinkItem>
        <MenuLinkItem to="/privacy" className="nav-menu-item" aria-current="page">
          Privacy
        </MenuLinkItem>
        <MenuItem className="nav-menu-item" onClick={signOut}>
          Sign Out
        </MenuItem>
      </Menu>
      <a href="/after">After</a>
    </>,
    '/privacy',
  );
  const trigger = screen.getByRole('button', { name: 'Open' });
  return { ...rendered, signOut, trigger };
}

const menu = () => screen.queryByRole('menu');
const item = (name: string) => screen.getByRole('menuitem', { name });

describe('Menu', () => {
  // The menus' code arrives once a menu is drawn (menu-parts.tsx); these specs start once it has.
  beforeAll(async () => {
    await loadMenus();
  });

  it('draws its trigger alone in a page rendered at build time, marked as opening a menu', () => {
    const html = renderToString(
      <Menu trigger={<button type="button">Open</button>}>
        <MenuItem onClick={() => undefined}>Sign Out</MenuItem>
      </Menu>,
    );

    expect(html).toBe(
      '<button type="button" role="button" aria-haspopup="menu" aria-expanded="false">Open</button>',
    );
  });

  // A tabindex would put the trigger under styles.css's `[tabindex]` focus ring, which outweighs
  // the trigger's own rules; CDK's trigger has none, and says role="button".
  it("draws its trigger with CDK's attributes", () => {
    const { trigger } = setup();

    expect(trigger.getAttribute('role')).toBe('button');
    expect(trigger.hasAttribute('tabindex')).toBe(false);
  });

  it('gives the menu no name of its own, as CDK does', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);

    await waitFor(() => expect(menu()).not.toBeNull());
    expect(menu()?.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('marks its trigger as opening a menu, and says whether it is open', async () => {
    const { trigger } = setup();
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await userEvent.click(trigger);

    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('true'));
    expect(menu()?.className).toBe('nav-menu');
  });

  it('opens on a click with its first item focused, and a second click closes it', async () => {
    const { trigger } = setup();

    await userEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(item('Terms')));

    await userEvent.click(trigger);
    await waitFor(() => expect(menu()).toBeNull());
  });

  it.each(['{Enter}', ' ', '{ArrowDown}'])(
    'opens from the keyboard (%s) at its first item',
    async (key) => {
      const { trigger } = setup();
      trigger.focus();

      await userEvent.keyboard(key);

      await waitFor(() => expect(document.activeElement).toBe(item('Terms')));
    },
  );

  it('moves through its items with the arrows, wrapping at either end, and jumps with Home and End', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(item('Terms')));

    for (const [key, focused] of [
      ['{ArrowDown}', 'Privacy'],
      ['{ArrowDown}', 'Sign Out'],
      ['{ArrowDown}', 'Terms'],
      ['{ArrowUp}', 'Sign Out'],
      ['{Home}', 'Terms'],
      ['{End}', 'Sign Out'],
    ]) {
      await userEvent.keyboard(key);
      await waitFor(() => expect(document.activeElement, key).toBe(item(focused)));
    }
  });

  it('closes on Escape and gives the focus back to its trigger', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(item('Terms')));

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(menu()).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  // CDK leaves the focus where the click put it, and gives it back to the trigger otherwise.
  it('closes on a click outside it, leaving the focus where the click put it', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await waitFor(() => expect(menu()).not.toBeNull());

    await userEvent.click(document.body);

    await waitFor(() => expect(menu()).toBeNull());
    expect(document.activeElement).toBe(document.body);
  });

  // Shift+Tab is pinned in e2e/characterization/shell.e2e.ts: it leans on the browser's own step
  // back from the trigger, which user-event takes from where the key was pressed.
  it('closes when the focus leaves it with Tab', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(item('Terms')));

    await userEvent.tab();

    await waitFor(() => expect(menu()).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'After' }));
  });

  it('runs an action item and closes, giving the focus back to its trigger', async () => {
    const { trigger, signOut } = setup();
    await userEvent.click(trigger);

    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign Out' }));

    expect(signOut).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(menu()).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('follows a link item on a click or Enter, and closes', async () => {
    const { trigger, where } = setup();
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Terms' }));

    expect(where.current).toBe('/terms');
    await waitFor(() => expect(menu()).toBeNull());

    await userEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(item('Terms')));
    await userEvent.keyboard('{ArrowDown}{Enter}');

    expect(where.current).toBe('/privacy');
    await waitFor(() => expect(menu()).toBeNull());
  });

  // CDK's item takes Space as activating it, which for a link closes the menu and follows
  // nothing: a quirk kept for parity.
  it('closes on Space over a link item without following it', async () => {
    const { trigger, where } = setup();
    await userEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(item('Terms')));

    await userEvent.keyboard(' ');

    await waitFor(() => expect(menu()).toBeNull());
    expect(where.current).toBe('/privacy');
    expect(document.activeElement).toBe(trigger);
  });

  it('renders each link item as a link with its address and classes', async () => {
    const { trigger } = setup();
    await userEvent.click(trigger);

    const privacy = await screen.findByRole('menuitem', { name: 'Privacy' });
    expect(privacy.tagName).toBe('A');
    expect(privacy.getAttribute('href')).toBe('/privacy');
    expect(privacy.getAttribute('aria-current')).toBe('page');
    expect(privacy.className).toBe('nav-menu-item');
    expect(item('Sign Out').tagName).toBe('BUTTON');
    expect(item('Sign Out').getAttribute('type')).toBe('button');
  });
});
