import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { EspnSync } from '../../../src/app/api/models/espn-sync';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import { LeagueImportButton } from './league-import-button';

// Angular's <app-league-import-button> has no spec of its own; these hold the port to its template.
describe('LeagueImportButton', () => {
  const yahooSync: YahooSync = { leagueKey: 'nhl.l.1', leagueName: 'HHL', syncedAt: 't' };
  const espnSync: EspnSync = { leagueId: '123', leagueName: 'Tampa Bay Pro', syncedAt: 't' };

  it('asks to import a league while the settings came from none, and says when it is pressed', async () => {
    const onPressed = vi.fn();
    const { container } = render(<LeagueImportButton onPressed={onPressed} />);

    const button = screen.getByRole('button');
    expect(button.textContent).toEqual('Import league');
    expect(button.classList.contains('btn-primary')).toBe(true);
    expect(button.classList.contains('import-league')).toBe(true);
    expect(button.querySelector('app-icon')).toBeTruthy();
    expect(container.querySelector('.sync-dot')).toBeNull();
    await userEvent.click(button);

    expect(onPressed).toHaveBeenCalledTimes(1);
  });

  it('reports a Yahoo league with its dot and its mark, and opens the same dialog', async () => {
    const onPressed = vi.fn();
    render(<LeagueImportButton yahooSync={yahooSync} onPressed={onPressed} />);

    const button = screen.getByRole('button');
    expect(button.classList.contains('btn-secondary')).toBe(true);
    expect(button.classList.contains('synced-league')).toBe(true);
    expect(button.querySelector('.sync-dot')).toBeTruthy();
    expect(button.querySelector('app-yahoo-mark')).toBeTruthy();
    expect(button.querySelector('img')).toBeNull();
    expect(button.querySelector('.synced-label')?.textContent).toEqual('Synced with HHL');
    // The tip says where the settings came from and what a press does.
    expect(
      document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toEqual('Imported from HHL · click to re-sync, change or disconnect');
    await userEvent.click(button);

    expect(onPressed).toHaveBeenCalledTimes(1);
  });

  it("wears ESPN's picture for an ESPN league", () => {
    render(<LeagueImportButton espnSync={espnSync} />);

    const button = screen.getByRole('button');
    expect(button.querySelector('img.synced-mark--espn')?.getAttribute('src')).toEqual(
      '/espn-logo.png',
    );
    expect(button.querySelector('app-yahoo-mark')).toBeNull();
    expect(button.querySelector('.synced-label')?.textContent).toEqual('Synced with Tampa Bay Pro');
  });

  it('names the Yahoo league where both are somehow set, as Yahoo wins the link', () => {
    render(<LeagueImportButton yahooSync={yahooSync} espnSync={espnSync} />);

    const button = screen.getByRole('button');
    expect(button.querySelector('.synced-label')?.textContent).toEqual('Synced with HHL');
    expect(button.querySelector('app-yahoo-mark')).toBeTruthy();
  });
});
