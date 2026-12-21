import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { openPopovers } from '../popover/open-popovers';
import { SyncWarningDialog, type SyncWarningDialogProps } from './sync-warning-dialog';

// Angular's sync-warning-dialog.spec.ts, case for case, and what the port had to rebuild: the
// Escape heard on the card, and the popovers cleared on the way in.

describe('SyncWarningDialog', () => {
  const renderAsking = (handlers: Partial<SyncWarningDialogProps> = {}) =>
    render(
      <SyncWarningDialog
        leagueName="HHL"
        subject="draft"
        change="a pick"
        cancelLabel="Leave the pick and stay in sync"
        confirmLabel="Change the pick"
        {...handlers}
      />,
    );

  it('names the league, the draft and the change', () => {
    const text = renderAsking().container.textContent;

    expect(text).toContain('Changing a pick will disconnect this draft from');
    expect(text).toContain('HHL');
  });

  it('cancels from the cross and its second button, and goes on from the first', async () => {
    const events: string[] = [];
    const { container } = renderAsking({
      onCancelled: () => events.push('cancelled'),
      onConfirm: () => events.push('confirm'),
    });

    const close = container.querySelector('.dialog-close') as HTMLButtonElement;
    // Labelled, because a bare cross elsewhere in the app means "never mind": here it keeps the league.
    expect(close.getAttribute('aria-label')).toEqual('Leave the pick and stay in sync');
    await userEvent.click(close);
    await userEvent.click(container.querySelector('.btn-secondary') as HTMLButtonElement);
    await userEvent.click(container.querySelector('.btn-primary') as HTMLButtonElement);

    expect(container.querySelector('.btn-primary')?.textContent?.trim()).toEqual('Change the pick');
    expect(events).toEqual(['cancelled', 'cancelled', 'confirm']);
  });

  // React's own: Angular's `(keydown.escape)` on the card is a native listener here, since React's
  // listeners share the document with the page's.
  it('cancels on Escape in its card, which the page then never hears', () => {
    const onCancelled = vi.fn();
    const pageHeard = vi.fn();
    document.addEventListener('keydown', pageHeard);
    try {
      renderAsking({ onCancelled });
      const dialog = screen.getByRole('alertdialog');
      expect(dialog.getAttribute('aria-modal')).toEqual('true');
      expect(dialog.getAttribute('aria-labelledby')).toEqual('sync-warning-title');
      expect(dialog.getAttribute('aria-describedby')).toEqual('sync-warning-body');

      // With a modifier held it is not Angular's `keydown.escape`.
      fireEvent.keyDown(dialog, { key: 'Escape', shiftKey: true });
      expect(onCancelled).not.toHaveBeenCalled();
      pageHeard.mockClear();

      fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' });

      expect(onCancelled).toHaveBeenCalledTimes(1);
      expect(pageHeard).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', pageHeard);
    }
  });

  it('moves no focus as it opens, and clears every open popover first', () => {
    const popover = { close: vi.fn() };
    openPopovers.add(popover);
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    try {
      renderAsking();

      expect(popover.close).toHaveBeenCalledWith(false);
      expect(document.activeElement).toBe(opener);
    } finally {
      openPopovers.remove(popover);
      opener.remove();
    }
  });
});
