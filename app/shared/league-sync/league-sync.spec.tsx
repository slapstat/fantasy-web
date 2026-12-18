import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import { environment } from '../../../src/environments/environment';
import { leagueChoice } from '../../leagues/league-choice';
import { createStore, useValue } from '../../store';
import type { EspnLeagueSyncProps } from './espn-league-sync';
import { type DisconnectCause, LeagueSync, type LeagueSyncProps } from './league-sync';
import type { YahooLeagueSyncProps } from './yahoo-league-sync';

/** The platform cards stand in by their elements, as ng-mocks' mocks of Angular's do. */
const cards = vi.hoisted(() => ({
  yahoo: null as YahooLeagueSyncProps | null,
  espn: null as EspnLeagueSyncProps | null,
}));

vi.mock('./yahoo-league-sync', () => ({
  YahooLeagueSync(props: YahooLeagueSyncProps) {
    cards.yahoo = props;
    return <app-yahoo-league-sync />;
  },
}));
vi.mock('./espn-league-sync', () => ({
  EspnLeagueSync(props: EspnLeagueSyncProps) {
    cards.espn = props;
    return <app-espn-league-sync />;
  },
}));

/** What the host page binds, which a spec changes as Angular's `setInput` does. */
const hostProps = createStore<LeagueSyncProps>({});

function Host() {
  return <LeagueSync {...useValue(hostProps)} />;
}

