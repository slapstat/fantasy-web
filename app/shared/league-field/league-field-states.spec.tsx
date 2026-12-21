import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionResponse } from '../../../src/app/api/models/connection-response';
import type { LeaguesResponse } from '../../../src/app/api/models/leagues-response';
import type { ChosenLeague } from '../../../src/app/services/league-choice';
import type { Platform } from '../../../src/app/shared/platform-tabs/platform';
import { HttpError } from '../../http/http-error';
import { leagueChoice } from '../../leagues/league-choice';
import { createStore, useValue } from '../../store';
import { renderAt } from '../../testing/render-at';
import type { EspnLeagueSyncProps } from '../league-sync/espn-league-sync';
import {
  useYahooLeaguePicker,
  type YahooLeaguePicker,
  YahooLeaguePickerProvider,
} from '../yahoo-league-picker';
import { LeagueField } from './league-field';

// The league field's cases Angular's league-field.spec.ts leaves to the page specs, held here
// for the field itself (wave 7 ported the field too, and kept these when wave 6b's landed first):
// each state of the Yahoo connection, the way to Yahoo, an ESPN league with no name, and the
// chosen league selected again after the ESPN tab.

const calls = vi.hoisted(() => ({
  yahooConnection: vi.fn(),
  yahooLeagues: vi.fn(),
  startYahooConnect: vi.fn(),
  rememberReturn: vi.fn(),
  leaveFor: vi.fn(),
}));

vi.mock('../../leagues/league-api', () => ({
  yahooConnection: calls.yahooConnection,
  yahooLeagues: calls.yahooLeagues,
  startYahooConnect: calls.startYahooConnect,
}));
vi.mock('../../leagues/connect-return', () => ({ rememberReturn: calls.rememberReturn }));
vi.mock('../../../src/app/shared/leave-for', () => ({ leaveFor: calls.leaveFor }));

/** The ESPN card stands in by its element, as ng-mocks' mock of Angular's does. */
const card = vi.hoisted(() => ({ props: null as EspnLeagueSyncProps | null }));
vi.mock('../league-sync/espn-league-sync', () => ({
  EspnLeagueSync(props: EspnLeagueSyncProps) {
    card.props = props;
    return <app-espn-league-sync />;
  },
}));

/** The build's flag, which Angular's spec sets on `environment`. */
const flags = vi.hoisted(() => ({ espnLeaguesEnabled: true }));
vi.mock('../../features/build-flags', () => ({ buildFlags: flags }));

/** What the page binds, which a spec changes as Angular's `setInput` does. */
interface PageBinding {
  readonly platform: Platform;
  readonly espnLeague: ChosenLeague | null;
  readonly layout?: 'stacked' | 'inline';
  /** `[(platform)]` and `[(espnLeague)]`, as every page binds them; false binds them one way. */
  readonly twoWay: boolean;
}

const binding = createStore<PageBinding>({ platform: 'yahoo', espnLeague: null, twoWay: true });

/** What the field told the page. */
const told = {
  platform: [] as Platform[],
  espnLeague: [] as (ChosenLeague | null)[],
};

