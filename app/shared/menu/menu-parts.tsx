import { Menu as BaseMenu } from '@base-ui/react/menu';
import { mergeProps } from '@base-ui/react/merge-props';
import { cloneElement, createContext, useContext, useEffect, useRef } from 'react';
import { AppLink } from '../link/app-link';
import type { MenuItemProps, MenuLinkItemProps, MenuProps } from './menu';
import styles from './menu.module.css';

/**
 * Where a dropdown opens, as CDK's `STANDARD_DROPDOWN_BELOW_POSITIONS` has it for Angular's
 * `cdkMenuTriggerFor`: below the trigger, its start edge on the trigger's, else above; on the
 * trigger's end edge where the start would run off the window. Flush with the trigger and the
 * window's edge, as CDK's overlay is (the gap under the trigger is the popup's own margin).
 */
const COLLISIONS = { side: 'flip', align: 'flip', fallbackAxisSide: 'none' } as const;

/** What an item reaches of the menu it is in. */
const MenuActions = createContext<{ readonly current: BaseMenu.Root.Actions | null }>({
  current: null,
});

/**
 * The menu itself, on Base UI's Menu, which `menu.tsx` loads once a menu is drawn: it and the
 * positioning under it are too heavy for the bundle every page loads first, a signed-out visitor
 * never opens a menu, and the trigger looks the same until it arrives. `menu.tsx` documents the
 * behaviour.
 */
export function Menu({
  trigger,
  className,
  children,
  defaultOpen = false,
  focusTrigger = false,
}: MenuProps & {
  /** Opened while this code was on its way: open, with the focus on the first item. */
  readonly defaultOpen?: boolean;
  /** The trigger drawn before this code arrived had the focus: this one takes it over. */
  readonly focusTrigger?: boolean;
}) {
  const actions = useRef<BaseMenu.Root.Actions>(null);
  const popup = useRef<HTMLDivElement>(null);
  const openedByPointer = useRef(false);
  const focusMovedOn = useRef(false);
  const triggerElement = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (defaultOpen) {
      const frame = requestAnimationFrame(() =>
        popup.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(),
      );
      return () => cancelAnimationFrame(frame);
    }
    if (focusTrigger) {
      triggerElement.current?.focus();
    }
    return undefined;
    // Once, for the trigger this replaced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <BaseMenu.Root
      defaultOpen={defaultOpen}
      modal={false}
      actionsRef={actions}
      // CDK moves the focus with the keys alone; a pointer over an item only paints its :hover.
      highlightItemOnHover={false}
      onOpenChange={(open, details) => {
        openedByPointer.current = open && details.reason === 'trigger-press';
        focusMovedOn.current =
          !open && (details.reason === 'outside-press' || details.reason === 'focus-out');
      }}
      onOpenChangeComplete={(open) => {
        // CDK focuses the first item however the menu was opened; Base UI does from the keyboard
        // only, and focuses the popup for a click. An item CSS hides at this width takes no
        // focus, which leaves it where it was, as in CDK.
        if (open && openedByPointer.current) {
          popup.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
        }
      }}
    >
      <BaseMenu.Trigger
        ref={triggerElement}
        // As Base UI renders an element given as `render` (its props, then the element's own),
        // with CDK's trigger attributes: `role="button"` and no `tabindex`. Base UI's `tabindex="0"`
        // would bring the trigger under the global `[tabindex]:not([tabindex="-1"]):focus-visible`
        // ring, which outweighs its own rules where Angular's did not (the avatar's went square).
        render={(props) => {
          const merged = mergeProps(props, trigger.props);
          return cloneElement(trigger, {
            ...merged,
            ref: props.ref,
            role: 'button',
            tabIndex: undefined,
          });
        }}
      />
      <BaseMenu.Portal>
        <BaseMenu.Positioner
          className={styles['positioner']}
          side="bottom"
          align="start"
          collisionAvoidance={COLLISIONS}
          collisionPadding={0}
        >
          <BaseMenu.Popup
            ref={popup}
            className={className}
            // CDK's menu has no name of its own; Base UI's would take the trigger's.
            aria-labelledby={undefined}
            // Back on the trigger once an item, Escape or the trigger closes the menu, as CDK's;
            // a click outside, or Tab, leaves the focus where it went.
            finalFocus={() => !focusMovedOn.current}
            onKeyDown={(event) => {
              // Shift+Tab leaves for whatever comes before the trigger, as CDK's menu does; Base UI
              // would stop on the trigger, so its handling is skipped, and the browser's own step
              // back from the trigger does it.
              if (event.key === 'Tab' && event.shiftKey) {
                event.preventBaseUIHandler();
                triggerElement.current?.focus();
              }
            }}
          >
            <MenuActions value={actions}>{children}</MenuActions>
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

/**
 * A `cdkMenuItem` link: Enter or a click follows it and closes the menu. Space closes the menu
 * without following it, as CDK's item does (it takes Space as activating the item, which for a
 * link is not a click).
 */
export function MenuLinkItem({ to, className, children, ...aria }: MenuLinkItemProps) {
  const actions = useContext(MenuActions);
  return (
    <BaseMenu.LinkItem
      closeOnClick
      className={className}
      render={<AppLink to={to} {...aria} />}
      onKeyDown={(event) => {
        if (event.key === ' ') {
          event.preventDefault();
          actions.current?.close();
        }
      }}
    >
      {children}
    </BaseMenu.LinkItem>
  );
}

/** A `cdkMenuItem` button: Enter, Space or a click runs it and closes the menu. */
export function MenuItem({ className, onClick, children }: MenuItemProps) {
  return (
    <BaseMenu.Item
      nativeButton
      render={<button type="button" />}
      className={className}
      onClick={onClick}
    >
      {children}
    </BaseMenu.Item>
  );
}
