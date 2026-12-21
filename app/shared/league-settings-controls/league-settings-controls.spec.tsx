import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LEAGUE_SIZE,
  DEFAULT_ROSTER_SLOTS,
  DEFAULT_STAT_WEIGHTS,
} from '../../../src/app/draft-projection/projection-defaults';
import { carryHandBack } from '../../../src/app/services/yahoo-connect-return-storage';
import type { LeagueSettings } from '../../../src/app/shared/league-settings/league-settings';
import { resetReturnForTests } from '../../leagues/connect-return';
import { renderAt } from '../../testing/render-at';
import type { LeagueSyncProps } from '../league-sync/league-sync';
import type { LeagueSyncDialogProps } from '../league-sync/league-sync-dialog';
import { loadPopovers } from '../popover/popover';
import { loadTooltips } from '../tooltip/tooltip';
import {
  LeagueSettingsControls,
  type LeagueSettingsControlsProps,
} from './league-settings-controls';

// Angular's league-settings-controls.spec.ts, case for case. Angular's mocks every child but the
// import button and reads the component's signals; this one mocks the import dialog and the
// import inside it (recording what the controls hand the import), draws the two menus for real in
// their popovers, and keeps the settings in a host that hands each change back, as every Angular
// host binds them. Where Angular's calls a method, this does what the control bound to it does.

const mocks = vi.hoisted(() => ({
  /** What the controls last handed the import; undefined while it is not drawn. */
  sync: { current: undefined as LeagueSyncProps | undefined },
}));

vi.mock('../league-sync/league-sync-dialog', () => ({
  LeagueSyncDialog: ({ children }: LeagueSyncDialogProps) => (
    <app-league-sync-dialog>{children}</app-league-sync-dialog>
  ),
}));
vi.mock('../league-sync/league-sync', () => ({
  LeagueSync: (props: LeagueSyncProps) => {
    mocks.sync.current = props;
    return <app-league-sync />;
  },
}));