describe('LeagueSync', () => {
  const originalYahooDisabled = environment.yahooSyncDisabled;
  const originalEspnEnabled = environment.espnLeaguesEnabled;

  beforeEach(() => {
    localStorage.clear();
    leagueChoice.forget();
    cards.yahoo = null;
    cards.espn = null;
  });

  afterEach(() => {
    environment.yahooSyncDisabled = originalYahooDisabled;
    environment.espnLeaguesEnabled = originalEspnEnabled;
  });

  function renderSync(
    yahooDisabled: boolean,
    espnEnabled: boolean,
    props: LeagueSyncProps = {},
  ): HTMLElement {
    environment.yahooSyncDisabled = yahooDisabled;
    environment.espnLeaguesEnabled = espnEnabled;
    hostProps.set(props);
    return render(<Host />).container;
  }

  function setInputs(props: LeagueSyncProps) {
    act(() => hostProps.set({ ...hostProps.get(), ...props }));
  }

  const tabs = (page: HTMLElement) =>
    Array.from(page.querySelectorAll<HTMLButtonElement>('.provider-tab'));
  const tab = (page: HTMLElement, name: string) =>
    tabs(page).find((button) => button.textContent?.includes(name)) as HTMLButtonElement;
  const yahooCard = (page: HTMLElement) => page.querySelector('app-yahoo-league-sync');
  const espnCard = (page: HTMLElement) => page.querySelector('app-espn-league-sync');

  it('offers both platforms with none pre-selected when both are available', () => {
    const page = renderSync(false, true);

    expect(tabs(page).length).toEqual(2);
    expect(page.textContent).toContain('Choose Yahoo or ESPN');
    // Nothing pre-selected — no sync widget until the user picks a platform.
    expect(yahooCard(page)).toBeNull();
    expect(espnCard(page)).toBeNull();
  });

  it('opens on the platform of the league last chosen anywhere', () => {
    leagueChoice.choose({ platform: 'ESPN', leagueId: '777', name: 'Office League' });
    const page = renderSync(false, true);

    expect(tab(page, 'ESPN').getAttribute('aria-selected')).toBe('true');
    expect(espnCard(page)).toBeTruthy();
  });

  it('reveals the chosen platform sync once a tab is picked', async () => {
    const page = renderSync(false, true);

    await userEvent.click(tab(page, 'ESPN'));

    expect(espnCard(page)).toBeTruthy();
    expect(yahooCard(page)).toBeNull();
  });

  it('hides the ESPN tab and pre-selects Yahoo as the only platform on offer', () => {
    const page = renderSync(false, false);

    expect(tabs(page).length).toEqual(1);
    expect(tabs(page)[0].textContent?.trim()).toContain('Yahoo');
    expect(tabs(page)[0].getAttribute('aria-selected')).toEqual('true');
    expect(page.textContent).toContain('On Yahoo?');
    expect(page.textContent).not.toContain('ESPN');
    // The one platform's sync is open already — there was no alternative to choose between.
    expect(yahooCard(page)).toBeTruthy();
  });

  it('hides the Yahoo tab and pre-selects ESPN during the Yahoo off-season', () => {
    const page = renderSync(true, true);

    expect(tabs(page).length).toEqual(1);
    expect(tabs(page)[0].textContent?.trim()).toContain('ESPN');
    expect(tabs(page)[0].getAttribute('aria-selected')).toEqual('true');
    expect(page.textContent).toContain('On ESPN?');
    expect(page.textContent).not.toContain('Yahoo');
    expect(espnCard(page)).toBeTruthy();
  });

  it('hides the whole section when neither platform can be synced', () => {
    const page = renderSync(true, false);

    expect(page.querySelector('.league-sync-title')).toBeNull();
    expect(page.querySelector('.provider-picker')).toBeNull();
    expect(yahooCard(page)).toBeNull();
    expect(espnCard(page)).toBeNull();
  });

  it('does not default to Yahoo for an already-synced projection while Yahoo is off', () => {
    const lastSync: YahooSync = { leagueName: 'My League', leagueKey: 'nhl.l.1', syncedAt: 't' };
    const page = renderSync(true, true, { lastSync });

    expect(yahooCard(page)).toBeNull();
    // ESPN is the only platform left, so it takes the pre-selection.
    expect(espnCard(page)).toBeTruthy();
  });

  it('defaults to ESPN when the settings were already synced from ESPN', () => {
    const page = renderSync(false, true, { lastEspnLeagueId: '12345', lastEspnSyncedAt: 't' });

    expect(espnCard(page)).toBeTruthy();
    expect(yahooCard(page)).toBeNull();
  });

  it('leaves the picker open on a league id remembered from a sync that was since undone', () => {
    // The id outlives an unsync; the stamp does not, and the stamp is what claims a platform.
    const page = renderSync(false, true, { lastEspnLeagueId: '12345' });

    expect(espnCard(page)).toBeNull();
    expect(yahooCard(page)).toBeNull();
  });

  it('defaults to Yahoo when the projection was already synced from Yahoo', () => {
    const lastSync: YahooSync = { leagueName: 'My League', leagueKey: 'nhl.l.1', syncedAt: 't' };
    const page = renderSync(false, true, { lastSync });

    expect(yahooCard(page)).toBeTruthy();
  });

  it('opens on Yahoo when it is back from a Yahoo connect, whatever it last synced from', () => {
    const page = renderSync(false, true, {
      openOnYahoo: true,
      lastEspnLeagueId: '12345',
      lastEspnSyncedAt: 't',
    });

    expect(yahooCard(page)).toBeTruthy();
    expect(espnCard(page)).toBeNull();
  });

  it("passes each platform's sync on to the host, and the cards what they start from", () => {
    const onYahooSynced = vi.fn();
    const onEspnSynced = vi.fn();
    const lastSync: YahooSync = { leagueName: 'HHL', leagueKey: 'nhl.l.1', syncedAt: 't' };
    const page = renderSync(false, true, {
      lastSync,
      lastEspnLeagueId: '123',
      lastEspnLeagueName: 'Tampa Bay Pro',
      onYahooSynced,
      onEspnSynced,
    });
    const settings = { unsupportedStats: [] } as never;

    expect(cards.yahoo?.lastSync).toBe(lastSync);
    act(() => cards.yahoo?.onSynced?.({ settings, leagueName: 'HHL', leagueKey: 'nhl.l.1' }));
    expect(onYahooSynced).toHaveBeenCalledWith({
      settings,
      leagueName: 'HHL',
      leagueKey: 'nhl.l.1',
    });

    // The ESPN tab is the other platform's while Yahoo is linked, so the host's link goes first.
    setInputs({ lastSync: null });
    act(() => tab(page, 'ESPN').click());
    expect(cards.espn).toMatchObject({
      lastLeagueId: '123',
      lastSyncedAt: null,
      lastLeagueName: 'Tampa Bay Pro',
      disconnectable: false,
    });
    act(() => cards.espn?.onSynced?.({ settings, leagueId: '123' }));
    expect(onEspnSynced).toHaveBeenCalledWith({ settings, leagueId: '123' });
  });

  describe('switching platform while a league is synced', () => {
    const espnLinked: LeagueSyncProps = {
      lastEspnLeagueId: '12345',
      lastEspnSyncedAt: 't',
      lastEspnLeagueName: 'Tampa Bay Pro',
    };
    function renderSynced(props: LeagueSyncProps) {
      const causes: DisconnectCause[] = [];
      const page = renderSync(false, true, {
        ...props,
        onDisconnected: (cause) => causes.push(cause),
      });
      return { page, causes };
    }
    const dialog = (page: HTMLElement) =>
      page.querySelector<HTMLElement>('app-platform-switch-dialog');

    it('asks before leaving the synced ESPN league for the Yahoo tab', async () => {
      const { page, causes } = renderSynced(espnLinked);

      await userEvent.click(tab(page, 'Yahoo'));

      const text = dialog(page)?.textContent;
      expect(text).toContain('Disconnect your ESPN league?');
      expect(text).toContain('Tampa Bay Pro');
      expect(text).toContain('Switching to Yahoo disconnects Tampa Bay Pro on ESPN.');
      // Asking changes nothing yet: the tab and the league are where they were.
      expect(tab(page, 'ESPN').getAttribute('aria-selected')).toEqual('true');
      expect(espnCard(page)).toBeTruthy();
      expect(causes).toEqual([]);
    });

    it('asks the same the other way round, naming the Yahoo league', async () => {
      const lastSync: YahooSync = { leagueName: 'HHL', leagueKey: 'nhl.l.1', syncedAt: 't' };
      const { page } = renderSynced({ lastSync });

      await userEvent.click(tab(page, 'ESPN'));

      const text = dialog(page)?.textContent;
      expect(text).toContain('Disconnect your Yahoo league?');
      expect(text).toContain('HHL');
      expect(text).toContain('Switching to ESPN disconnects HHL on Yahoo.');
    });

    it('keeps the league and the tab when the question is declined', async () => {
      const { page, causes } = renderSynced(espnLinked);
      await userEvent.click(tab(page, 'Yahoo'));

      await userEvent.click(
        page.querySelector('app-platform-switch-dialog .btn-secondary') as HTMLElement,
      );

      expect(dialog(page)).toBeNull();
      expect(tab(page, 'ESPN').getAttribute('aria-selected')).toEqual('true');
      expect(tab(page, 'Yahoo').getAttribute('aria-selected')).toEqual('false');
      expect(causes).toEqual([]);
    });

    it('keeps them too when the question is dismissed with Escape, which goes no further', async () => {
      const { page, causes } = renderSynced(espnLinked);
      await userEvent.click(tab(page, 'Yahoo'));

      await userEvent.keyboard('{Escape}');

      expect(dialog(page)).toBeNull();
      expect(tab(page, 'ESPN').getAttribute('aria-selected')).toEqual('true');
      expect(causes).toEqual([]);
    });

    it('disconnects the league and opens the other tab on confirmation', async () => {
      const { page, causes } = renderSynced(espnLinked);
      await userEvent.click(tab(page, 'Yahoo'));

      await userEvent.click(
        page.querySelector('app-platform-switch-dialog .btn-primary') as HTMLElement,
      );

      expect(causes).toEqual(['platform-switch']);
      expect(dialog(page)).toBeNull();
      expect(yahooCard(page)).toBeTruthy();

      // The host drops the link; the tab the user switched to stays open for the new sync.
      setInputs({ lastEspnSyncedAt: null });

      expect(tab(page, 'Yahoo').getAttribute('aria-selected')).toEqual('true');
      expect(yahooCard(page)).toBeTruthy();
    });

    it('switches without asking when no league is synced', async () => {
      // A remembered id is where the next import starts, not a link.
      const { page, causes } = renderSynced({ lastEspnLeagueId: '12345' });

      await userEvent.click(tab(page, 'ESPN'));
      await userEvent.click(tab(page, 'Yahoo'));

      expect(dialog(page)).toBeNull();
      expect(yahooCard(page)).toBeTruthy();
      expect(causes).toEqual([]);
    });

    it("says nothing about the other platform's league on the tab itself", () => {
      const { page } = renderSynced(espnLinked);

      expect(page.textContent).not.toContain('replaces it');
    });
  });

  describe('disconnecting a league', () => {
    const yahooSync: YahooSync = { leagueName: 'HHL', leagueKey: '465.l.9', syncedAt: 'then' };

    it('offers nothing to disconnect while no league is linked', async () => {
      const page = renderSync(false, true, { lastEspnLeagueId: '123' });

      // A remembered ESPN id is where the next import starts, not a link: no line, no question.
      expect(page.textContent).not.toContain('Disconnect');
      await userEvent.click(tab(page, 'ESPN'));
      await userEvent.click(tab(page, 'Yahoo'));
      expect(page.querySelector('app-platform-switch-dialog')).toBeNull();
    });

    it("hands the button to the linked platform's own synced line, and passes its press on", () => {
      const onDisconnected = vi.fn();
      const page = renderSync(false, true, { lastSync: yahooSync, onDisconnected });

      expect(cards.yahoo?.disconnectable).toBe(true);
      // Stated once, where the link is named: no second line of its own.
      expect(page.querySelector('app-synced-line')).toBeNull();
      expect(page.textContent).not.toContain('locked to');
      act(() => cards.yahoo?.onDisconnected?.());

      expect(onDisconnected).toHaveBeenCalledWith('button');
    });

    it('hands it to the ESPN panel for a linked ESPN league', () => {
      const page = renderSync(false, true, {
        lastEspnLeagueId: '123',
        lastEspnSyncedAt: 'then',
        lastEspnLeagueName: 'Tampa Bay Pro',
      });

      expect(cards.espn?.disconnectable).toBe(true);
      expect(page.querySelector('app-synced-line')).toBeNull();
    });

    it("still offers it while the league's platform cannot be synced", async () => {
      const onDisconnected = vi.fn();
      const page = renderSync(true, true, { lastSync: yahooSync, onDisconnected });

      // Only ESPN is on offer, so no panel names the Yahoo link: a line of its own does.
      const line = page.querySelector('app-synced-line') as HTMLElement;
      expect(line.textContent).toContain('Synced with HHL');
      expect(cards.espn?.disconnectable).toBe(false);
      await userEvent.click(line.querySelector('button') as HTMLButtonElement);

      expect(onDisconnected).toHaveBeenCalledWith('button');
    });

    it('still offers it with no platform to sync from at all', async () => {
      const onDisconnected = vi.fn();
      const page = renderSync(true, false, { lastSync: yahooSync, onDisconnected });

      const line = page.querySelector('app-synced-line') as HTMLElement;
      expect(line.textContent).toContain('Synced with HHL');
      await userEvent.click(line.querySelector('button') as HTMLButtonElement);

      expect(onDisconnected).toHaveBeenCalledWith('button');
    });

    it('names a linked ESPN league by its stamp', async () => {
      const page = renderSync(false, true, {
        lastEspnLeagueId: '123',
        lastEspnSyncedAt: 'then',
        lastEspnLeagueName: 'Puck Luck Dynasty',
      });

      await userEvent.click(tab(page, 'Yahoo'));

      expect(page.querySelector('app-platform-switch-dialog')?.textContent).toContain(
        'Switching to Yahoo disconnects Puck Luck Dynasty on ESPN.',
      );
    });
  });
});
