import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

export interface DialogProps {
  /** The id of the dialog's heading, which names it. */
  readonly labelledBy: string;
  /** The backdrop's classes, from the dialog's own stylesheet (`dialog-backdrop`). */
  readonly backdropClassName: string;
  /** The card's classes, from the dialog's own stylesheet (`dialog-card`). */
  readonly className: string;
  /**
   * What Escape does, anywhere on the page while the dialog is open; nothing when unset, for a
   * dialog Escape does not close (the share dialog's Close button does).
   */
  readonly onEscape?: () => void;
  /**
   * Where the focus goes when the dialog opens. Unset, it stays where it was, as Angular's
   * dialogs leave it: none of them moves it in.
   */
  readonly initialFocus?: RefObject<HTMLElement | null>;
  /** Whether the focus goes back to where it was when the dialog closes; only with `initialFocus`. */
  readonly returnFocus?: boolean;
  readonly children: ReactNode;
}

/**
 * A modal dialog as Angular's are built, by hand in each component: a backdrop dimming the page
 * and a card on it, `role="dialog"` with `aria-modal` and its heading for a name, drawn where it
 * is declared (no portal, as Angular's are in the component's own template). As Angular's:
 *
 * - a click on the backdrop does nothing (`check-backdrop-clicks.sh`): a dialog closes by its
 *   own buttons, and by Escape where it says so (`onEscape`, on the whole document, as
 *   `(document:keydown.escape)`);
 * - the focus is not moved in, trapped, or returned unless asked (`initialFocus`,
 *   `returnFocus`), and the page behind does not stop scrolling.
 */
export function Dialog({
  labelledBy,
  backdropClassName,
  className,
  onEscape,
  initialFocus,
  returnFocus = false,
  children,
}: DialogProps) {
  const latestEscape = useRef(onEscape);
  useLayoutEffect(() => {
    latestEscape.current = onEscape;
  });
  const escapes = onEscape !== undefined;

  useEffect(() => {
    if (!escapes) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      // `keydown.escape` in Angular: Escape on its own, with no modifier held.
      if (
        event.key === 'Escape' &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey
      ) {
        latestEscape.current?.();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [escapes]);

  useEffect(() => {
    const target = initialFocus?.current;
    if (!target) {
      return undefined;
    }
    const opener = document.activeElement;
    target.focus();
    return () => {
      if (returnFocus && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
      }
    };
    // Once, as the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={backdropClassName}>
      <div className={className} role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {children}
      </div>
    </div>
  );
}
