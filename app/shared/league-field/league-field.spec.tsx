import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectionResponse } from '../../../src/app/api/models/connection-response';
import type { LeaguesResponse } from '../../../src/app/api/models/leagues-response';
import { type ChosenLeague, leagueChoice } from '../../leagues/league-choice';
import { renderAt } from '../../testing/render-at';
import type { EspnLeagueSyncProps } from '../league-sync/espn-league-sync';
import type { Platform } from '../platform-tabs/platform-tabs';
import {
  useYahooLeaguePicker,
  type YahooLeaguePicker,
  YahooLeaguePickerProvider,
} from '../yahoo-league-picker';
import { LeagueField } from './league-field';

// Angular's league-field.spec.ts, case for case. As there, the platform tabs and the picker are
// the real ones over a stand-in for the Yahoo calls, and the ESPN card is a stand-in whose inputs
// are read and whose output is fired by hand (ng-mocks' `findInstance`).

const mocks = vi.hoisted(() => ({
  yahooConnection: vi.fn<() => Promise<ConnectionResponse>>(),
  yahooLeagues: vi.fn<() => Promise<LeaguesResponse>>(),
  espn: { props: null as EspnLeagueSyncProps | null },
  flags: { espnLeaguesEnabled: true },
}));

vi.mock('../../leagues/league-api', () => ({
  yahooConnection: mocks.yahooConnection,
  yahooLeagues: mocks.yahooLeagues,
  startYahooConnect: vi.fn(),
}));

vi.mock('../league-sync/espn-league-sync', () => ({
  EspnLeagueSync: (props: EspnLeagueSyncProps) => {
    mocks.espn.props = props;
    return <app-espn-league-sync />;
  },
}));

vi.mock('../../features/build-flags', async (original) => {
  const { buildFlags } = await original<typeof import('../../features/build-flags')>();
  return {
    buildFlags: {
      ...buildFlags,
      get espnLeaguesEnabled() {
        return mocks.flags.espnLeaguesEnabled;
      },
    },
  };
});

/** What the page holding the field holds: its two-way bindings, and its picker. */
interface Page {
  platform: Platform;
  espnLeague: ChosenLeague | null;
  picker: YahooLeaguePicker;
}

