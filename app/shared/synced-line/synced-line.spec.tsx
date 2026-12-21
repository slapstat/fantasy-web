import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SyncedLine, type SyncedLineProps } from './synced-line';

describe('SyncedLine', () => {
  function renderLine(props: SyncedLineProps) {
    const { container } = render(<SyncedLine {...props} />);
    return container.querySelector('.synced-line') as HTMLElement;
  }

  it('names the league and says when it was last synced, under the toolbar chip dot', () => {
    const line = renderLine({ leagueName: 'HHL', syncedAt: '2026-08-14T17:12:00.000Z' });

    expect(line.textContent).toContain('Synced with');
    expect(line.querySelector('strong')?.textContent).toEqual('HHL');
    expect(line.textContent).toContain('Aug 14, 2026');
    expect(line.querySelector('.sync-dot')).toBeTruthy();
    expect(line.querySelector('button')).toBeNull();
  });

  it('says only that it is synced when the platform gave the league no name', () => {
    const line = renderLine({ syncedAt: '2026-08-14T17:12:00.000Z' });

    expect(line.textContent).toContain('Synced');
    expect(line.textContent).not.toContain('Synced with');
    expect(line.querySelector('strong')).toBeNull();
  });

  it('leaves the date out where the host has none to give', () => {
    const line = renderLine({ leagueName: 'HHL' });

    expect(line.textContent?.trim()).toEqual('Synced with HHL');
  });

  it('carries Disconnect only where the host owns the link, and says so when pressed', async () => {
    const onDisconnected = vi.fn();
    const line = renderLine({ leagueName: 'HHL', disconnectable: true, onDisconnected });

    const button = line.querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toEqual('Disconnect');
    await userEvent.click(button);

    expect(onDisconnected).toHaveBeenCalled();
  });

  // Angular's 'MMM d, y, h:mm a' with a no-break space before PM, in the reader's own zone.
  it("writes the time as Angular's date pipe does, keeping PM on the line of its minutes", () => {
    const line = renderLine({
      leagueName: 'HHL',
      syncedAt: new Date(2026, 7, 14, 17, 2).toISOString(),
    });

    expect(line.querySelector('.synced-line-time')?.textContent).toEqual(
      ' · Aug 14, 2026, 5:02\u00a0PM',
    );
  });
});