describe('LeagueField', () => {
  const connected: ConnectionResponse = { connected: true };
  const leagues: LeaguesResponse = {
    leagues: [
      { leagueKey: '465.l.9', name: 'The Gordie Howes' },
      { leagueKey: '465.l.2', name: 'Work League' },
    ],
  };

  /** The page's picker as the page last rendered it. */
  let picker: YahooLeaguePicker;

  /** A page around the field, which starts its picker as the page does. */
  function Page() {
    picker = useYahooLeaguePicker();
    const { start } = picker;
    useEffect(() => start(), [start]);
    const page = useValue(binding);
    return (
      <LeagueField
        className="league"
        platform={page.platform}
        onPlatformChange={(platform) => {
          told.platform.push(platform);
          if (page.twoWay) {
            binding.set({ ...binding.get(), platform });
          }
        }}
        espnLeague={page.espnLeague}
        onEspnLeagueChange={(espnLeague) => {
          told.espnLeague.push(espnLeague);
          if (page.twoWay) {
            binding.set({ ...binding.get(), espnLeague });
          }
        }}
        layout={page.layout}
      />
    );
  }

  beforeEach(() => {
    localStorage.clear();
    leagueChoice.forget();
    flags.espnLeaguesEnabled = true;
    card.props = null;
    told.platform = [];
    told.espnLeague = [];
    calls.yahooConnection.mockResolvedValue(connected);
    calls.yahooLeagues.mockResolvedValue(leagues);
  });

  afterEach(() => {
    flags.espnLeaguesEnabled = true;
    vi.clearAllMocks();
  });

  /** The field rendered on a tab, with the page's picker started and its answers in. */
  async function render(
    platform: Platform = 'yahoo',
    espnLeague: ChosenLeague | null = null,
    page: Partial<PageBinding> = {},
  ) {
    binding.set({ platform, espnLeague, twoWay: true, ...page });
    const rendered = renderAt(
      <YahooLeaguePickerProvider>
        <Page />
      </YahooLeaguePickerProvider>,
      '/player-scout',
    );
    await waitFor(() => {
      expect(picker.connected).not.toBeNull();
      expect(picker.loadingLeagues).toBe(false);
    });
    return rendered;
  }

  const select = (page: HTMLElement) => page.querySelector<HTMLSelectElement>('.field-select');
  const tabs = (page: HTMLElement) =>
    Array.from(page.querySelectorAll<HTMLButtonElement>('.provider-tab'));

  it('names an ESPN league ESPN gave no name by its id', async () => {
    await render('espn');

    act(() => card.props?.onSynced?.({ leagueId: '12345', settings: {} as never }));

    expect(told.espnLeague).toEqual([
      { platform: 'ESPN', leagueId: '12345', name: 'ESPN league 12345' },
    ]);
  });

  it('sends the reader to Yahoo from the page they are on, and says it is connecting', async () => {
    calls.yahooConnection.mockResolvedValue({ connected: false });
    calls.startYahooConnect.mockReturnValue(new Promise(() => undefined));
    await render();

    await userEvent.click(screen.getByRole('button', { name: 'Connect Yahoo account' }));

    expect(calls.rememberReturn).toHaveBeenCalledWith('/player-scout');
    expect(calls.startYahooConnect).toHaveBeenCalledTimes(1);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Connecting' });
    expect(button.disabled).toBe(true);
  });

  it('says it is still checking the account, then loading its leagues', async () => {
    let answer!: (status: ConnectionResponse) => void;
    calls.yahooConnection.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    calls.yahooLeagues.mockReturnValue(new Promise(() => undefined));
    const { container } = renderAt(
      <YahooLeaguePickerProvider>
        <Page />
      </YahooLeaguePickerProvider>,
      '/player-scout',
    );
    expect(container.querySelector('.field-note')?.textContent).toBe('Checking');

    await act(async () => answer(connected));

    expect(container.querySelector('.field-note')?.textContent).toBe('Loading your leagues');
    expect(select(container)).toBeNull();
  });

  it('says so when the account has no NHL league, and what went wrong instead when it failed', async () => {
    calls.yahooLeagues.mockResolvedValueOnce({ leagues: [] });
    const empty = await render();
    expect(empty.container.textContent).toContain('No NHL leagues found.');
    expect(screen.queryByRole('alert')).toBeNull();
    empty.unmount();

    calls.yahooLeagues.mockRejectedValueOnce(new HttpError(502, '/api/v1/yahoo/leagues'));
    const { container } = await render();

    expect(screen.getByRole('alert').textContent).toBe('Could not load your Yahoo leagues.');
    expect(container.textContent).not.toContain('No NHL leagues found.');
  });

  it("selects the league the page's picker holds", async () => {
    const { container } = await render();
    const field = select(container) as HTMLSelectElement;
    expect(field.value).toBe('');

    act(() => picker.setSelectedKey('465.l.2'));
    expect(field.value).toBe('465.l.2');

    // A league the account does not list selects no option, so the placeholder shows.
    act(() => picker.setSelectedKey('465.l.1'));
    expect(field.value).toBe('');
  });

  it('opens the select on the chosen league again when it is drawn afresh from the ESPN tab', async () => {
    const { container } = await render();
    await userEvent.selectOptions(select(container) as HTMLSelectElement, '465.l.2');

    await userEvent.click(tabs(container)[1]);
    await userEvent.click(tabs(container)[0]);

    expect(told.platform).toEqual(['espn', 'yahoo']);
    expect(select(container)?.value).toBe('465.l.2');
  });
});
