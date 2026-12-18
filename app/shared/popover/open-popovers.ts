export interface ClosablePopover {
  close(restoreFocus?: boolean): void;
}

const open = new Set<ClosablePopover>();

/**
 * The popovers currently on screen, so a dialog can clear them before it takes over: Angular's
 * `OpenPopovers`, whose comment tells why (a menu whose own control opens a dialog has no reason
 * of its own to close, and would hang over the dialog it raised).
 */
export const openPopovers = {
  add(popover: ClosablePopover): void {
    open.add(popover);
  },
  remove(popover: ClosablePopover): void {
    open.delete(popover);
  },
  /** Focus is about to belong to the dialog, so it is not restored to the trigger. */
  closeAll(): void {
    for (const popover of [...open]) {
      popover.close(false);
    }
  },
};
