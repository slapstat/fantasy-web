import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionResponse } from '../../../src/app/api/models/connection-response';
import type { LeagueProjectionSettingsResponse } from '../../../src/app/api/models/league-projection-settings-response';
import type { LeaguesResponse } from '../../../src/app/api/models/leagues-response';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import { environment } from '../../../src/environments/environment';
import { HttpError } from '../../http/http-error';
import { leagueChoice } from '../../leagues/league-choice';
import { createStore, useValue } from '../../store';
import { renderAt } from '../../testing/render-at';
import { YahooLeagueSync, type YahooLeagueSyncProps } from './yahoo-league-sync';

const calls = vi.hoisted(() => ({
  yahooConnection: vi.fn(),
  yahooLeagues: vi.fn(),
  yahooLeagueSettings: vi.fn(),
  startYahooConnect: vi.fn(),
  rememberReturn: vi.fn(),
  leaveFor: vi.fn(),
}));

vi.mock('../../leagues/league-api', () => ({
  yahooConnection: calls.yahooConnection,
  yahooLeagues: calls.yahooLeagues,
  yahooLeagueSettings: calls.yahooLeagueSettings,
  startYahooConnect: calls.startYahooConnect,
}));
vi.mock('../../leagues/connect-return', () => ({ rememberReturn: calls.rememberReturn }));
vi.mock('../../../src/app/shared/leave-for', () => ({ leaveFor: calls.leaveFor }));

/** What the host page binds, which a spec changes as Angular's `setInput` does. */
const hostProps = createStore<YahooLeagueSyncProps>({});

function Host() {
  return <YahooLeagueSync {...useValue(hostProps)} />;
}

