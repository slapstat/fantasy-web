import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CredentialStatusResponse } from '../../../src/app/api/models/credential-status-response';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import { HttpError } from '../../http/http-error';
import { leagueChoice } from '../../leagues/league-choice';
import { createStore, useValue } from '../../store';
import { EspnLeagueSync, type EspnLeagueSyncProps } from './espn-league-sync';

const calls = vi.hoisted(() => ({
  espnCredentialStatus: vi.fn(),
  saveEspnCredentials: vi.fn(),
  espnLeagueSettings: vi.fn(),
}));

vi.mock('../../leagues/league-api', () => ({
  espnCredentialStatus: calls.espnCredentialStatus,
  saveEspnCredentials: calls.saveEspnCredentials,
  espnLeagueSettings: calls.espnLeagueSettings,
}));

/** What the host page binds, which a spec changes as Angular's `setInput` does. */
const hostProps = createStore<EspnLeagueSyncProps>({});

function Host() {
  return <EspnLeagueSync {...useValue(hostProps)} />;
}

describe('EspnLeagueSync', () => {
  const settings: LeagueProjectionSettingsResponse = {
    scoringType: 'points',
    activeScoringColumns: ['goals', 'assists'],
    activeUtilityColumns: ['gp'],
    statWeights: { goals: 6, assists: 4 },
    rosterSlots: { c: 2, lw: 0, rw: 0, w: 0, f: 0, d: 4, util: 0, bn: 4, g: 2 },
    leagueSize: 12,
    unsupportedStats: ['Defensive Points'],
    unsupportedRosterCodes: ['IR'],
  };

  const noCredentials: CredentialStatusResponse = { hasCredentials: false };
  const storedCredentials: CredentialStatusResponse = { hasCredentials: true };

  beforeEach(() => {
    localStorage.clear();
    leagueChoice.forget();
    calls.espnCredentialStatus.mockResolvedValue(noCredentials);
    calls.saveEspnCredentials.mockResolvedValue(undefined);
    calls.espnLeagueSettings.mockResolvedValue(settings);
  });

  afterEach(() => vi.clearAllMocks());

  /** Renders the card and waits for its credential probe to land, as `whenStable` does. */
  async function renderSync(props: EspnLeagueSyncProps = {}) {
    hostProps.set(props);
    const rendered = render(<Host />);
    await waitFor(() => expect(calls.espnCredentialStatus).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    return rendered;
  }

  function setInputs(props: EspnLeagueSyncProps) {
    act(() => hostProps.set({ ...hostProps.get(), ...props }));
  }

  const leagueIdField = () =>
    screen.getByRole<HTMLInputElement>('textbox', { name: 'ESPN league id' });
  const privateBox = () =>
    screen.getByRole<HTMLInputElement>('checkbox', { name: 'My league is private' });
  const syncButton = () => document.querySelector('.espn-sync-row button') as HTMLButtonElement;
  const cookies = () => document.querySelector('.espn-cookies');

  async function enterLeagueId(id: string) {
    await userEvent.clear(leagueIdField());
    await userEvent.type(leagueIdField(), id);
  }

  /** Pastes into a cookie field, as the cookies are copied out of the browser's tools. */
  async function pasteCookie(label: string, value: string) {
    await userEvent.click(screen.getByRole('textbox', { name: label }));
    await userEvent.paste(value);
  }

  /** Presses the button and waits for ESPN's answer to be shown. */
  async function sync() {
    const answered = calls.espnLeagueSettings.mock.results.length;
    await userEvent.click(syncButton());
    await waitFor(() => expect(calls.espnLeagueSettings.mock.results.length).toBe(answered + 1));
    await act(async () => undefined);
  }

  it('reflects stored credentials from the status probe on init', async () => {
    calls.espnCredentialStatus.mockResolvedValue(storedCredentials);
    await renderSync();

    await userEvent.click(privateBox());

    expect(document.querySelector('.espn-stored-hint')).toBeTruthy();
  });

  it('syncs a public league and emits the mapped settings', async () => {
    const onSynced = vi.fn();
    await renderSync({ onSynced });

    await enterLeagueId('123456');
    await sync();

    expect(onSynced.mock.calls).toEqual([[{ settings, leagueId: '123456' }]]);
    expect(calls.saveEspnCredentials).not.toHaveBeenCalled();
    expect(document.querySelector('.espn-sync-muted')?.textContent).toEqual(
      'Not synced: Defensive Points',
    );
    // The league it synced is now the one these settings came from.
    expect(syncButton().textContent).toEqual('Re-sync settings');
    expect(syncButton().classList).toContain('btn-secondary');
  });

  it('stores cookies for a private league before syncing', async () => {
    await renderSync();

    await enterLeagueId('123456');
    await userEvent.click(privateBox());
    await pasteCookie('espn_s2 cookie', 's2-value');
    await pasteCookie('SWID cookie', '{SWID-1}');
    await sync();

    expect(calls.saveEspnCredentials).toHaveBeenCalledWith({
      espnS2: 's2-value',
      swid: '{SWID-1}',
    });
    expect(calls.saveEspnCredentials.mock.invocationCallOrder[0]).toBeLessThan(
      calls.espnLeagueSettings.mock.invocationCallOrder[0],
    );
    // The saved note only appears once the save-then-sync path has run.
    expect(document.querySelector('.espn-stored-hint')).toBeTruthy();
    expect(syncButton().textContent).toEqual('Re-sync settings');
  });

  // Angular's spec calls `sync()` itself to reach its "Enter your ESPN league id." guard; on the
  // page the button that calls it is disabled with no id, in both apps, so the guard is never met.
  it('requires a league id before syncing', async () => {
    const onSynced = vi.fn();
    await renderSync({ onSynced });

    expect(syncButton().disabled).toBe(true);
    await userEvent.click(syncButton());
    await userEvent.type(leagueIdField(), '   ');

    expect(syncButton().disabled).toBe(true);
    expect(calls.espnLeagueSettings).not.toHaveBeenCalled();
    expect(onSynced).not.toHaveBeenCalled();
  });

  it('starts from the league it synced last time instead of an empty field', async () => {
    await renderSync({ lastLeagueId: '123456' });

    expect(leagueIdField().value).toEqual('123456');
  });

  it('makes syncing the primary action once a league id is entered, not before', async () => {
    await renderSync();

    expect(syncButton().classList).toContain('btn-secondary');
    expect(syncButton().classList).not.toContain('btn-primary');

    await enterLeagueId('123456');
    expect(syncButton().classList).toContain('btn-primary');
    expect(syncButton().classList).not.toContain('btn-secondary');
  });

  it('keeps a re-sync of the league already synced secondary', async () => {
    await renderSync({ lastLeagueId: '123456' });

    expect(syncButton().classList).toContain('btn-secondary');

    await enterLeagueId('654321');
    expect(syncButton().classList).toContain('btn-primary');

    await sync();
    expect(syncButton().classList).toContain('btn-secondary');
    expect(leagueIdField().value).toEqual('654321');
  });

  it('offers a re-sync to a user coming back to a league synced before', async () => {
    await renderSync({ lastLeagueId: '123456', lastSyncedAt: '2026-08-14T17:12:00.000Z' });

    expect(syncButton().textContent?.trim()).toEqual('Re-sync settings');
  });

  it('offers a sync again, not a re-sync, for a league disconnected since', async () => {
    // The id outlives a disconnect, so the form starts from it; the stamp is what went.
    await renderSync({ lastLeagueId: '123456' });

    expect(leagueIdField().value).toEqual('123456');
    expect(syncButton().textContent?.trim()).toEqual('Sync settings');
  });

  it('offers a first sync when nothing has been synced', async () => {
    await renderSync();

    expect(syncButton().textContent?.trim()).toEqual('Sync settings');
  });

  it('says when the league was last synced', async () => {
    await renderSync({
      lastLeagueId: '123456',
      lastSyncedAt: '2026-08-14T17:12:00.000Z',
      lastLeagueName: 'My 2027 League',
    });

    const status = document.querySelector('app-synced-line') as HTMLElement;
    expect(status.textContent).toContain('Synced with');
    expect(status.textContent).toContain('My 2027 League');
    expect(status.textContent).toContain('Aug 14, 2026');
    // Same green dot as the toolbar button that opened this dialog.
    expect(status.querySelector('.sync-dot')).toBeTruthy();
  });

  it('states the sync without a name when ESPN gave the league none', async () => {
    await renderSync({ lastLeagueId: '123456', lastSyncedAt: '2026-08-14T17:12:00.000Z' });

    const status = document.querySelector('app-synced-line') as HTMLElement;
    expect(status.textContent).toContain('Synced');
    expect(status.textContent).toContain('Aug 14, 2026');
  });

  it('names a fresh sync once, on the status line the page stamps', async () => {
    const onSynced = vi.fn();
    const { container } = await renderSync({ lastLeagueId: null, lastSyncedAt: null, onSynced });

    await enterLeagueId('123456');
    await sync();
    // What every host does with the emitted result: stamp the league and the time.
    setInputs({ lastLeagueId: '123456', lastSyncedAt: '2026-09-30T00:33:00.000Z' });

    const text = container.textContent ?? '';
    expect(text.match(/Synced/g)?.length).toEqual(1);
    expect(text).toContain('Re-sync settings');
  });

  it('offers Disconnect on the status line only when the host says the link is its own', async () => {
    const onDisconnected = vi.fn();
    await renderSync({
      lastLeagueId: '123456',
      lastSyncedAt: '2026-08-14T17:12:00.000Z',
      lastLeagueName: 'Tampa Bay Pro',
      disconnectable: false,
      onDisconnected,
    });
    const status = () => document.querySelector('app-synced-line') as HTMLElement;
    expect(status().querySelector('button')).toBeNull();

    setInputs({ disconnectable: true });
    const button = status().querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toEqual('Disconnect');
    await userEvent.click(button);

    expect(onDisconnected).toHaveBeenCalled();
  });

  it('says nothing about a previous sync when there has not been one', async () => {
    await renderSync();

    expect(document.querySelector('app-synced-line')).toBeNull();
  });

  it('leaves the private box unticked for a user whose cookies are on file', async () => {
    calls.espnCredentialStatus.mockResolvedValue(storedCredentials);
    await renderSync({ lastLeagueId: '123456' });

    // The cookies belong to the account, not to this league, which may well be public.
    expect(privateBox().checked).toBe(false);
    expect(cookies()).toBeNull();
  });

  it('opens the private section with empty fields for a user whose cookies are on file', async () => {
    calls.espnCredentialStatus.mockResolvedValue(storedCredentials);
    await renderSync();

    await userEvent.click(privateBox());

    // The stored cookies are never read back into the page; the note says they are in use.
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'espn_s2 cookie' }).value).toBe(
      '',
    );
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'SWID cookie' }).value).toBe('');
    expect(document.querySelector('.espn-stored-hint')?.textContent).toContain(
      'Your ESPN cookies are saved.',
    );
  });

  it('keeps the stored pair when the fields are empty and replaces it with a pasted pair', async () => {
    calls.espnCredentialStatus.mockResolvedValue(storedCredentials);
    await renderSync();

    await enterLeagueId('123456');
    await sync();
    expect(calls.saveEspnCredentials).not.toHaveBeenCalled();

    await userEvent.click(privateBox());
    await pasteCookie('espn_s2 cookie', 'fresh-s2');
    await pasteCookie('SWID cookie', '{FRESH}');
    await sync();
    expect(calls.saveEspnCredentials).toHaveBeenCalledWith({ espnS2: 'fresh-s2', swid: '{FRESH}' });
  });

  it('shows no saved note to a user with nothing on file', async () => {
    await renderSync();

    await userEvent.click(privateBox());

    expect(cookies()).toBeTruthy();
    expect(document.querySelector('.espn-stored-hint')).toBeNull();
  });

  it('gives the password manager no login form: the cookie fields are masked text fields', async () => {
    // A password input here made Chrome fill the saved SlapStat sign-in into League ID and espn_s2.
    await renderSync();

    await userEvent.click(privateBox());

    expect(document.querySelectorAll('input[type="password"]').length).toEqual(0);
    const cookieFields = Array.from(
      document.querySelectorAll<HTMLInputElement>('.espn-cookies input'),
    );
    expect(cookieFields.map((field) => field.getAttribute('aria-label'))).toEqual([
      'espn_s2 cookie',
      'SWID cookie',
    ]);
    for (const field of cookieFields) {
      expect(field.type).toEqual('text');
      expect(field.getAttribute('autocomplete')).toEqual('off');
      expect(field.hasAttribute('data-1p-ignore')).toEqual(true);
      expect(field.getAttribute('style')).toContain('-webkit-text-security: disc');
    }
  });

  it('leaves the private section closed for a user with nothing on file', async () => {
    await renderSync();

    expect(privateBox().checked).toBe(false);
    expect(cookies()).toBeNull();
  });

  it('opens the cookie fields itself when ESPN refuses a league it got no cookies for', async () => {
    calls.espnLeagueSettings.mockRejectedValue(new HttpError(400, '/api/v1/espn/leagues'));
    await renderSync();

    expect(privateBox().checked).toBe(false);

    await enterLeagueId('123456');
    await sync();

    expect(screen.getByRole('alert').textContent).toContain('private');
    // The message asks for the cookies, so the inputs it means have to be on screen.
    expect(privateBox().checked).toBe(true);
    expect(cookies()).toBeTruthy();
  });

  it('blames the cookies, not the league, once cookies were actually sent', async () => {
    calls.espnLeagueSettings.mockRejectedValue(new HttpError(400, '/api/v1/espn/leagues'));
    await renderSync();

    await enterLeagueId('123456');
    await userEvent.click(privateBox());
    await pasteCookie('espn_s2 cookie', 's2-value');
    await pasteCookie('SWID cookie', '{SWID-1}');
    await sync();

    const error = screen.getByRole('alert').textContent;
    expect(error).toContain('cookies');
    expect(error).not.toContain('This league is private');
  });

  it('keeps the cookie fields on screen when ESPN refuses the stored pair', async () => {
    calls.espnCredentialStatus.mockResolvedValue(storedCredentials);
    calls.espnLeagueSettings.mockRejectedValue(new HttpError(400, '/api/v1/espn/leagues'));
    await renderSync();

    await enterLeagueId('123456');
    await sync();

    // The fix is in the cookie fields — the stored pair has to be replaceable.
    expect(privateBox().checked).toBe(true);
    expect(cookies()).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('ESPN did not accept those cookies.');
  });

  it('says no such league for a 404, and to try again for anything else', async () => {
    calls.espnLeagueSettings
      .mockRejectedValueOnce(new HttpError(404, '/api/v1/espn/leagues'))
      .mockRejectedValueOnce(new HttpError(0, '/api/v1/espn/leagues'));
    await renderSync();

    await enterLeagueId('123456');
    await sync();
    expect(screen.getByRole('alert').textContent).toEqual('No ESPN league found for that id.');
    expect(privateBox().checked).toBe(false);

    await sync();
    expect(screen.getByRole('alert').textContent).toEqual(
      "Couldn't load the league settings from ESPN. Please try again.",
    );
  });

  /** Team Power Rankings asks for its league with this card; only the words change. */
  it('names the card and its button for the rankings when asked for them', async () => {
    const { container } = await renderSync({ purpose: 'rankings' });

    await enterLeagueId('123456');
    await sync();

    const text = container.textContent ?? '';
    expect(text).toContain('Rank your ESPN league');
    expect(text).toContain('Show rankings');
    expect(text).not.toContain('Sync settings');
    expect(text).toContain('Not counted');
  });

  /** Inside Team Power Rankings' league card, under its pressed ESPN tab: no frame, no title. */
  it('drops its own frame and title when embedded in a host card', async () => {
    const { container } = await renderSync({ purpose: 'rankings', embedded: true });

    expect(container.querySelector('.espn-sync--embedded')).not.toBeNull();
    expect(container.textContent).not.toContain('Rank your ESPN league');
    expect(container.querySelector('.espn-input')).not.toBeNull();
    expect(container.textContent).toContain('Show rankings');
  });

  /** The Streamer Planner asks for its league with this card too. */
  it('names the card and its button for the planner when asked for it', async () => {
    const { container } = await renderSync({ purpose: 'planner' });

    const text = container.textContent ?? '';
    expect(text).toContain('Plan from your ESPN league');
    expect(text).toContain('Show free agents');
    expect(text).not.toContain('Sync settings');
  });

  it('starts on the ESPN league last chosen anywhere, where none was synced here', async () => {
    leagueChoice.choose({ platform: 'ESPN', leagueId: '777', name: 'Office League' });
    await renderSync();

    expect(leagueIdField().value).toBe('777');
  });

  it('keeps the league synced here over the one last chosen elsewhere', async () => {
    leagueChoice.choose({ platform: 'ESPN', leagueId: '777', name: 'Office League' });
    await renderSync({ lastLeagueId: '555' });

    expect(leagueIdField().value).toBe('555');
  });

  // Angular's linkedSignal reads the remembered league only while nothing is synced here, and
  // follows it then: a league chosen on another page while this card is open moves the field.
  it('follows a league chosen elsewhere only while none is synced here', async () => {
    await renderSync();

    act(() => leagueChoice.choose({ platform: 'ESPN', leagueId: '888', name: 'Pond League' }));
    expect(leagueIdField().value).toBe('888');

    setInputs({ lastLeagueId: '555' });
    act(() => leagueChoice.choose({ platform: 'ESPN', leagueId: '999', name: 'Rink League' }));
    expect(leagueIdField().value).toBe('555');
  });

  it('remembers the league ESPN accepts, for the next page that picks one', async () => {
    await renderSync();

    await enterLeagueId('123456');
    await sync();

    expect(JSON.parse(localStorage.getItem('slapstat.league') ?? 'null')).toEqual({
      platform: 'ESPN',
      leagueId: '123456',
      name: 'ESPN league 123456',
    });
  });

  it('still remembers a league ESPN accepts after the card has gone, but tells no host', async () => {
    let answer!: (value: LeagueProjectionSettingsResponse) => void;
    calls.espnLeagueSettings.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const onSynced = vi.fn();
    const { unmount } = await renderSync({ onSynced });
    await enterLeagueId('123456');
    await userEvent.click(syncButton());

    unmount();
    await act(async () => answer({ ...settings, leagueName: 'Pond League' }));

    expect(leagueChoice.on('ESPN')).toEqual({
      platform: 'ESPN',
      leagueId: '123456',
      name: 'Pond League',
    });
    expect(onSynced).not.toHaveBeenCalled();
  });
});
