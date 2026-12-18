import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlatformSwitchDialog } from './platform-switch-dialog';

describe('PlatformSwitchDialog', () => {
  const renderAsking = (handlers: { onConfirm?: () => void; onCancelled?: () => void } = {}) =>
    render(
      <PlatformSwitchDialog
        linkedPlatform="ESPN"
        leagueName="Tampa Bay Pro"
        targetPlatform="Yahoo"
        {...handlers}
      />,
    );

  it('names the synced league, its platform and the one switched to', () => {
    const text = renderAsking().container.textContent;

    expect(text).toContain('Disconnect your ESPN league?');
    expect(text).toContain('Tampa Bay Pro');
    expect(text).toContain('Switching to Yahoo disconnects Tampa Bay Pro on ESPN.');
    expect(text).toContain('Its settings stay until you sync a new league.');
  });

  it('cancels from the cross, Escape and Cancel, and goes on from the other button', async () => {
    const events: string[] = [];
    const { container } = renderAsking({
      onCancelled: () => events.push('cancelled'),
      onConfirm: () => events.push('confirm'),
    });

    const close = container.querySelector('.dialog-close') as HTMLButtonElement;
    // Labelled, because a bare cross elsewhere means "never mind": here it keeps the league.
    expect(close.getAttribute('aria-label')).toEqual('Stay on ESPN');
    await userEvent.click(close);
    fireEvent.keyDown(container.querySelector('.dialog-card') as HTMLElement, { key: 'Escape' });
    await userEvent.click(container.querySelector('.btn-secondary') as HTMLButtonElement);
    await userEvent.click(container.querySelector('.btn-primary') as HTMLButtonElement);

    expect(container.querySelector('.btn-primary')?.textContent?.trim()).toEqual(
      'Disconnect and switch',
    );
    expect(events).toEqual(['cancelled', 'cancelled', 'cancelled', 'confirm']);
  });

  it('starts on Cancel, where Escape ends the question without reaching the page', async () => {
    const onCancelled = vi.fn();
    const pageHeard = vi.fn();
    document.addEventListener('keydown', pageHeard);
    try {
      renderAsking({ onCancelled });
      const dialog = screen.getByRole('alertdialog');
      expect(dialog.getAttribute('aria-modal')).toEqual('true');
      expect(dialog.getAttribute('aria-describedby')).toEqual('platform-switch-body');
      expect(document.activeElement?.textContent?.trim()).toEqual('Cancel');

      await userEvent.keyboard('{Shift>}{Escape}{/Shift}');
      expect(onCancelled).not.toHaveBeenCalled();
      pageHeard.mockClear();

      await userEvent.keyboard('{Escape}');

      expect(onCancelled).toHaveBeenCalledTimes(1);
      expect(pageHeard).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', pageHeard);
    }
  });
});
