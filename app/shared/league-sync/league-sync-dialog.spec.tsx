import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { openPopovers } from '../popover/open-popovers';
import { LeagueSyncDialog } from './league-sync-dialog';
import { PlatformSwitchDialog } from './platform-switch-dialog';

// Angular's <app-league-sync-dialog> has no spec of its own; these hold the port to its template
// and to the Escape order docs/REACT-MIGRATION.md records.
describe('LeagueSyncDialog', () => {
  it('is a dialog named for the import, around what it is given', () => {
    render(
      <LeagueSyncDialog>
        <p>The import</p>
      </LeagueSyncDialog>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Import league settings' });
    expect(dialog.getAttribute('aria-modal')).toEqual('true');
    expect(dialog.textContent).toContain('The import');
    // No "Done": the cross is the only button of its own.
    expect(
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Close']);
  });

  it('closes from its cross and from Escape anywhere, but not from a click beside it', async () => {
    const onClosed = vi.fn();
    const { container } = render(<LeagueSyncDialog onClosed={onClosed} />);

    await userEvent.click(container.querySelector('.dialog-backdrop') as HTMLElement);
    expect(onClosed).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClosed).toHaveBeenCalledTimes(1);

    await userEvent.keyboard('{Control>}{Escape}{/Control}');
    expect(onClosed).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(onClosed).toHaveBeenCalledTimes(2);
  });

  it('clears the menu that opened it, without sending the focus back to that menu', () => {
    const menu = { close: vi.fn() };
    openPopovers.add(menu);
    try {
      render(<LeagueSyncDialog />);

      expect(menu.close).toHaveBeenCalledWith(false);
    } finally {
      openPopovers.remove(menu);
    }
  });

  it('leaves the first Escape to the platform question inside it, and closes on the second', async () => {
    const onClosed = vi.fn();
    function Synced() {
      const [asking, setAsking] = useState(true);
      return (
        <LeagueSyncDialog onClosed={onClosed}>
          {asking && (
            <PlatformSwitchDialog
              linkedPlatform="Yahoo"
              leagueName="HHL"
              targetPlatform="ESPN"
              onCancelled={() => setAsking(false)}
            />
          )}
        </LeagueSyncDialog>
      );
    }
    render(<Synced />);
    expect(screen.getByRole('alertdialog').textContent).toContain('Disconnect your Yahoo league?');

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClosed).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');

    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});
