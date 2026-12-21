import {
  cloneElement,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import { deferredModule } from '../defer';
import { followAnchor } from '../popover/follow-anchor';
import { useDescription } from './description';

/** A tooltip's content: one sentence, or a list when it explains several things side by side. */
export type TooltipText = string | readonly string[];

/** Base UI's tooltip and its positioning, loaded the first time a tooltip is drawn. */
const useParts = deferredModule(() => import('./tooltip-parts'));

/** Loads the tooltips' code now, ahead of the first one drawn (and for specs). */
export const loadTooltips = useParts.load;

/** What a trigger can do to its own tooltip: Angular's `#tip="appTooltip"`. */
export interface TooltipHandle {
  show(): void;
  hide(): void;
  toggle(): void;
}

/** The trigger's own props, as far as the tooltip merges into them. */
interface TriggerProps {
  readonly ref?: Ref<HTMLElement>;
  readonly onMouseEnter?: (event: MouseEvent<HTMLElement>) => void;
  readonly onMouseLeave?: (event: MouseEvent<HTMLElement>) => void;
  readonly onFocus?: (event: FocusEvent<HTMLElement>) => void;
  readonly onBlur?: (event: FocusEvent<HTMLElement>) => void;
  readonly onClick?: (event: MouseEvent<HTMLElement>) => void;
  readonly 'aria-describedby'?: string;
  readonly 'aria-label'?: string;
}

export interface TooltipProps {
  readonly text: TooltipText | null;
  /**
   * Whether activating the trigger dismisses the bubble. It should: a tap synthesises a hover but
   * never a leave, so on a phone a tooltip opened by tapping a button stays painted over whatever
   * that button just opened. Off for a trigger where the tap is what opens the tooltip in the
   * first place: see `HelpTip`.
   */
  readonly dismissOnClick?: boolean;
  /** `show`, `hide` and `toggle`, for a trigger whose own click toggles the tip (`HelpTip`). */
  readonly handle?: Ref<TooltipHandle>;
  /** The element the tip explains, which gets the hover, the focus and the description. */
  readonly children: ReactElement<TriggerProps>;
  /**
   * Handed on to the trigger, as is any other prop the tooltip is given: a popover's trigger can
   * be a tooltip's (`<Popover trigger={<Tooltip …><button /></Tooltip>}>`), as Angular puts both
   * directives on one button.
   */
  readonly ref?: Ref<HTMLElement>;
  readonly [passed: string]: unknown;
}

/**
 * A short explanation on hover or focus: Angular's `[appTooltip]` directive. As it does, the
 * bubble shows at once when the pointer enters the trigger or anything inside it takes the focus,
 * and goes when the pointer leaves or the focus does, or when the trigger is clicked (unless
 * `dismissOnClick` is off). It sits centred above the trigger, below it where there is no room
 * above, and is nudged along the window's edge to stay in it; it follows a trigger that moves and
 * goes when the trigger leaves the window. Escape leaves it alone, as CDK's does. The trigger is
 * described by the text for a screen reader whether the bubble shows or not, by a hidden element
 * at the end of the page as CDK's `AriaDescriber` writes one, unless its own `aria-label` says the
 * same already.
 *
 * Base UI arrives with the first tooltip drawn (`tooltip-parts.tsx`): a hover before it has is
 * answered once it is in.
 */
export function Tooltip({
  text,
  dismissOnClick = true,
  handle,
  children,
  ref,
  ...passed
}: TooltipProps) {
  const parts = useParts();
  const plain = plainText(text);
  const [open, setOpen] = useState(false);
  /** The trigger, which the bubble is placed by and follows. */
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const ownRef = children.props.ref;
  const given = handedOn(passed, children.props);
  const own: TriggerProps = { ...children.props, ...given };
  // The trigger's own ref, and one handed to the tooltip, still get the element beside its own.
  const triggerRef = useCallback(
    (element: HTMLElement | null) => {
      setAnchor(element);
      assignRef(ownRef, element);
      assignRef(ref, element);
    },
    [ownRef, ref],
  );

  // A tip whose text is cleared hides, and stays hidden when text comes back, as the directive's.
  if (open && plain === null) {
    setOpen(false);
  }

  const show = useCallback(() => {
    if (plain !== null) {
      setOpen(true);
    }
  }, [plain]);
  const hide = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => {
    if (open) {
      setOpen(false);
    } else {
      show();
    }
  }, [open, show]);
  useImperativeHandle(handle, () => ({ show, hide, toggle }), [show, hide, toggle]);

  // The hover is the browser's own, as the directive's host listener is: React does not call an
  // `onMouseEnter` on a disabled button, select or input, where the browser still fires one and
  // Angular showed the tip ("Previous page" on a first page, a disabled select saying why).
  useEffect(() => {
    if (!anchor) {
      return undefined;
    }
    anchor.addEventListener('mouseenter', show);
    anchor.addEventListener('mouseleave', hide);
    return () => {
      anchor.removeEventListener('mouseenter', show);
      anchor.removeEventListener('mouseleave', hide);
    };
  }, [anchor, show, hide]);

  // A row that moves under a resting pointer fires no mouseleave: the bubble follows its trigger,
  // and goes with it when the trigger leaves the screen.
  useEffect(() => {
    if (!open || !anchor) {
      return undefined;
    }
    return followAnchor(anchor, hide);
  }, [open, hide, anchor]);

  // As CDK's `AriaDescriber`: no description for a tip that says nothing, or that says only what
  // the trigger's own label does, which a screen reader would read twice.
  const label = own['aria-label']?.trim();
  const said = plain?.trim();
  const description = useDescription(said && said !== label ? plain : null);
  // cloneElement only hands `triggerRef` to the element as its ref: nothing reads a ref in render.
  // eslint-disable-next-line react-hooks/refs
  const trigger = cloneElement(children, {
    ...given,
    ref: triggerRef,
    onFocus: (event: FocusEvent<HTMLElement>) => {
      own.onFocus?.(event);
      show();
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      own.onBlur?.(event);
      hide();
    },
    // For a trigger that must also answer a tap: a touch device fires no hover, and Safari does
    // not focus a button when it is tapped, so neither listener above ever runs there.
    onClick: (event: MouseEvent<HTMLElement>) => {
      own.onClick?.(event);
      if (dismissOnClick) {
        hide();
      }
    },
    'aria-describedby': joinIds(own['aria-describedby'], description.id),
  });

  return (
    <>
      {trigger}
      {description.element}
      {open && plain !== null && parts && (
        <parts.TooltipBubble anchor={anchor} text={text as TooltipText} />
      )}
    </>
  );
}

