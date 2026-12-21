import { mergeProps } from '@base-ui/react/merge-props';
import { Popover as BasePopover } from '@base-ui/react/popover';
import {
  cloneElement,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { followAnchor } from './follow-anchor';
import { openPopovers } from './open-popovers';
import type { PopoverProps } from './popover';
import styles from './popover.module.css';

const FOCUSABLE_SELECTOR =
  'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

const INITIAL_FOCUS_SELECTOR = '[data-popover-initial-focus]:not([disabled])';

// A field that holds a value, as opposed to one that filters a list: a search box keeps its menu
// open on Enter, because the list under it is what the user came for.
const VALUE_FIELD_SELECTOR = 'input[type="number"], input[type="text"], input:not([type])';

/**
 * Where the panel goes, as CDK's positions for Angular's `appPopover`: under the trigger and 6px
 * off it, lined up with its end (or start); above it where there is no room below; on the other
 * edge where that one would run off the window. Flush with the window's edge, as CDK's overlay is.
 */
const COLLISIONS = { side: 'flip', align: 'flip', fallbackAxisSide: 'none' } as const;

/**
 * The popover itself, on Base UI's Popover, which `popover.tsx` loads once a trigger is drawn;
 * `popover.tsx` documents the behaviour.
 */
export function Popover({
  trigger,
  children,
  align = 'end',
  label,
  handle,
  defaultOpen = false,
  focusTrigger = false,
}: PopoverProps & {
  /** Opened while this code was on its way. */
  readonly defaultOpen?: boolean;
  /** The trigger drawn before this code arrived had the focus: this one takes it over. */
  readonly focusTrigger?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const triggerElement = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  /** Whether the close under way puts the focus back on the trigger. */
  const restoreFocus = useRef(false);
  const latestLabel = useRef(label);
  useLayoutEffect(() => {
    latestLabel.current = label;
  });
  // Named when it opens, from the trigger as it is then: an icon-only trigger's aria-label is the
  // only thing saying which column it belongs to. Once, as the directive names it, not again when
  // the trigger's text changes under an open panel.
  const panelRef = useCallback((element: HTMLDivElement | null) => {
    if (element && element !== panel.current) {
      element.setAttribute('aria-label', panelLabel(latestLabel.current, triggerElement.current));
    }
    panel.current = element;
  }, []);

  useEffect(() => {
    if (focusTrigger && !defaultOpen) {
      triggerElement.current?.focus();
    }
    // Once, for the trigger this replaced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = useCallback((restore = true) => {
    // Only pull focus back when it is inside the popover; closing on an outside click must leave
    // focus wherever the click put it.
    restoreFocus.current = restore && !!panel.current?.contains(document.activeElement);
    setOpen(false);
  }, []);
  const show = useCallback(() => setOpen(true), []);
  const popover = useMemo(
    () => ({ open: show, close, toggle: () => (open ? close() : show()) }),
    [open, show, close],
  );
  useImperativeHandle(handle, () => popover, [popover]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const entry = { close };
    openPopovers.add(entry);
    // Moved, hidden or scrolled away under an open panel: close with it rather than float on with
    // nothing to point at. Focus is not sent after a trigger that has left the window, which would
    // scroll the page back to it.
    const stopFollowing = triggerElement.current
      ? followAnchor(triggerElement.current, () => close(false))
      : () => undefined;
    // The keys CDK's overlay hears on the page's body, wherever the focus is, as the directive's
    // `keydownEvents()`. Escape stops there, so a dialog the popover sits in (listening on the
    // document) stays open, and Base UI's own Escape (also on the document) never runs.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      } else if (
        // Every field in a popover saves as it is typed, so nothing on screen says the value is
        // in. Enter is how a user says "done".
        event.key === 'Enter' &&
        !event.isComposing &&
        (event.target as Element).matches(VALUE_FIELD_SELECTOR)
      ) {
        // The Enter is spent on closing, as the directive's is: a focused trigger answers the
        // keypress that follows the keydown with a click, which would open the panel again. Base
        // UI hands the focus back a frame after the close, once the keypress has gone to the
        // field, so only that timing kept this one shut until now.
        event.preventDefault();
        close();
      }
    };
    document.body.addEventListener('keydown', onKeyDown);
    return () => {
      openPopovers.remove(entry);
      stopFollowing();
      document.body.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  return (
    <BasePopover.Root
      open={open}
      modal={false}
      onOpenChange={(next, details) => {
        if (next) {
          show();
        } else if (
          details.reason === 'outside-press' &&
          (details.event.type === 'touchmove' || details.event.type === 'touchend')
        ) {
          // A finger dragged across the page is a scroll, not a press: CDK closes on an outside
          // click only, which a scroll never fires, so the panel stays and follows its trigger.
          details.cancel();
        } else if (details.reason === 'outside-press' || details.reason === 'focus-out') {
          // Focus is already on its way somewhere else, so this close must not restore it.
          close(false);
        } else {
          close();
        }
      }}
    >
      <BasePopover.Trigger
        ref={triggerElement as RefObject<HTMLButtonElement | null>}
        // As Base UI renders an element given as `render` (its props, then the element's own),
        // without the `tabindex` Base UI adds: Angular's trigger has none, and one would bring it
        // under the global `[tabindex]:not([tabindex="-1"]):focus-visible` ring.
        render={(props) => {
          const merged = mergeProps(props, trigger.props);
          return cloneElement(trigger, {
            ...merged,
            ref: props.ref,
            tabIndex: trigger.props['tabIndex'],
          });
        }}
      />
      <BasePopover.Portal>
        <BasePopover.Positioner
          className={styles['positioner']}
          side="bottom"
          align={align}
          sideOffset={6}
          collisionAvoidance={COLLISIONS}
          collisionPadding={0}
        >
          <BasePopover.Popup
            ref={panelRef}
            className={`app-popover-panel ${styles['pane']}`}
            tabIndex={-1}
            // A menu of one choice among several opens on the choice already made, as a native
            // radio group does: it marks that control itself, and the first control is the
            // fallback, then the panel.
            initialFocus={() =>
              panel.current?.querySelector<HTMLElement>(INITIAL_FOCUS_SELECTOR) ??
              panel.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
              panel.current
            }
            finalFocus={() => {
              const target = triggerElement.current;
              return restoreFocus.current && target?.isConnected ? target : false;
            }}
            // Focus leaving for the rest of the page closes the panel, as the directive's
            // focusout listener does, wherever it goes (Base UI's own focus-out close answers only
            // a Tab through its focus guards). It is on its way somewhere else already, so the
            // close must not pull it back to the trigger.
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (
                next &&
                !panel.current?.contains(next) &&
                !triggerElement.current?.contains(next)
              ) {
                close(false);
              }
            }}
          >
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}

function panelLabel(label: string | undefined, trigger: HTMLElement | null): string {
  return label || trigger?.textContent?.trim() || trigger?.getAttribute('aria-label') || 'Menu';
}