describe('YahooLeagueSync', () => {
  const connected: ConnectionResponse = { connected: true };
  const disconnected: ConnectionResponse = { connected: false };

  const oneLeague: LeaguesResponse = {
    leagues: [{ leagueKey: 'nhl.l.123', name: 'My League', numTeams: 12 }],
  };

  const settings: LeagueProjectionSettingsResponse = {
    scoringType: 'points',
    activeScoringColumns: ['goals', 'assists'],
    activeUtilityColumns: ['gp'],
    statWeights: { goals: 2, assists: 1 },
    rosterSlots: { c: 2, lw: 0, rw: 0, w: 0, f: 0, d: 4, util: 0, bn: 4, g: 2 },
    leagueSize: 12,
    unsupportedStats: ['Game-Tying Goals'],
    unsupportedRosterCodes: ['IR'],
  };

  const synced: YahooSync = {
    leagueName: 'My League',
    leagueKey: 'nhl.l.123',
    syncedAt: '2026-09-30T20:43:00.000Z',
  };

  beforeEach(() => {
    localStorage.clear();
    leagueChoice.forget();
    calls.yahooConnection.mockResolvedValue(connected);
    calls.yahooLeagues.mockResolvedValue(oneLeague);
    calls.yahooLeagueSettings.mockResolvedValue(settings);
    calls.startYahooConnect.mockResolvedValue({ authorizeUrl: 'https://example.test/auth' });
  });

  afterEach(() => vi.clearAllMocks());

  function renderSync(props: YahooLeagueSyncProps = {}, path = '/whos-hot') {
    hostProps.set(props);
    return renderAt(<Host />, path);
  }

  function setInputs(props: YahooLeagueSyncProps) {
    act(() => hostProps.set({ ...hostProps.get(), ...props }));
  }

  /** The league select, once the leagues are in. */
  const leagueSelect = () => screen.findByRole('combobox', { name: 'Yahoo league' });
  const syncButton = () =>
    document.querySelector('.yahoo-sync-controls button') as HTMLButtonElement;

  it('loads leagues and auto-selects the only one when connected', async () => {
    renderSync();

    const select = (await leagueSelect()) as HTMLSelectElement;
    expect(select.options).toHaveLength(2);
    expect(select.value).toEqual('nhl.l.123');
    expect(syncButton().disabled).toBe(false);
  });

  it('clears the selected league when the projection becomes unsynced', async () => {
    renderSync({ lastSync: synced });
    const select = (await leagueSelect()) as HTMLSelectElement;
    expect(select.value).toEqual('nhl.l.123');

    setInputs({ lastSync: null });

    expect(select.value).toEqual('');
    expect(syncButton().disabled).toBe(true);
  });

  it('makes syncing the primary action once a league is chosen, not before', async () => {
    calls.yahooLeagues.mockResolvedValue({
      leagues: [
        { leagueKey: 'nhl.l.123', name: 'My League', numTeams: 12 },
        { leagueKey: 'nhl.l.456', name: 'Other League', numTeams: 10 },
      ],
    });
    renderSync();
    const select = await leagueSelect();

    expect(syncButton().classList).toContain('btn-secondary');
    expect(syncButton().classList).not.toContain('btn-primary');

    await userEvent.selectOptions(select, 'nhl.l.456');
    expect(syncButton().classList).toContain('btn-primary');
    expect(syncButton().classList).not.toContain('btn-secondary');
  });

  it('keeps a re-sync of the league already synced secondary', async () => {
    renderSync({ lastSync: synced });
    await leagueSelect();

    expect(syncButton().textContent).toEqual('Re-sync settings');
    expect(syncButton().classList).toContain('btn-secondary');
  });

  it('offers Disconnect on the synced line only when the host says the link is its own', async () => {
    const onDisconnected = vi.fn();
    renderSync({ lastSync: synced, disconnectable: false, onDisconnected });
    await leagueSelect();
    const line = () => document.querySelector('app-synced-line') as HTMLElement;
    expect(line().querySelector('button')).toBeNull();

    setInputs({ disconnectable: true });

    const button = line().querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toEqual('Disconnect');
    await userEvent.click(button);

    expect(onDisconnected).toHaveBeenCalled();
  });

  it('shows the disconnected state when not connected', async () => {
    calls.yahooConnection.mockResolvedValue(disconnected);
    renderSync();

    const connect = await screen.findByRole('button', { name: 'Connect Yahoo account' });
    expect(connect.querySelector('app-yahoo-mark')).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(calls.yahooLeagues).not.toHaveBeenCalled();
  });

  it('emits the settings and league identity and tracks unsupported stats on sync', async () => {
    const onSynced = vi.fn();
    renderSync({ onSynced });
    await leagueSelect();

    await userEvent.click(syncButton());

    await waitFor(() =>
      expect(onSynced).toHaveBeenCalledWith({
        settings,
        leagueName: 'My League',
        leagueKey: 'nhl.l.123',
      }),
    );
    expect(onSynced).toHaveBeenCalledTimes(1);
    expect(calls.yahooLeagueSettings).toHaveBeenCalledWith('nhl.l.123');
    expect(document.querySelector('.yahoo-sync-muted')?.textContent).toEqual(
      'Not synced: Game-Tying Goals',
    );
  });

  it('surfaces an error when the settings fail to load', async () => {
    calls.yahooLeagueSettings.mockRejectedValue(new Error('boom'));
    renderSync();
    await leagueSelect();

    await userEvent.click(syncButton());

    expect((await screen.findByRole('alert')).textContent).toEqual(
      'Could not load the league settings from Yahoo.',
    );
  });

  it("says Yahoo refused this league's settings when Yahoo refuses them", async () => {
    calls.yahooLeagueSettings.mockRejectedValue(
      new HttpError(424, '/api/v1/yahoo/leagues/nhl.l.123/projection-settings', {
        code: 'YAHOO_ACCESS_DENIED',
        message: 'Yahoo refused the request',
      }),
    );
    renderSync();
    await leagueSelect();

    await userEvent.click(syncButton());

    expect((await screen.findByRole('alert')).textContent).toEqual(
      "Yahoo refused access to this league's settings.",
    );
  });

  it('says Yahoo refused, not that loading failed, when Yahoo refuses the leagues', async () => {
    calls.yahooLeagues.mockRejectedValue(
      new HttpError(424, '/api/v1/yahoo/leagues', {
        code: 'YAHOO_ACCESS_DENIED',
        message: 'Yahoo refused the request',
      }),
    );
    renderSync();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Yahoo refused access to your leagues.',
    );
  });

  it('keeps the loading message for a failure that is not a refusal', async () => {
    calls.yahooLeagues.mockRejectedValue(new HttpError(502, '/api/v1/yahoo/leagues'));
    renderSync();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not load your Yahoo leagues.',
    );
  });

  /** The component sits on several pages; the connect must come back to whichever one it was. */
  it('remembers the page a connect starts from', async () => {
    calls.yahooConnection.mockResolvedValue(disconnected);
    // A failed start keeps the test from navigating the page to Yahoo.
    calls.startYahooConnect.mockRejectedValue(new HttpError(502, '/api/v1/yahoo/connect'));
    renderSync({}, '/projections/42/draft?view=board');

    await userEvent.click(await screen.findByRole('button', { name: 'Connect Yahoo account' }));

    expect(calls.rememberReturn).toHaveBeenCalledWith('/projections/42/draft?view=board');
    expect((await screen.findByRole('alert')).textContent).toBe(
      "Couldn't start the Yahoo connection.",
    );
  });

  it('leaves for Yahoo once the connect has started, and is itself again on the way back', async () => {
    calls.yahooConnection.mockResolvedValue(disconnected);
    renderSync();
    const connect = await screen.findByRole('button', { name: 'Connect Yahoo account' });

    await userEvent.click(connect);

    await waitFor(() => expect(calls.leaveFor).toHaveBeenCalledTimes(1));
    const [url, onReturn] = calls.leaveFor.mock.calls[0] as [string, () => void];
    expect(url).toEqual('https://example.test/auth');
    expect((connect as HTMLButtonElement).disabled).toBe(true);
    expect(connect.textContent).toContain('Connecting');

    act(() => onReturn());

    await waitFor(() => expect((connect as HTMLButtonElement).disabled).toBe(false));
    expect(connect.textContent).toEqual('Connect Yahoo account');
  });

  it('renders no sync controls when sync is disabled', async () => {
    environment.yahooSyncDisabled = true;
    try {
      renderSync();
      await Promise.resolve();

      // The parent (LeagueSync) hides this component entirely when Yahoo sync is off; the
      // component's own guard keeps it inert if it is ever rendered anyway.
      expect(document.querySelector('app-yahoo-league-sync button')).toBeNull();
      expect(document.querySelector('app-yahoo-league-sync select')).toBeNull();
      expect(calls.yahooConnection).not.toHaveBeenCalled();
    } finally {
      environment.yahooSyncDisabled = false;
    }
  });

  const twoLeagues: LeaguesResponse = {
    leagues: [
      { leagueKey: 'nhl.l.123', name: 'My League', numTeams: 12 },
      { leagueKey: 'nhl.l.456', name: 'Work League', numTeams: 10 },
    ],
  };

  it('starts on the league last chosen anywhere, where the account still lists it', async () => {
    leagueChoice.choose({ platform: 'YAHOO', leagueId: 'nhl.l.456', name: 'Work League' });
    calls.yahooLeagues.mockResolvedValue(twoLeagues);
    renderSync();

    expect(((await leagueSelect()) as HTMLSelectElement).value).toEqual('nhl.l.456');
  });

  it('starts on nothing when the league last chosen is not on the account', async () => {
    leagueChoice.choose({ platform: 'YAHOO', leagueId: 'nhl.l.999', name: 'Gone League' });
    calls.yahooLeagues.mockResolvedValue(twoLeagues);
    renderSync();

    expect(((await leagueSelect()) as HTMLSelectElement).value).toEqual('');
    expect(syncButton().disabled).toBe(true);
  });

  it('remembers the league it syncs, for the next page that picks one', async () => {
    renderSync();
    await leagueSelect();

    await userEvent.click(syncButton());

    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('slapstat.league') ?? 'null')).toEqual({
        platform: 'YAHOO',
        leagueId: 'nhl.l.123',
        name: 'My League',
      }),
    );
  });

  it('still remembers a league whose answer lands after it has gone, but tells no host', async () => {
    let answer!: (value: LeagueProjectionSettingsResponse) => void;
    calls.yahooLeagueSettings.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const onSynced = vi.fn();
    const { unmount } = renderSync({ onSynced });
    await leagueSelect();
    await userEvent.click(syncButton());

    unmount();
    answer(settings);

    await waitFor(() => expect(leagueChoice.on('YAHOO')?.leagueId).toEqual('nhl.l.123'));
    expect(onSynced).not.toHaveBeenCalled();
  });
});