/** The tip as one line: what a screen reader announces, and empty when there is nothing to show. */
export function plainText(text: TooltipText | null): string | null {
  const flat = typeof text === 'string' ? text : (text ?? []).join(' ');
  return flat || null;
}

/**
 * The props handed to the tooltip, as the trigger is to get them: the trigger's own win, and a
 * handler both have runs the trigger's first, as Base UI's `mergeProps` orders them.
 */
function handedOn(passed: Record<string, unknown>, own: TriggerProps): Record<string, unknown> {
  type Handler = (...args: unknown[]) => void;
  const handed: Record<string, unknown> = {};
  for (const [key, given] of Object.entries(passed)) {
    const mine = (own as Record<string, unknown>)[key];
    if (/^on[A-Z]/.test(key) && typeof given === 'function' && typeof mine === 'function') {
      handed[key] = (...args: unknown[]) => {
        (mine as Handler)(...args);
        (given as Handler)(...args);
      };
    } else if (mine === undefined) {
      handed[key] = given;
    }
  }
  return handed;
}

function joinIds(...ids: readonly (string | undefined)[]): string | undefined {
  const joined = ids.filter(Boolean).join(' ');
  return joined || undefined;
}

/** Points `ref` at `node`, whichever kind of ref it is. */
function assignRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === 'function') {
    ref(node);
  } else if (ref) {
    ref.current = node;
  }
}
