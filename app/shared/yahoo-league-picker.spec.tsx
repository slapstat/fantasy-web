import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionResponse } from '../../src/app/api/models/connection-response';
import type { LeaguesResponse } from '../../src/app/api/models/leagues-response';
import { HttpError } from '../http/http-error';
import { leagueChoice } from '../leagues/league-choice';
import { renderAt } from '../testing/render-at';
import {
  useYahooLeaguePicker,
  type YahooLeaguePicker,
  YahooLeaguePickerProvider,
} from './yahoo-league-picker';

const calls = vi.hoisted(() => ({
  yahooConnection: vi.fn(),
  yahooLeagues: vi.fn(),
  startYahooConnect: vi.fn(),
  rememberReturn: vi.fn(),
  leaveFor: vi.fn(),
}));

vi.mock('../leagues/league-api', () => ({
  yahooConnection: calls.yahooConnection,
  yahooLeagues: calls.yahooLeagues,
  startYahooConnect: calls.startYahooConnect,
}));
vi.mock('../leagues/connect-return', () => ({ rememberReturn: calls.rememberReturn }));
vi.mock('../../src/app/shared/leave-for', () => ({ leaveFor: calls.leaveFor }));

/**
 * Angular's `YahooLeaguePicker` has no spec of its own: these are written from its code, one
 * scenario per thing it promises a screen.
 */
