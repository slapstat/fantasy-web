import {
  cloneElement,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useState,
} from 'react';
import { deferredModule } from '../defer';

/** Base UI's menu and its positioning, loaded the first time a menu is drawn. */
const useParts = deferredModule(() => import('./menu-parts'));

/** Loads the menus' code now, ahead of the first menu drawn (and for specs). */
export const loadMenus = useParts.load;

export interface MenuProps {
  /** The element that opens the menu, a `<button type="button">`, which gets the menu's ARIA. */
  readonly trigger: ReactElement<Record<string, unknown>>;
  /** The menu's own classes: the element Angular marks `cdkMenu`. */
  readonly className?: string;
  readonly children: ReactNode;
}

/**
 * A dropdown menu of links and actions: Angular's `cdkMenuTriggerFor` with its `cdkMenu`, on
 * Base UI's Menu. As CDK's: a click, Enter, Space or ArrowDown on the trigger opens it with the
 * focus on its first item (ArrowUp, on its last), the arrows move through it and wrap, Home and
 * End jump, Escape closes it and returns to the trigger, a click outside closes it, an item
 * closes it when activated, and Tab leaves it closed; a pointer over an item moves nothing. Nothing
 * else on the page is blocked or stops scrolling while it is open.
 *
 * Base UI arrives when the first menu is drawn (`menu-parts.tsx`): until then the trigger is drawn
 * as it will be, a click or an arrow on it opens the menu once the code is in (and asks for the
 * code again, should it have failed), and a trigger with the focus keeps it.
 */
export function Menu(props: MenuProps) {
  const parts = useParts();
  const [openWhenLoaded, setOpenWhenLoaded] = useState(false);
  const [triggerFocused, setTriggerFocused] = useState(false);
  if (!parts) {
    const open = () => {
      setOpenWhenLoaded(true);
      void loadMenus();
    };
    return cloneElement(props.trigger, {
      role: 'button',
      'aria-haspopup': 'menu',
      'aria-expanded': false,
      onClick: open,
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          open();
        }
      },
      onFocus: () => setTriggerFocused(true),
      onBlur: () => setTriggerFocused(false),
    });
  }
  return <parts.Menu {...props} defaultOpen={openWhenLoaded} focusTrigger={triggerFocused} />;
}

export interface MenuLinkItemProps {
  /** The address as `routerHref` writes it. */
  readonly to: string;
  readonly className?: string;
  readonly 'aria-current'?: 'page';
  readonly children: ReactNode;
}

/**
 * A `cdkMenuItem` link: Enter or a click follows it and closes the menu. Space closes the menu
 * without following it, as CDK's item does.
 */
export function MenuLinkItem(props: MenuLinkItemProps) {
  const parts = useParts();
  return parts && <parts.MenuLinkItem {...props} />;
}

export interface MenuItemProps {
  readonly className?: string;
  readonly onClick: () => void;
  readonly children: ReactNode;
}

/** A `cdkMenuItem` button: Enter, Space or a click runs it and closes the menu. */
export function MenuItem(props: MenuItemProps) {
  const parts = useParts();
  return parts && <parts.MenuItem {...props} />;
}
