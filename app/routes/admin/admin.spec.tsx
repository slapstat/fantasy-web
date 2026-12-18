import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../http/http-error';
import { createQueryClient } from '../../http/query-client';
import { renderAt } from '../../testing/render-at';
import { AdminPage, ADMIN_KEYS } from './admin';
import type { AdminCalls, SyncRunResponse } from './admin-calls';

// Angular's admin.spec.ts, case for case. Where Angular's spec calls the component's methods or
// sets its signals, this one presses the buttons and types into the fields that call and set them.

describe('AdminPage', () => {
  const yahooConnection = vi.fn<AdminCalls['yahooConnection']>();
  const connectYahoo = vi.fn<AdminCalls['connectYahoo']>();
  const triggerSync = vi.fn<AdminCalls['triggerSync']>();
  const syncRuns = vi.fn<AdminCalls['syncRuns']>();
  const probeYahooAccess = vi.fn<AdminCalls['probeYahooAccess']>();
  const yahooLeagues = vi.fn<AdminCalls['yahooLeagues']>();
  const calls: AdminCalls = {
    yahooConnection,
    connectYahoo,
    triggerSync,
    syncRuns,
    probeYahooAccess,
    yahooLeagues,
    // The Premium cards' own spec covers them.
    premiumCustomers: () => Promise.resolve([]),
    grantPremium: () => Promise.reject(new Error('not asked')),
    revokePremiumGrants: () => Promise.reject(new Error('not asked')),
  };

  beforeEach(() => {
    yahooConnection.mockReset().mockResolvedValue({ connected: true });
    connectYahoo.mockReset().mockResolvedValue({ authorizeUrl: 'https://example.com/consent' });
    triggerSync.mockReset().mockResolvedValue({ status: 'accepted' });
    syncRuns.mockReset().mockResolvedValue([]);
    probeYahooAccess
      .mockReset()
      .mockResolvedValue({ ok: true, path: '/game/nhl/players', status: 200, players: 25 });
    yahooLeagues.mockReset().mockResolvedValue({ leagues: [] });
  });

  /**
   * The page at `/admin` with `query` (the Yahoo callback's), and its first reads answered. Under
   * fake timers it settles by running the clock, which React Query's and React's own work rides.
   */
  const renderPage = async (query = '') => {
    const queryClient = createQueryClient();
    const view = renderAt(
      <QueryClientProvider client={queryClient}>
        <AdminPage calls={calls} />
      </QueryClientProvider>,
      '/admin' + query,
    );
    await settle();
    return { ...view, queryClient };
  };

  const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * A connect round trip used to end in silence: whatever happened at Yahoo, you were dropped on
   * a page that said nothing about it. That is how a dead connection sat unnoticed for months.
   */
  describe('coming back from Yahoo', () => {
    it('says the connect worked', async () => {
      const { container } = await renderPage('?yahoo=connected');

      expect(container.textContent).toContain('Yahoo account connected.');
    });

    /**
     * The distinction the whole banner exists for: Yahoo refusing the scope is not a mis-click,
     * and reading it as one sends you round the retry loop for nothing.
     */
    it("adds Yahoo's own word when it refused the scope", async () => {
      const { container } = await renderPage('?yahoo=error&reason=declined&detail=invalid_scope');

      const text = container.textContent;
      expect(text).toContain('Yahoo did not return an authorization code');
      expect(text).toContain('no longer allowed to ask for Fantasy Sports data');
    });

    it('ignores a detail it does not recognise', async () => {
      const { container } = await renderPage('?yahoo=error&reason=declined&detail=something-else');

      expect(container.textContent).toContain('Yahoo did not return an authorization code');
    });

    it.each([
      {
        outcome: 'explains a refused code exchange instead of just saying it failed',
        reason: 'exchange_failed',
        phrase: 'Yahoo refused to exchange the code',
      },
      {
        outcome: 'tells you to retry without pausing when the link had expired',
        reason: 'invalid_state',
        phrase: 'had expired',
      },
      {
        outcome: 'says a connect started from another account was not saved',
        reason: 'wrong_account',
        phrase: 'started from a different SlapStat account',
      },
      {
        outcome: 'says an expired or used link was not saved',
        reason: 'link_expired',
        phrase: 'had expired or was already used',
      },
      // A slug we do not recognise must still produce a sentence, not an empty banner.
      {
        outcome: 'falls back to plain words for an unknown reason',
        reason: 'something-we-have-not-seen',
        phrase: 'did not provide a reason',
      },
    ])('$outcome', async ({ reason, phrase }) => {
      const { container } = await renderPage(`?yahoo=error&reason=${reason}`);

      expect(container.textContent).toContain(phrase);
    });

    // Not in Angular's spec: a repeated key is a list to Angular's router, and matches nothing.
    it('reads a repeated key as Angular does', async () => {
      const { container } = await renderPage('?yahoo=error&reason=wrong_account&reason=x');

      expect(container.textContent).toContain('did not provide a reason');
      expect(container.querySelector('.connect-outcome')).not.toBeNull();
    });

    it('says nothing when we did not just come back from Yahoo', async () => {
      const { container } = await renderPage();

      expect(container.textContent).not.toContain('Yahoo account connected.');
    });
  });

  it('shows the connected status from the service', async () => {
    const { container } = await renderPage();

    expect(container.textContent).toContain('Connected');
  });

  it('triggers a sync when the sync button is clicked', async () => {
    const { container } = await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Run sync now' }));
    await settle();

    expect(triggerSync).toHaveBeenCalled();
    expect(container.textContent).toContain('Sync started');
  });

  /**
   * After "Run sync now" the page reads the run history every six seconds until the new run is
   * in, for up to two minutes. That wait belongs to the page: it stops when the page is left
   * (#1295, which Angular's spec pinned ahead of this port).
   */
  describe('waiting for the run a sync started', () => {
    const POLL_MS = 6000;
    const run = (id: number): SyncRunResponse => ({
      id,
      status: 'SUCCESS',
      startedAt: '2026-12-18T04:00:00Z',
      added: [],
      addedCount: 0,
      removed: [],
      removedCount: 0,
    });

    beforeEach(() => {
      syncRuns.mockResolvedValue([run(1)]);
    });

    const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    /** Whether the page is still waiting: its button says so, and cannot be pressed again. */
    const syncing = () => screen.queryByRole('button', { name: 'Run sync now' }) === null;

    /** Renders the page and presses "Run sync now"; the reads counted from here are the wait's. */
    const startSync = async () => {
      const view = await renderPage();
      fireEvent.click(screen.getByRole('button', { name: 'Run sync now' }));
      await settle();
      syncRuns.mockClear();
      return view;
    };

    it('finds the new run, reading the history six seconds after each answer', async () => {
      const { container } = await startSync();
      syncRuns
        .mockResolvedValueOnce([run(1)])
        // A failed read spends its attempt and the wait goes on.
        .mockRejectedValueOnce(new HttpError(502, '/api/v1/admin/player/sync/runs'))
        .mockResolvedValue([{ ...run(2), status: 'success', skaters: 812 }, run(1)]);

      await tick(POLL_MS - 1);
      expect(syncRuns).not.toHaveBeenCalled();
      await tick(1);
      expect(syncRuns).toHaveBeenCalledTimes(1);
      await tick(POLL_MS);
      expect(syncRuns).toHaveBeenCalledTimes(2);
      expect(syncing()).toBe(true);

      await tick(POLL_MS);

      expect(syncRuns).toHaveBeenCalledTimes(3);
      expect(syncing()).toBe(false);
      // The new run heads the page, the old one in the history under it.
      expect(container.querySelector('.run-latest')?.textContent).toContain('812 skaters');
      expect(container.querySelectorAll('.run-history li')).toHaveLength(2);
      expect(container.textContent).not.toContain('Sync started');

      await tick(10 * POLL_MS);
      expect(syncRuns).toHaveBeenCalledTimes(3);
    });

    it('gives up after twenty reads without a new run', async () => {
      const { container } = await startSync();

      await tick(19 * POLL_MS);
      expect(syncRuns).toHaveBeenCalledTimes(19);
      expect(syncing()).toBe(true);

      await tick(POLL_MS);

      expect(syncRuns).toHaveBeenCalledTimes(20);
      expect(syncing()).toBe(false);
      expect(container.textContent).toContain('Sync is taking longer than expected.');

      await tick(10 * POLL_MS);
      expect(syncRuns).toHaveBeenCalledTimes(20);
    });

    it('stops reading the history once the page is left', async () => {
      const { unmount } = await startSync();
      await tick(POLL_MS);
      expect(syncRuns).toHaveBeenCalledTimes(1);

      unmount();
      await tick(20 * POLL_MS);

      expect(syncRuns).toHaveBeenCalledTimes(1);
    });

    it('drops a read still on its way when the page is left', async () => {
      const answer = Promise.withResolvers<SyncRunResponse[]>();
      const { unmount, queryClient } = await startSync();
      syncRuns.mockReturnValue(answer.promise);
      await tick(POLL_MS);
      expect(syncRuns).toHaveBeenCalledTimes(1);

      const written = vi.spyOn(queryClient, 'setQueryData');
      unmount();
      answer.resolve([run(2), run(1)]);
      await tick(0);

      // Nothing is written for the page that is gone, and the wait does not go on.
      expect(written).not.toHaveBeenCalledWith(ADMIN_KEYS.runs, expect.anything());
      await tick(20 * POLL_MS);
      expect(syncRuns).toHaveBeenCalledTimes(1);
    });

    it('starts no wait when the sync is accepted after the page was left', async () => {
      let accept: () => void = () => undefined;
      triggerSync.mockReturnValue(
        new Promise((resolve) => (accept = () => resolve({ status: 'accepted' }))),
      );
      const { unmount } = await startSync();

      unmount();
      accept();
      await tick(20 * POLL_MS);

      expect(syncRuns).not.toHaveBeenCalled();
    });

    it('says the sync could not start, and reads nothing, when the trigger fails', async () => {
      triggerSync.mockRejectedValue(new HttpError(502, '/api/v1/admin/player/sync'));
      const { container } = await startSync();

      await tick(20 * POLL_MS);

      expect(syncing()).toBe(false);
      expect(container.textContent).toContain("Couldn't start the sync.");
      expect(syncRuns).not.toHaveBeenCalled();
    });
  });

  /**
   * The probe exists to make a refusal readable, so a refusal is a result and not an error —
   * showing "could not reach the probe" over Yahoo's own 403 would waste the whole feature.
   */
  describe('the Yahoo access probe', () => {
    const press = async (name: string) => {
      fireEvent.click(screen.getByRole('button', { name }));
      await settle();
    };
    const runProbe = () => press('Run probe');
    /** Replaces what a probe field holds, as typing over it does. */
    const fill = async (label: string, value: string) => {
      const field = screen.getByLabelText(label);
      fireEvent.change(field, { target: { value } });
      await settle();
    };

    it('shows what Yahoo refused, in its own words', async () => {
      probeYahooAccess.mockResolvedValue({
        ok: false,
        path: '/game/nhl/players;start=0;count=25/stats;type=season;season=2026',
        status: 403,
        error: 'This application is not authorized to perform this action.',
      });
      const { container } = await renderPage();

      await runProbe();

      const text = container.textContent;
      expect(text).toContain('Refused');
      expect(text).toContain('HTTP 403');
      expect(text).toContain('This application is not authorized to perform this action.');
      expect(text).toContain('season=2026');
      expect(text).not.toContain('Could not reach the probe');
    });

    it('shows how many players came back when Yahoo served it', async () => {
      const { container } = await renderPage();

      await runProbe();

      const text = container.textContent;
      expect(text).toContain('Yahoo served it');
      expect(text).toContain('25 players');
    });

    it('sends no season filter when the season is left empty', async () => {
      await renderPage();

      await runProbe();

      expect(probeYahooAccess).toHaveBeenCalledWith('nhl', undefined, undefined, undefined);
    });

    /**
     * The question the league mode exists to ask: is a league served where a whole game is
     * refused? It only gets asked if the key actually reaches the call.
     */
    it('asks about a league when a league key is given', async () => {
      await renderPage();
      await fill('League key', '465.l.12345');

      await runProbe();

      expect(probeYahooAccess).toHaveBeenCalledWith('nhl', undefined, '465.l.12345', undefined);
    });

    /**
     * The floor question has to be askable from the page, or it does not get asked: everything we
     * knew until now came from a call that threw and hid Yahoo's answer.
     */
    it('asks whether the account can list its own leagues', async () => {
      await renderPage();

      await press('Can we list our leagues?');

      expect(probeYahooAccess).toHaveBeenCalledWith('nhl', undefined, undefined, 'leagues');
    });

    it('offers the service account league keys to fill it in', async () => {
      yahooLeagues.mockResolvedValue({
        leagues: [{ leagueKey: '465.l.999', name: 'Test League', season: 2026 }],
      });
      const { container } = await renderPage();

      const text = container.textContent;
      expect(text).toContain('465.l.999');
      expect(text).toContain('Test League');
    });

    /**
     * "Connected" while every call is refused is the state that looked like our bug for weeks:
     * the page has to say that Yahoo said no, in Yahoo's words.
     */
    it("shows Yahoo's own refusal when it will not list the leagues", async () => {
      yahooLeagues.mockRejectedValue(
        new HttpError(424, '/api/v1/admin/yahoo/leagues', {
          code: 'YAHOO_ACCESS_DENIED',
          message:
            'Yahoo refused the request: This application is not authorized to perform this action.',
        }),
      );
      const { container } = await renderPage();

      expect(container.textContent).toContain(
        'Yahoo refused the request: This application is not authorized to perform this action.',
      );
    });

    it('keeps the generic line when listing the leagues fails for another reason', async () => {
      yahooLeagues.mockRejectedValue(new HttpError(502, '/api/v1/admin/yahoo/leagues'));
      const { container } = await renderPage();

      expect(container.textContent).toContain(
        "Yahoo would not list the service account's leagues.",
      );
    });

    it('falls back to nhl when the game key is blanked out', async () => {
      await renderPage();
      await fill('Game key', '   ');

      await runProbe();

      expect(probeYahooAccess).toHaveBeenCalledWith('nhl', undefined, undefined, undefined);
    });
  });
});
