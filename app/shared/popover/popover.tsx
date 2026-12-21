import {
  cloneElement,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  useState,
} from 'react';
import { deferredModule } from '../defer';

/** Base UI's popover and its positioning, loaded the first time a popover trigger is drawn. */
const useParts = deferredModule(() => import('./popover-parts'));

/** Loads the popovers' code now, ahead of the first trigger drawn (and for specs). */
export const loadPopovers = useParts.load;

/** What the code around a popover can do to it: Angular's `#menu="appPopover"`. */
export interface PopoverHandle {
  open(): void;
  /** `restoreFocus` is for the caller that already knows where focus is going. */
  close(restoreFocus?: boolean): void;
  toggle(): void;
}

/** The trigger's own props, as far as the popover merges into them. */
export interface PopoverTriggerProps {
  readonly onClick?: (event: MouseEvent<HTMLElement>) => void;
  readonly onFocus?: (event: FocusEvent<HTMLElement>) => void;
  readonly onBlur?: (event: FocusEvent<HTMLElement>) => void;
  readonly [attribute: string]: unknown;
}

export interface PopoverProps {
  /** The element that opens the popover, a `<button type="button">`, which gets its ARIA. */
  readonly trigger: ReactElement<PopoverTriggerProps>;
  /** What the panel holds: Angular's `<ng-template>`, drawn only while it is open. */
  readonly children: ReactNode;
  /** Which edge of the trigger the panel lines up with: its end (the default) or its start. */
  readonly align?: 'start' | 'end';
  /**
   * What a screen reader calls the panel, where the trigger's own words do not say it: a trigger
   * whose text is the value picked ("15 Oct") names nothing. Unset, the trigger names the panel.
   */
  readonly label?: string;
  readonly handle?: Ref<PopoverHandle>;
}

/**
 * A panel of controls hanging off a small trigger: Angular's `[appPopover]` directive, on Base
 * UI's Popover. As the directive's:
 *
 * - a click on the trigger opens it and a second closes it; the trigger says which
 *   (`aria-expanded`) and that it opens a dialog (`aria-haspopup`);
 * - it sits under the trigger, 6px off it, lined up with the trigger's end (or start), above it
 *   where there is no room below, on the other edge where that edge would run off the window;
 * - the panel is a `dialog` named after `label`, else the trigger's text, else its `aria-label`,
 *   else "Menu", and takes the focus on opening: the control marked `data-popover-initial-focus`,
 *   else the first control, else the panel itself;
 * - Escape closes it, as does Enter in a field that holds a value (a number or a text field, not
 *   a search box), whose default it prevents so the trigger it refocuses is not clicked open
 *   again, and the focus goes back to the trigger when it was inside the panel; a press
 *   outside closes it and leaves the focus where the press put it; the focus leaving for the rest
 *   of the page closes it and is not pulled back;
 * - it follows a trigger that moves, and closes when the trigger leaves the window;
 * - a dialog clears every open popover on its way in (`openPopovers.closeAll()`).
 *
 * Base UI arrives with the first trigger drawn (`popover-parts.tsx`): until then the trigger is
 * drawn as it will be, a click on it opens the popover once the code is in, and a trigger with
 * the focus keeps it.
 */
export function Popover(props: PopoverProps) {
  const parts = useParts();
  const [openWhenLoaded, setOpenWhenLoaded] = useState(false);
  const [triggerFocused, setTriggerFocused] = useState(false);
  if (!parts) {
    const own = props.trigger.props;
    return cloneElement(props.trigger, {
      'aria-haspopup': 'dialog',
      'aria-expanded': false,
      onClick: (event: MouseEvent<HTMLElement>) => {
        own.onClick?.(event);
        setOpenWhenLoaded(true);
        void loadPopovers();
      },
      onFocus: (event: FocusEvent<HTMLElement>) => {
        own.onFocus?.(event);
        setTriggerFocused(true);
      },
      onBlur: (event: FocusEvent<HTMLElement>) => {
        own.onBlur?.(event);
        setTriggerFocused(false);
      },
    });
  }
  return <parts.Popover {...props} defaultOpen={openWhenLoaded} focusTrigger={triggerFocused} />;
}