describe('LeagueSettingsControls', () => {
  const league = (): LeagueSettings => ({
    scoringType: 'points',
    statWeights: DEFAULT_STAT_WEIGHTS,
    activeScoringColumns: new Set(['goals', 'assists']),
    activeUtilityColumns: new Set(['gp']),
    leagueSize: DEFAULT_LEAGUE_SIZE,
    rosterSlots: DEFAULT_ROSTER_SLOTS,
    minGoalieGames: 30,
    yahooSync: null,
    espnSync: null,
    lastEspnLeagueId: null,
  });

  beforeAll(async () => {
    await Promise.all([loadPopovers(), loadTooltips()]);
  });

  beforeEach(() => {
    sessionStorage.clear();
    resetReturnForTests();
    mocks.sync.current = undefined;
  });

  /** The controls in a host that keeps the settings, at `path`, as Angular's `MockRender`. */
  const render = (
    settings: LeagueSettings = league(),
    options: Omit<LeagueSettingsControlsProps, 'settings'> & { path?: string } = {},
  ) => {
    const changes = vi.fn<(next: LeagueSettings) => void>();
    const { path = '/', ...props } = options;
    function Host() {
      const [held, setHeld] = useState(settings);
      return (
        <LeagueSettingsControls
          {...props}
          settings={held}
          onSettingsChange={(next) => {
            changes(next);
            setHeld(next);
          }}
        />
      );
    }
    const view = renderAt(<Host />, path);
    /** The settings as the host holds them now. */
    const current = () => changes.mock.lastCall?.[0] ?? settings;
    return { ...view, changes, current };
  };

  const leagueType = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
  const dialog = () => document.querySelector('app-league-sync-dialog');

  /** The Stats menu, opened in its popover. */
  const openStats = async () => {
    const trigger = screen.getByRole('button', { name: 'Stats' });
    await userEvent.click(trigger);
    await waitFor(() => expect(document.querySelector('app-columns-menu')).not.toBeNull());
  };
  const statRow = (abbreviation: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('app-columns-menu .add-row')].find(
      (row) => row.querySelector('.add-key')?.textContent === abbreviation,
    )!;

  /** The League setup menu, opened in its popover. */
  const openLeagueSetup = async (container: HTMLElement) => {
    await userEvent.click(container.querySelector<HTMLButtonElement>('.league-setup')!);
    await waitFor(() => expect(document.querySelector('app-league-settings-menu')).not.toBeNull());
  };

  it('switches the league between points and category', async () => {
    const { current } = render();

    await userEvent.click(leagueType('Category'));

    expect(current().scoringType).toEqual('category');
    expect(leagueType('Category').getAttribute('aria-pressed')).toEqual('true');
    expect(leagueType('Points').getAttribute('aria-pressed')).toEqual('false');
  });

  it('turns a stat on and off without touching the others', async () => {
    const { current } = render();
    await openStats();

    await userEvent.click(statRow('Hits'));
    expect([...current().activeScoringColumns]).toEqual(['goals', 'assists', 'hits']);

    await userEvent.click(statRow('Goals'));
    expect([...current().activeScoringColumns]).toEqual(['assists', 'hits']);
  });

  // As in the editor: a points league with nothing imported has nothing behind the button.
  it('offers League setup only where there is something behind it', async () => {
    const { container } = render();
    const setupButton = () => container.querySelector('.league-setup');

    expect(setupButton()).toBeNull();

    await userEvent.click(leagueType('Category'));

    expect(setupButton()).not.toBeNull();
  });

  it('leaves League setup out when the page asks for size and roster itself', () => {
    const { container } = render({ ...league(), scoringType: 'category' }, { sizing: false });

    expect(container.querySelector('.league-setup')).toBeNull();
  });

  it('invites an import, then names the league it came from', async () => {
    const { container, current } = render();
    expect(container.textContent).toContain('Import league');
    // The one filled button in the group: importing is what the toolbar asks for until a league
    // is connected, after which the slot reports instead and steps back to secondary.
    expect(container.querySelector('.import-league')?.classList).toContain('btn-primary');

    // Angular's spec calls `applyEspn`; here the import it is bound to lands, in the dialog the
    // button opens.
    await userEvent.click(screen.getByRole('button', { name: 'Import league' }));
    act(() =>
      mocks.sync.current?.onEspnSynced?.({
        leagueId: '42',
        leagueName: 'Puck Luck',
        settings: {
          scoringType: 'category',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: [],
          rosterSlots: DEFAULT_ROSTER_SLOTS,
          unsupportedRosterCodes: [],
          unsupportedStats: [],
        },
      }),
    );

    expect(container.textContent).toContain('Synced with Puck Luck');
    expect(container.querySelector('.synced-league')?.classList).toContain('btn-secondary');
    expect(current().scoringType).toEqual('category');
  });

  it('keeps the import dialog open when the league scores something it cannot map', async () => {
    render();
    await userEvent.click(screen.getByRole('button', { name: 'Import league' }));
    expect(dialog()).not.toBeNull();

    act(() =>
      mocks.sync.current?.onYahooSynced?.({
        leagueKey: 'nhl.l.1',
        leagueName: 'HHL',
        settings: {
          scoringType: 'points',
          activeScoringColumns: ['goals'],
          activeUtilityColumns: [],
          rosterSlots: DEFAULT_ROSTER_SLOTS,
          unsupportedRosterCodes: [],
          unsupportedStats: ['faceoffs won'],
        },
      }),
    );

    expect(dialog()).not.toBeNull();
  });

  it('opens the import dialog on Yahoo when a connect started in it comes back to this page', () => {
    // What Angular's landing page hands back for the page a connect started from, carried over
    // the page load to React's: Angular's spec stubs `returnedTo` to answer yes for `/draft`.
    carryHandBack('/draft');
    render(league(), { path: '/draft' });

    expect(dialog()).not.toBeNull();
    expect(mocks.sync.current?.openOnYahoo).toBe(true);
  });

  it('leaves the import dialog closed on an ordinary visit', () => {
    render();
    expect(dialog()).toBeNull();
  });

  describe('with a league imported', () => {
    const imported = (): LeagueSettings => ({
      ...league(),
      yahooSync: { leagueName: 'HHL', leagueKey: '465.l.9', syncedAt: 'then' },
      lastEspnLeagueId: '123',
    });

    /** What the group of league type buttons is described by: its tooltip's text. */
    const groupTip = () => {
      const id = screen
        .getByRole('group', { name: 'League type' })
        .getAttribute('aria-describedby');
      return id ? document.getElementById(id)?.textContent : null;
    };

    it("holds the league type to the league's, wherever the import happened", async () => {
      const { changes, current } = render(imported(), { importing: false });

      await userEvent.click(leagueType('Category'));

      expect(groupTip()).toEqual('Set by HHL');
      expect(changes).not.toHaveBeenCalled();
      expect(current().scoringType).toEqual('points');
      expect(leagueType('Points').disabled).toBe(false);
      expect(leagueType('Category').disabled).toBe(true);
    });

    it('lets go of the league and keeps its settings on disconnect', async () => {
      const { current } = render(imported());
      await userEvent.click(screen.getByRole('button', { name: /Synced with HHL/ }));

      // Angular's spec calls `disconnect()` with its default cause, the Disconnect button.
      act(() => mocks.sync.current?.onDisconnected?.('button'));

      expect(current().yahooSync).toBeNull();
      expect(current().statWeights).toEqual(DEFAULT_STAT_WEIGHTS);
      // Where the next import starts from.
      expect(current().lastEspnLeagueId).toEqual('123');
      // Nothing holds the league type any more.
      expect(groupTip()).toBeNull();
      expect(leagueType('Category').disabled).toBe(false);
    });

    it('closes the import on the Disconnect button, but not on a switch to the other platform', async () => {
      render(imported());
      await userEvent.click(screen.getByRole('button', { name: /Synced with HHL/ }));
      expect(dialog()).not.toBeNull();

      // The user switched tabs to sync a league on the other platform: that sync is still to come.
      act(() => mocks.sync.current?.onDisconnected?.('platform-switch'));
      expect(leagueType('Category').disabled).toBe(false);
      expect(dialog()).not.toBeNull();

      act(() => mocks.sync.current?.onDisconnected?.('button'));
      expect(dialog()).toBeNull();
    });

    // Beyond Angular's spec: League setup's menu, and what the import is handed.
    it('opens League setup on the imported league, whose Re-sync opens the import', async () => {
      const { container } = render({ ...imported(), scoringType: 'category' });

      await openLeagueSetup(container);
      expect(document.querySelector('app-league-settings-menu .sync-league')?.textContent).toEqual(
        'Imported from HHL',
      );
      expect(document.querySelector<HTMLInputElement>('#league-size-input')?.disabled).toBe(true);

      await userEvent.click(screen.getByRole('button', { name: 'Re-sync, change or disconnect' }));

      expect(dialog()).not.toBeNull();
      expect(mocks.sync.current?.lastSync).toEqual(imported().yahooSync);
      expect(mocks.sync.current?.lastEspnLeagueId).toEqual('123');
      expect(mocks.sync.current?.lastEspnSyncedAt).toBeNull();
      expect(mocks.sync.current?.openOnYahoo).toBe(false);
    });
  });

  it('sets the size, the goalie minimum and the roster from League setup', async () => {
    const { container, current } = render({ ...league(), scoringType: 'category' });

    await openLeagueSetup(container);
    fireEvent.input(document.querySelector('#league-size-input')!, { target: { value: '14' } });
    fireEvent.input(document.querySelector('#min-goalie-games-input')!, {
      target: { value: '20' },
    });
    const goalies = [...document.querySelectorAll('app-league-settings-menu .roster-slot')]
      .find((slot) => slot.querySelector('.roster-slot-label')?.textContent === 'G')!
      .querySelector('input')!;
    fireEvent.input(goalies, { target: { value: '3' } });

    expect(current().leagueSize).toEqual(14);
    expect(current().minGoalieGames).toEqual(20);
    expect(current().rosterSlots).toEqual({ ...DEFAULT_ROSTER_SLOTS, g: 3 });
    // The menu says nothing of an import the controls do not offer here.
    expect(document.querySelector('app-league-settings-menu .sync-provenance')).toBeNull();
  });

  it('offers no import, and no League setup on an imported league, where the page does not import', () => {
    const { container } = render(
      {
        ...league(),
        espnSync: { leagueName: 'Puck Luck', leagueId: '42', syncedAt: 'then' },
      },
      { importing: false },
    );

    expect(container.querySelector('app-league-import-button')).toBeNull();
    expect(container.querySelector('.league-setup')).toBeNull();
    expect(leagueType('Points').disabled).toBe(false);
    expect(leagueType('Category').disabled).toBe(true);
  });
});