describe('useYahooLeaguePicker', () => {
  const connected: ConnectionResponse = { connected: true };
  const twoLeagues: LeaguesResponse = {
    leagues: [
      { leagueKey: 'nhl.l.123', name: 'My League', numTeams: 12 },
      { leagueKey: 'nhl.l.456', name: 'Work League', numTeams: 10 },
    ],
  };
  const oneLeague: LeaguesResponse = { leagues: [twoLeagues.leagues[0]] };

  /** The picker as the screen last rendered it. */
  let picker: YahooLeaguePicker;

  /** A screen that starts the picker as Angular's screens do in `ngOnInit`, and shows its select. */
  function Screen({ openOnRemembered = true }: { readonly openOnRemembered?: boolean }) {
    picker = useYahooLeaguePicker();
    const { start } = picker;
    useEffect(() => start(openOnRemembered), [start, openOnRemembered]);
    return (
      <select aria-label="Yahoo league" value={picker.selectedKey ?? ''} onChange={picker.select}>
        <option value="">Select a league…</option>
        {picker.leagues.map((league) => (
          <option key={league.leagueKey} value={league.leagueKey}>
            {league.name}
          </option>
        ))}
      </select>
    );
  }

  function renderScreen(path = '/team-power-rankings', openOnRemembered = true) {
    return renderAt(
      <YahooLeaguePickerProvider>
        <Screen openOnRemembered={openOnRemembered} />
      </YahooLeaguePickerProvider>,
      path,
    );
  }

  function remember(platform: 'YAHOO' | 'ESPN', leagueId: string, name: string) {
    leagueChoice.choose({ platform, leagueId, name });
  }

  beforeEach(() => {
    localStorage.clear();
    leagueChoice.forget();
    calls.yahooConnection.mockResolvedValue(connected);
    calls.yahooLeagues.mockResolvedValue(twoLeagues);
  });

  afterEach(() => vi.clearAllMocks());

  it('asks whether the account is connected before it asks for any league', async () => {
    calls.yahooConnection.mockResolvedValue({ connected: false });
    renderScreen();

    await waitFor(() => expect(picker.connected).toBe(false));
    expect(calls.yahooLeagues).not.toHaveBeenCalled();
    expect(picker.leagues).toEqual([]);
  });

  it('is still asking while the connection is unanswered, and takes a failed check as not connected', async () => {
    let fail!: (error: unknown) => void;
    calls.yahooConnection.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
    renderScreen();
    await waitFor(() => expect(calls.yahooConnection).toHaveBeenCalledTimes(1));
    expect(picker.connected).toBeNull();

    await act(async () => fail(new HttpError(502, '/api/v1/yahoo/connection')));

    expect(picker.connected).toBe(false);
    expect(calls.yahooLeagues).not.toHaveBeenCalled();
  });

  it('loads the leagues once connected and opens on the Yahoo league last chosen anywhere', async () => {
    remember('YAHOO', 'nhl.l.456', 'Work League');
    renderScreen();

    await waitFor(() => expect(picker.loadingLeagues).toBe(false));
    await waitFor(() => expect(picker.leagues).toHaveLength(2));
    expect(calls.yahooConnection).toHaveBeenCalledTimes(1);
    expect(calls.yahooLeagues).toHaveBeenCalledTimes(1);
    expect(calls.yahooConnection.mock.invocationCallOrder[0]).toBeLessThan(
      calls.yahooLeagues.mock.invocationCallOrder[0],
    );
    expect(picker.selectedKey).toEqual('nhl.l.456');
    expect(picker.selectedLeague()?.name).toEqual('Work League');
    expect(screen.getByRole<HTMLSelectElement>('combobox').value).toEqual('nhl.l.456');
  });

  it('says it is loading the leagues while they are on their way', async () => {
    let answer!: (leagues: LeaguesResponse) => void;
    calls.yahooLeagues.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderScreen();

    await waitFor(() => expect(picker.loadingLeagues).toBe(true));
    await act(async () => answer(twoLeagues));

    expect(picker.loadingLeagues).toBe(false);
    expect(picker.leagues).toHaveLength(2);
  });

  it('neither opens on nor remembers a league the account no longer lists', async () => {
    remember('YAHOO', 'nhl.l.999', 'Gone League');
    renderScreen();

    await waitFor(() => expect(picker.leagues).toHaveLength(2));
    expect(picker.selectedKey).toBeNull();
    expect(leagueChoice.league.get()).toBeNull();
  });

  it('opens on nothing for a screen that already knows what it means', async () => {
    remember('YAHOO', 'nhl.l.456', 'Work League');
    renderScreen('/team-power-rankings', false);

    await waitFor(() => expect(picker.leagues).toHaveLength(2));
    expect(picker.selectedKey).toBeNull();
    // The memory stays for the next screen.
    expect(leagueChoice.on('YAHOO')?.leagueId).toEqual('nhl.l.456');
  });

  it("picks the account's only league, and remembers it when nothing else is remembered", async () => {
    calls.yahooLeagues.mockResolvedValue(oneLeague);
    renderScreen();

    await waitFor(() => expect(picker.selectedKey).toEqual('nhl.l.123'));
    expect(leagueChoice.league.get()).toEqual({
      platform: 'YAHOO',
      leagueId: 'nhl.l.123',
      name: 'My League',
    });
  });

  it('leaves a league remembered on another platform alone when it picks the only one', async () => {
    remember('ESPN', '777', 'Office League');
    calls.yahooLeagues.mockResolvedValue(oneLeague);
    renderScreen();

    await waitFor(() => expect(picker.selectedKey).toEqual('nhl.l.123'));
    expect(leagueChoice.league.get()?.platform).toEqual('ESPN');
  });

  it('says Yahoo refused, not that loading failed, when Yahoo refuses the leagues', async () => {
    calls.yahooLeagues.mockRejectedValue(
      new HttpError(424, '/api/v1/yahoo/leagues', {
        code: 'YAHOO_ACCESS_DENIED',
        message: 'Yahoo refused the request',
      }),
    );
    renderScreen();

    await waitFor(() => expect(picker.error).toEqual('Yahoo refused access to your leagues.'));
    expect(picker.loadingLeagues).toBe(false);
  });

  it('says the leagues could not be loaded for any other failure, and asks again on reload', async () => {
    calls.yahooLeagues.mockRejectedValueOnce(new HttpError(502, '/api/v1/yahoo/leagues'));
    renderScreen();
    await waitFor(() => expect(picker.error).toEqual('Could not load your Yahoo leagues.'));

    act(() => picker.reloadLeagues());

    expect(picker.error).toBeNull();
    await waitFor(() => expect(picker.leagues).toHaveLength(2));
    expect(calls.yahooLeagues).toHaveBeenCalledTimes(2);
  });

  it('takes the league the select changes to, remembers it, and clears the last error', async () => {
    renderScreen();
    await waitFor(() => expect(picker.leagues).toHaveLength(2));
    act(() => picker.setError('Something the screen said'));

    await userEvent.selectOptions(screen.getByRole('combobox'), 'nhl.l.456');

    expect(picker.selectedKey).toEqual('nhl.l.456');
    expect(picker.error).toBeNull();
    expect(leagueChoice.league.get()).toEqual({
      platform: 'YAHOO',
      leagueId: 'nhl.l.456',
      name: 'Work League',
    });
  });

  it('forgets the remembered league when the select goes back to its placeholder', async () => {
    remember('YAHOO', 'nhl.l.456', 'Work League');
    renderScreen();
    await waitFor(() => expect(picker.selectedKey).toEqual('nhl.l.456'));

    await userEvent.selectOptions(screen.getByRole('combobox'), '');

    expect(picker.selectedKey).toBeNull();
    expect(picker.selectedLeague()).toBeUndefined();
    expect(leagueChoice.league.get()).toBeNull();
  });

  it('lets the screen set the league and the error itself', async () => {
    renderScreen();
    await waitFor(() => expect(picker.leagues).toHaveLength(2));

    act(() => {
      picker.setSelectedKey('nhl.l.123');
      picker.setError("Couldn't load the rankings.");
    });

    expect(picker.selectedLeague()?.name).toEqual('My League');
    expect(picker.error).toEqual("Couldn't load the rankings.");
  });

  it('remembers the page a connect starts from, as the router writes it, and leaves for Yahoo', async () => {
    calls.yahooConnection.mockResolvedValue({ connected: false });
    calls.startYahooConnect.mockResolvedValue({ authorizeUrl: 'https://example.test/auth' });
    renderScreen('/team-power-rankings?draft=a+b');
    await waitFor(() => expect(picker.connected).toBe(false));

    act(() => picker.connect());

    expect(picker.connecting).toBe(true);
    expect(calls.rememberReturn).toHaveBeenCalledWith('/team-power-rankings?draft=a%20b');
    await waitFor(() => expect(calls.leaveFor).toHaveBeenCalledTimes(1));
    const [url, onReturn] = calls.leaveFor.mock.calls[0] as [string, () => void];
    expect(url).toEqual('https://example.test/auth');

    // Back from Yahoo's page through the back/forward cache: the button is itself again.
    act(() => onReturn());
    expect(picker.connecting).toBe(false);
  });

  it('says the connection could not start when the BFF will not start it', async () => {
    calls.yahooConnection.mockResolvedValue({ connected: false });
    calls.startYahooConnect.mockRejectedValue(new HttpError(502, '/api/v1/yahoo/connect'));
    renderScreen();
    await waitFor(() => expect(picker.connected).toBe(false));

    act(() => picker.connect());

    await waitFor(() => expect(picker.error).toEqual("Couldn't start the Yahoo connection."));
    expect(picker.connecting).toBe(false);
    expect(calls.leaveFor).not.toHaveBeenCalled();
  });

  it('drops answers that land after the screen has gone', async () => {
    let answer!: (status: ConnectionResponse) => void;
    calls.yahooConnection.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    remember('YAHOO', 'nhl.l.999', 'Gone League');
    const { unmount } = renderScreen();
    await waitFor(() => expect(calls.yahooConnection).toHaveBeenCalledTimes(1));

    unmount();
    await act(async () => answer(connected));

    expect(calls.yahooLeagues).not.toHaveBeenCalled();
    expect(picker.connected).toBeNull();
    expect(leagueChoice.on('YAHOO')?.leagueId).toEqual('nhl.l.999');
  });

  it('gives each screen a picker of its own, and none to a screen without a provider', () => {
    function Bare() {
      useYahooLeaguePicker();
      return null;
    }
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Bare />)).toThrow(/YahooLeaguePickerProvider/);
  });
});