describe('LeagueFieldComponent', () => {
  let page: Page;

  beforeEach(() => {
    leagueChoice.forget();
    mocks.flags.espnLeaguesEnabled = true;
    mocks.espn.props = null;
    mocks.yahooLeagues.mockReset().mockResolvedValue({
      leagues: [
        { leagueKey: '465.l.9', name: 'The Gordie Howes' },
        { leagueKey: '465.l.2', name: 'Work League' },
      ],
    });
    mocks.yahooConnection.mockReset().mockResolvedValue({ connected: true });
  });

  /** A page binding the field both ways, which starts its picker as Angular's pages do. */
  function Host(props: {
    readonly platform: Platform;
    readonly espnLeague: ChosenLeague | null;
    readonly layout?: 'stacked' | 'inline';
  }) {
    const [platform, setPlatform] = useState(props.platform);
    const [espnLeague, setEspnLeague] = useState(props.espnLeague);
    const picker = useYahooLeaguePicker();
    page = { platform, espnLeague, picker };
    const { start } = picker;
    useEffect(() => start(), [start]);
    return (
      <LeagueField
        platform={platform}
        onPlatformChange={setPlatform}
        espnLeague={espnLeague}
        onEspnLeagueChange={setEspnLeague}
        layout={props.layout}
      />
    );
  }

  /** The field rendered on a tab, with the page's picker started as the page starts it. */
  async function render(
    platform: Platform = 'yahoo',
    espnLeague: ChosenLeague | null = null,
    layout?: 'stacked' | 'inline',
  ) {
    const view = renderAt(
      <YahooLeaguePickerProvider>
        <Host platform={platform} espnLeague={espnLeague} layout={layout} />
      </YahooLeaguePickerProvider>,
      '/streamer-planner',
    );
    for (let turn = 0; turn < 3; turn++) {
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    }
    return view;
  }

  const remembered = () => leagueChoice.league.get();

  function remember(league: ChosenLeague): void {
    leagueChoice.choose(league);
  }

  it('offers the Yahoo leagues on the account and remembers the one picked', async () => {
    const view = await render();
    const select = view.container.querySelector<HTMLSelectElement>('.field-select')!;

    expect(Array.from(select.options).map((option) => option.text.trim())).toEqual([
      'Select a league…',
      'The Gordie Howes',
      'Work League',
    ]);
    await userEvent.selectOptions(select, '465.l.2');

    expect(page.picker.selectedKey).toBe('465.l.2');
    expect(remembered()).toEqual({ platform: 'YAHOO', leagueId: '465.l.2', name: 'Work League' });
  });

  it('lays the label, the tabs and the league on one line only when asked to', async () => {
    const stacked = await render();
    expect(stacked.container.querySelector('app-league-field')!.classList).not.toContain(
      'league-field--inline',
    );

    const inline = await render('yahoo', null, 'inline');

    expect(inline.container.querySelector('app-league-field')!.classList).toContain(
      'league-field--inline',
    );
  });

  it('marks the dropdown out as the next step until a league is picked', async () => {
    const view = await render();
    const select = view.container.querySelector<HTMLSelectElement>('.field-select')!;
    expect(select.classList).toContain('field-select--unset');

    await userEvent.selectOptions(select, '465.l.2');

    expect(select.classList).not.toContain('field-select--unset');
  });

  it('opens on the league last chosen anywhere', async () => {
    remember({ platform: 'YAHOO', leagueId: '465.l.9', name: 'The Gordie Howes' });
    const view = await render();
    const select = view.container.querySelector<HTMLSelectElement>('.field-select')!;

    expect(select.value).toBe('465.l.9');
  });

  it('lets go of a remembered league the account no longer lists', async () => {
    remember({ platform: 'YAHOO', leagueId: '465.l.1', name: 'Gone League' });
    await render();

    expect(page.picker.selectedKey).toBeNull();
    expect(remembered()).toBeNull();
  });

  it('forgets the league when the placeholder is picked again', async () => {
    remember({ platform: 'YAHOO', leagueId: '465.l.9', name: 'The Gordie Howes' });
    const view = await render();
    const select = view.container.querySelector<HTMLSelectElement>('.field-select')!;

    await userEvent.selectOptions(select, '');

    expect(remembered()).toBeNull();
  });

  it('offers Yahoo and ESPN tabs, and the ESPN card under ESPN', async () => {
    const view = await render();
    const tabs = view.container.querySelectorAll<HTMLButtonElement>('.provider-tab');
    expect(tabs).toHaveLength(2);
    expect(view.container.querySelector('app-espn-league-sync')).toBeNull();

    await userEvent.click(tabs[1]);

    expect(page.platform).toBe('espn');
    expect(view.container.querySelector('app-espn-league-sync')).not.toBeNull();
    expect(view.container.querySelector('.field-select')).toBeNull();
  });

  it('reads the ESPN league the card has checked with ESPN', async () => {
    await render('espn');

    act(() =>
      mocks.espn.props!.onSynced!({
        leagueId: '12345',
        leagueName: 'Office League',
        settings: {} as never,
      }),
    );

    expect(page.espnLeague).toEqual({
      platform: 'ESPN',
      leagueId: '12345',
      name: 'Office League',
    });
  });

  it('starts the ESPN card on the league being read, so its button is not the next step', async () => {
    await render('espn', { platform: 'ESPN', leagueId: '12345', name: 'Office League' });

    expect(mocks.espn.props!.lastLeagueId).toBe('12345');
  });

  it('offers no tabs where ESPN leagues are not offered', async () => {
    mocks.flags.espnLeaguesEnabled = false;
    const view = await render();

    expect(view.container.querySelector('.provider-tab')).toBeNull();
    expect(view.container.querySelector('.field-select')).not.toBeNull();
  });

  it('offers to connect Yahoo where the account is not connected', async () => {
    mocks.yahooConnection.mockResolvedValue({ connected: false });
    const view = await render();

    expect(view.container.textContent).toContain('Connect Yahoo account');
    expect(view.container.querySelector('.field-select')).toBeNull();
  });
});
