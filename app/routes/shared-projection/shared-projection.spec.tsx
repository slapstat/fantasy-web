import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { createRoutesStub, useLocation } from 'react-router';
import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  onTestFinished,
  vi,
} from 'vitest';
import type { ProjectionSummaryResponse } from '../../../src/app/api/models/projection-summary-response';
import type { SharedProjectionResponse } from '../../../src/app/api/models/shared-projection-response';
import { RENAME_ON_OPEN } from '../../../src/app/draft-projection/rename-intent';
import { environment } from '../../../src/environments/environment';
import { HttpError } from '../../http/http-error';
import { analytics } from '../../reporting/reporting';
import { notifications } from '../../shared/toast/notifications';
import { loadTooltips } from '../../shared/tooltip/tooltip';
import { signIn } from '../../testing/session';
import { WithQueryClient } from '../../testing/with-query-client';

// Angular's shared-projection.spec.ts, case for case. What Angular's spec reads off the component
// (the rows, the sort, the columns) is read here off the page, and what it calls on the component
// is pressed on the controls. The table's own row, header and filters are real.

const mocks = vi.hoisted(() => ({
  loadShared: vi.fn(),
  copyFromShare: vi.fn(),
  followShare: vi.fn(),
  listAll: vi.fn(),
  deleteProjection: vi.fn(),
  remember: vi.fn(),
  pending: vi.fn(),
  taken: vi.fn(),
}));

vi.mock('../../projections/projection-api', async (original) => ({
  ...(await original<typeof import('../../projections/projection-api')>()),
  loadShared: mocks.loadShared,
  copyFromShare: mocks.copyFromShare,
  followShare: mocks.followShare,
  listAll: mocks.listAll,
  deleteProjection: mocks.deleteProjection,
}));
vi.mock('./pending-presses', () => ({
  pendingPresses: { remember: mocks.remember, peek: mocks.pending, take: mocks.taken },
}));
vi.mock('../../shared/icon/icon', () => ({
  Icon: ({ name }: { name: string }) => <app-icon data-name={name} />,
}));

const page = await import('./shared-projection');
const SharedProjection = page.default;

const httpError = (status: number) => new HttpError(status, '', undefined);

/** A request the test answers itself, when it is ready to. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('SharedProjection', () => {
  const shared: SharedProjectionResponse = {
    token: 'abc123',
    name: 'My league',
    authorUsername: 'alex',
    season: '20262027',
    createdAt: '2026-08-01T10:00:00Z',
    updatedAt: '2026-08-02T10:00:00Z',
    teams: ['EDM', 'NYR'],
    rookieIds: [],
    data: {
      settings: {
        scoringType: 'points',
        statWeights: { goals: 4.5 },
        activeScoringColumns: ['goals', 'assists'],
        activeUtilityColumns: ['gp'],
        scaleSettings: {},
        decimalSettings: { goals: 0, assists: 0 },
        useDefaultDecimals: true,
        leagueSize: 12,
      },
      players: [
        {
          playerId: 1,
          name: 'Connor McDavid',
          teamAbbrev: 'EDM',
          positions: ['C'],
          headshot: 'https://example.test/mcdavid.png',
          type: 'skater',
          rank: 1,
          value: 412.5,
          stats: { utility: { gp: 82 }, scoring: { goals: 64, assists: 89 } },
        },
        {
          playerId: 101,
          name: 'Igor Shesterkin',
          teamAbbrev: 'NYR',
          type: 'goalie',
          rank: 2,
          value: 301.2,
          stats: { utility: { gp: 58 }, scoring: { w: 36 } },
        },
      ],
    },
  };

  let notifyError: MockInstance<typeof notifications.error>;
  let notifySuccess: MockInstance<typeof notifications.success>;
  let capture: MockInstance<typeof analytics.capture>;

  beforeAll(() => loadTooltips());

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadShared.mockResolvedValue(shared);
    mocks.copyFromShare.mockResolvedValue({ id: 'copy1' });
    mocks.followShare.mockResolvedValue({ projection: { id: 'f1' }, alreadyFollowed: false });
    mocks.listAll.mockResolvedValue([]);
    mocks.deleteProjection.mockResolvedValue(undefined);
    mocks.pending.mockReturnValue(null);
    notifyError = vi.spyOn(notifications, 'error').mockImplementation(() => undefined);
    notifySuccess = vi.spyOn(notifications, 'success').mockImplementation(() => undefined);
    capture = vi.spyOn(analytics, 'capture').mockImplementation(() => undefined);
  });

  /** Where the page sent the reader, or null while they are still on it. */
  let went: { readonly url: string; readonly state: unknown } | null = null;

  /** Lets every answer already given land, and what it draws be drawn. */
  const settle = () =>
    act(async () => {
      // A query's answer is told a timer later than it lands, and may start another.
      for (let turn = 0; turn < 5; turn++) {
        await new Promise((done) => setTimeout(done, 0));
      }
    });

  const start = ({ strict = false } = {}) => {
    went = null;
    function Elsewhere() {
      const { pathname, search, state } = useLocation();
      went = { url: pathname + search, state };
      return null;
    }
    const Stub = createRoutesStub([
      { path: '/s/:token', Component: SharedProjection },
      { path: '*', Component: Elsewhere },
    ]);
    const page = (
      <WithQueryClient>
        <Stub initialEntries={['/s/abc123']} />
      </WithQueryClient>
    );
    return render(strict ? <StrictMode>{page}</StrictMode> : page);
  };

  const open = async (options?: { strict?: boolean }) => {
    const page = start(options);
    await settle();
    return page;
  };

  const $ = <E extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<E>(selector);
  const $$ = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
  const press = async (testId: string) => {
    fireEvent.click(screen.getByTestId(testId));
    await settle();
  };
  const names = () =>
    $$('tr[app-player-row] .player-name-full').map((cell) => cell.textContent.trim());
  const ranks = () => $$('tbody .col-rank').map((cell) => cell.textContent.trim());
  const text = () => document.body.textContent;
  const filterBy = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const search = (term: string) =>
    fireEvent.input($('#shared-player-search')!, { target: { value: term } });
  const sortBy = (column: string) =>
    fireEvent.click(within($('thead')!).getByRole('button', { name: column }));
  /** The columns between the player and the total, by heading. */
  const columns = () => $$('thead .th-sort').map((heading) => heading.textContent.trim());
  const pressNamed = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }));

  // A guard is a loader of the route's (app/session/guards.ts), and a share link has to open for a
  // stranger.
  it('has no guard to turn a visitor away', () => {
    expect(page).not.toHaveProperty('clientLoader');
  });

  it('renders the published rows in the order they were shared', async () => {
    await open();

    expect(names()).toEqual(['Connor McDavid', 'Igor Shesterkin']);
    expect($('tr app-player-headshot img')).not.toBeNull();
  });

  it('carries the headshot into the row, so the page looks like the editor', async () => {
    await open();

    expect($<HTMLImageElement>('tr app-player-headshot img')?.src).toEqual(
      'https://example.test/mcdavid.png',
    );
  });

  // What a board looks like while the BFF has player pictures switched off: it sends none.
  it('draws no headshots when no published player has a picture', async () => {
    mocks.loadShared.mockResolvedValue({
      ...shared,
      data: {
        ...shared.data,
        players: shared.data.players.map((player) => ({ ...player, headshot: undefined })),
      },
    });
    await open();

    expect($('tr app-player-headshot')).toBeNull();
    expect(text()).toContain('Connor McDavid');
  });

  // A visitor cannot open the settings this board was scored with, so a Total Points column with
  // the weights hidden is a number nobody can check.
  it('says what the published totals were scored with', async () => {
    await open();

    expect($('thead')?.textContent).toContain('4.5');
    expect($('thead input')).toBeNull();
  });

  it('renders the published value rather than recomputing it', async () => {
    await open();

    expect($$('tr[app-player-row] .fan-pts-cell').map((cell) => cell.textContent)).toEqual([
      '412.5',
      '301.2',
    ]);
  });

  it('filters by position without touching the published order', async () => {
    await open();

    filterBy('Position', 'G');

    expect(names()).toEqual(['Igor Shesterkin']);
  });

  // A published board ranks everyone together, so a reader who narrows it to one position is
  // looking at rows numbered 7, 10, 13. The editor counts the position and keeps the board's
  // number in brackets, and a shared board says the same thing.
  describe('narrowing to one position', () => {
    /**
     * Two left wings with a centre above them, so the position's ranks and the board's differ,
     * and a goalie at the foot of it, so there is something to see under the goalie filter.
     */
    const wingers: SharedProjectionResponse = {
      ...shared,
      data: {
        settings: { ...shared.data.settings, activeScoringColumns: ['goals', 'assists', 'w'] },
        players: [
          shared.data.players[0],
          {
            playerId: 2,
            name: 'Jason Robertson',
            teamAbbrev: 'DAL',
            positions: ['LW'],
            type: 'skater',
            rank: 2,
            value: 352.6,
            stats: { utility: { gp: 84 }, scoring: { goals: 35, assists: 47 } },
          },
          {
            playerId: 3,
            name: 'Kirill Kaprizov',
            teamAbbrev: 'MIN',
            positions: ['LW'],
            type: 'skater',
            rank: 3,
            value: 325.9,
            stats: { utility: { gp: 70 }, scoring: { goals: 36, assists: 40 } },
          },
          { ...shared.data.players[1], rank: 4 },
        ],
      },
    };

    beforeEach(() => {
      mocks.loadShared.mockResolvedValue(wingers);
    });

    it('counts the position from one, with the board rank in brackets', async () => {
      await open();

      filterBy('Position', 'LW');

      expect(ranks()).toEqual(['1 (2)', '2 (3)']);
    });

    it('shows the published rank alone while the whole board is on screen', async () => {
      await open();

      expect(ranks()).toEqual(['1', '2', '3', '4']);
    });

    it('numbers the rows in the order of the column being sorted', async () => {
      await open();

      filterBy('Position', 'LW');
      // Kaprizov outscores Robertson, so this puts the board's third row on top of the two.
      sortBy('Goals');

      expect(ranks()).toEqual(['1 (3)', '2 (2)']);
    });

    it('numbers a sorted whole board from one, with the board rank in brackets', async () => {
      await open();

      sortBy('Goals');

      // McDavid, then Kaprizov over Robertson, and the goalie with no goals last.
      expect(ranks()).toEqual(['1 (1)', '2 (3)', '3 (2)', '4 (4)']);
    });

    /** The cells of the first row: rank, name, the columns on screen, and the value. */
    const firstRowCells = () => $$('tbody tr:first-child td').length;

    it('drops the goalie columns when the filter leaves only skaters', async () => {
      await open();

      filterBy('Position', 'LW');

      expect(columns()).toEqual(['GP', 'Goals', 'Assists']);
      // Rank, name, GP, goals, assists, value: no column of dashes where the wins would be.
      expect(firstRowCells()).toEqual(6);
    });

    it('drops the skater columns when the filter leaves only goalies', async () => {
      await open();

      filterBy('Position', 'G');

      expect(columns()).toEqual(['GP', 'Wins']);
      // Rank, name, GP, wins, value.
      expect(firstRowCells()).toEqual(5);
    });

    it('falls back to the published order when the sorted column is filtered away', async () => {
      await open();

      sortBy('Wins');
      filterBy('Position', 'LW');

      expect($('th.summary-pts-col')?.classList).toContain('sorted');
      expect(names()).toEqual(['Jason Robertson', 'Kirill Kaprizov']);
    });

    // Angular's `keepSortOnScreen` effect: the columns can leave with a pick as well.
    it('falls back to the published order when a pick takes the sorted column away', async () => {
      await open();

      sortBy('Wins');
      search('robertson');
      fireEvent.click(screen.getByRole('option', { name: /Jason Robertson/ }));

      expect(columns()).toEqual(['GP', 'Goals', 'Assists']);
      expect($('th.summary-pts-col')?.classList).toContain('sorted');
    });

    // The columns are goalie columns before and after, so only the choice itself asks.
    it('falls back when the column had already left with the board, read again', async () => {
      signIn();
      mocks.copyFromShare.mockRejectedValueOnce(httpError(412));
      await open();
      search('shester');
      fireEvent.click(screen.getByRole('option', { name: /Igor Shesterkin/ }));
      sortBy('Wins');
      mocks.loadShared.mockResolvedValue({
        ...wingers,
        data: {
          ...wingers.data,
          settings: { ...wingers.data.settings, activeScoringColumns: ['goals', 'assists'] },
        },
      });
      await press('copy-board');
      expect($('th.summary-pts-col')?.classList).not.toContain('sorted');

      filterBy('Position', 'G');

      expect($('th.summary-pts-col')?.classList).toContain('sorted');
    });

    it('keeps a sorted column the filter still shows', async () => {
      await open();

      sortBy('Goals');
      filterBy('Position', 'LW');

      expect($('th.summary-pts-col')?.classList).not.toContain('sorted');
      expect(names()).toEqual(['Kirill Kaprizov', 'Jason Robertson']);
    });
  });

  it('sorts by a stat column when its header is clicked', async () => {
    await open();

    sortBy('Goals');
    expect(names()).toEqual(['Connor McDavid', 'Igor Shesterkin']);
    expect($('th.summary-pts-col')?.classList).not.toContain('sorted');

    // Again turns it round; a goalie has no goals, and sorts last either way.
    fireEvent.click($('th.col-name')!);
    fireEvent.click($('th.col-name')!);
    expect(names()).toEqual(['Igor Shesterkin', 'Connor McDavid']);
  });

  it("credits the owner's username", async () => {
    await open();

    expect($('.shared-byline')?.textContent).toContain('By alex · Points league · 12 teams');
  });

  // The board follows the author's edits, so a reader needs to know how fresh it is.
  it('says when the author last changed the board', async () => {
    await open();

    expect($('.shared-byline time')?.getAttribute('datetime')).toEqual('2026-08-02T10:00:00Z');
    expect($('.shared-byline')?.textContent).toContain('Updated Aug 2, 2026');
  });

  it("shows the owner's picture beside their name", async () => {
    mocks.loadShared.mockResolvedValue({
      ...shared,
      authorAvatar: '/shared/abc123/avatar?v=1788256800',
    });
    await open();

    const picture = $<HTMLImageElement>('.author-avatar img');
    expect(picture?.getAttribute('src')).toEqual(
      `${environment.apiUrl}/shared/abc123/avatar?v=1788256800`,
    );
    // Beside the name it belongs to, so a screen reader is not told it twice.
    expect(picture?.getAttribute('alt')).toEqual('');
  });

  it("falls back to the initial of the owner's name when they have no picture", async () => {
    await open();

    expect($('.author-avatar img')).toBeNull();
    expect($('.author-avatar')?.textContent.trim()).toEqual('A');
  });

  it('treats a withdrawn link as gone rather than as a failure to retry', async () => {
    mocks.loadShared.mockRejectedValue(httpError(404));
    await open();

    expect(screen.getByRole('heading', { name: "This link isn't active" })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Make your own projection' }).getAttribute('href'),
    ).toEqual('/');
  });

  it('offers a retry for any other failure, which reads the board again', async () => {
    mocks.loadShared.mockRejectedValueOnce(httpError(0));
    await open();
    expect(text()).toContain("Couldn't load this projection");

    pressNamed('Try again');
    await settle();

    expect(mocks.loadShared).toHaveBeenCalledTimes(2);
    expect(names()).toEqual(['Connor McDavid', 'Igor Shesterkin']);
  });

  describe('paging through a long board', () => {
    /** A real board is the owner's whole pool; 2 rows say nothing about what 1600 do. */
    const long: SharedProjectionResponse = {
      ...shared,
      data: {
        ...shared.data,
        players: Array.from({ length: 400 }, (_, index) => ({
          playerId: 1000 + index,
          name: `Skater ${index}`,
          teamAbbrev: 'EDM',
          positions: index % 2 === 0 ? ['C'] : ['D'],
          type: 'skater' as const,
          rank: index + 1,
          value: 400 - index,
          stats: { utility: { gp: 82 }, scoring: { goals: 400 - index, assists: index } },
        })),
      },
    };

    beforeEach(() => {
      mocks.loadShared.mockResolvedValue(long);
    });

    const showMore = () => pressNamed(/^Show (top|all) /);

    it('opens on the top 50 rather than the whole board', async () => {
      await open();

      expect(names()[0]).toEqual('Skater 0');
      expect($('table')?.getAttribute('aria-rowcount')).toEqual('51');
      expect(text()).toContain('Showing 50 of 400');
    });

    it('steps from the top 50 to 100, 200, 300 and then the whole board', async () => {
      await open();

      for (const [label, shown] of [
        ['Show top 100', 100],
        ['Show top 200', 200],
        ['Show top 300', 300],
        ['Show all 400', 400],
      ] as const) {
        pressNamed(label);
        expect(text()).toContain(`Showing ${shown} of 400`);
      }
    });

    it('offers Show all as soon as the next step would reach the end', async () => {
      await open();

      filterBy('Position', 'D');
      showMore();

      expect(text()).toContain('Showing 100 of 200');
      expect(text()).toContain('Show all 200');
    });

    it('stops offering Show more once the last row is on screen', async () => {
      await open();

      for (let step = 0; step < 4; step++) {
        showMore();
      }

      expect(text()).not.toContain('Show top');
      expect(text()).not.toContain('Show all');
      expect(text()).toContain('Showing 400 of 400');
    });

    it('draws only the rows near the screen once the whole board is shown', async () => {
      await open();

      for (let step = 0; step < 4; step++) {
        showMore();
      }

      const drawn = $$('tr[app-player-row]');
      expect(drawn.length).toBeLessThan(100);
      expect(drawn[0].getAttribute('aria-rowindex')).toEqual('2');
      expect(drawn[1].getAttribute('aria-rowindex')).toEqual('3');
      expect($('table')?.getAttribute('aria-rowcount')).toEqual('401');
      expect($('tbody.row-spacer')).not.toBeNull();
      expect(text()).toContain('Showing 400 of 400');
    });

    it('offers Show less only once the board has grown', async () => {
      await open();
      expect(text()).not.toContain('Show less');

      showMore();

      expect(text()).toContain('Show less');
    });

    it('walks Show less back one step at a time and returns to the footer', async () => {
      // jsdom lays nothing out, so it has no scrollIntoView to call.
      const scrolled: { element: Element; shown: string }[] = [];
      const scrollIntoView = vi.fn(function (this: Element) {
        scrolled.push({ element: this, shown: this.textContent });
      });
      Element.prototype.scrollIntoView = scrollIntoView;
      onTestFinished(() => {
        delete (Element.prototype as Partial<Element>).scrollIntoView;
      });
      await open();
      for (let step = 0; step < 4; step++) {
        showMore();
      }
      expect(scrollIntoView).not.toHaveBeenCalled();

      pressNamed('Show less');
      expect(text()).toContain('Showing 300 of 400');
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      // Once the rows are gone, not before: the footer is where it will stay.
      expect(scrolled[0].element.className).toContain('table-footer');
      expect(scrolled[0].shown).toContain('Showing 300 of 400');

      pressNamed('Show less');
      pressNamed('Show less');
      pressNamed('Show less');
      expect(text()).toContain('Showing 50 of 400');
      expect(text()).not.toContain('Show less');
    });

    it('goes back to the top 50 when the filter or the sort changes', async () => {
      await open();

      showMore();
      filterBy('Position', 'D');
      expect(text()).toContain('Showing 50 of 200');

      showMore();
      sortBy('Goals');
      expect(text()).toContain('Showing 50 of 200');
    });
  });

  // Every reader holds the whole board, so a column heading is answered here, not by the server.
  describe('ordering a shared board', () => {
    it('reads the whole board once, with no order or filter to ask for', async () => {
      await open();

      expect(mocks.loadShared).toHaveBeenCalledExactlyOnceWith('abc123');
    });

    it('sorts in the browser without asking the server again', async () => {
      await open();

      sortBy('Goals');
      await settle();

      expect(mocks.loadShared).toHaveBeenCalledOnce();
      expect(names()).toEqual(['Connor McDavid', 'Igor Shesterkin']);
    });
  });

  // The board carries the same four controls the editor's table has, all answered here.
  describe('narrowing a shared board', () => {
    const rookieBoard: SharedProjectionResponse = { ...shared, rookieIds: [101] };

    it('searches the rows by name', async () => {
      await open();

      search('shester');

      expect(names()).toEqual(['Igor Shesterkin']);
    });

    it('shows only the picked players while any are picked', async () => {
      await open();

      search('shester');
      fireEvent.click(screen.getByRole('option', { name: /Igor Shesterkin/ }));
      search('');

      expect(names()).toEqual(['Igor Shesterkin']);
    });

    it('narrows to one team', async () => {
      await open();

      filterBy('Team', 'NYR');

      expect(names()).toEqual(['Igor Shesterkin']);
    });

    it('offers the teams the server names for the board', async () => {
      await open();

      const offered = [...screen.getByLabelText<HTMLSelectElement>('Team').options];
      expect(offered.map((option) => option.value)).toEqual(['ALL', 'EDM', 'NYR']);
    });

    it('keeps only the rookies when the filter is on', async () => {
      mocks.loadShared.mockResolvedValue(rookieBoard);
      await open();
      // Marked on the goalie's row and on nobody else's.
      expect($$('tr[app-player-row]').map((row) => !!row.querySelector('.rookie-badge'))).toEqual([
        false,
        true,
      ]);

      fireEvent.click(screen.getByLabelText('Rookies only'));

      expect(names()).toEqual(['Igor Shesterkin']);
    });

    // Which is the ordinary answer wherever the projection service is not running.
    it('offers no rookie filter when the server could not say who is one', async () => {
      await open();

      expect($('#shared-rookies-only')).toBeNull();
    });

    it('narrows the board without asking the server again', async () => {
      mocks.loadShared.mockResolvedValue(rookieBoard);
      await open();

      filterBy('Team', 'NYR');
      fireEvent.click(screen.getByLabelText('Rookies only'));
      search('shester');
      await settle();

      expect(mocks.loadShared).toHaveBeenCalledOnce();
    });
  });

  /** The bubble under the pointer, and the description a screen reader is given. */
  const expectTooltip = (button: HTMLElement, tip: string) => {
    const description = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toEqual(tip);
    act(() => {
      button.dispatchEvent(new MouseEvent('mouseenter'));
    });
    expect(screen.getByRole('tooltip').textContent).toEqual(tip);
    act(() => {
      button.dispatchEvent(new MouseEvent('mouseleave'));
    });
  };

  describe('taking a copy of a shared board', () => {
    // The offer is the same for everyone; what differs is what pressing it costs you first.
    it('offers both to a visitor without an account too', async () => {
      await open();

      expect(screen.getByTestId('copy-board')).toBeTruthy();
      expect(screen.getByTestId('draft-board')).toBeTruthy();
    });

    // The labels name where you end up; that a copy is taken is what the tooltip is for.
    it('explains on each button that it takes a copy', async () => {
      await open();

      for (const [testId, tip] of [
        ['copy-board', 'Create an editable copy of this projection'],
        ['draft-board', 'Draft using this projection'],
      ]) {
        expectTooltip(screen.getByTestId(testId), tip);
      }
    });

    it('explains on the follow button that it adds the projection to the library', async () => {
      await open();

      expectTooltip(screen.getByTestId('follow-board'), 'Add this projection to your library');
    });

    // The press is the decision; the account is the paperwork.
    it('takes a visitor without an account to the account form instead of copying', async () => {
      await open();

      await press('draft-board');

      expect(mocks.copyFromShare).not.toHaveBeenCalled();
      expect(mocks.remember).toHaveBeenCalledWith('abc123', 'draft', '2026-08-02T10:00:00Z');
      expect(went?.url).toEqual('/register?returnUrl=%2Fs%2Fabc123&reason=shared-board');
    });

    it('writes down the other button the same way', async () => {
      await open();

      await press('copy-board');

      expect(mocks.remember).toHaveBeenCalledWith('abc123', 'projection', '2026-08-02T10:00:00Z');
    });

    // The point of writing the press down rather than hanging it on the return URL: a link cannot
    // assert it.
    it('leaves nothing on the return URL for a forwarded link to carry', async () => {
      await open();

      await press('draft-board');

      expect(went?.url).not.toContain('action');
    });

    // Both offers are what the page is for, so neither is under a board to be scrolled past.
    it('puts both offers above the table', async () => {
      signIn();
      await open();

      const actions = $('.board-actions')!;
      expect(
        actions.compareDocumentPosition($('table')!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(within(actions).getByTestId('copy-board')).toBeTruthy();
      expect(within(actions).getByTestId('draft-board')).toBeTruthy();
    });

    it('leaves a signed-in reader no card under the table to scroll to', async () => {
      signIn();
      await open();

      expect($('.cta')).toBeNull();
    });

    it('copies the projection and opens it ready to be renamed', async () => {
      signIn();
      await open();

      await press('copy-board');

      expect(mocks.copyFromShare).toHaveBeenCalledWith('abc123', '2026-08-02T10:00:00Z');
      expect(went).toEqual({ url: '/projections/copy1', state: { [RENAME_ON_OPEN]: true } });
      expect(capture).toHaveBeenCalledWith('shared_projection_imported', {
        destination: 'projection',
      });
    });

    // A link follows its projection, so the board can change while it is being read. The press
    // carries the stamp of the board on screen, and the server refuses a board changed since.
    it('asks for the board it showed, not whatever the link holds by now', async () => {
      signIn();
      await open();

      await press('draft-board');

      expect(mocks.copyFromShare).toHaveBeenCalledWith('abc123', '2026-08-02T10:00:00Z');
    });

    it('reads the board again and says so when the author changed it meanwhile', async () => {
      signIn();
      mocks.copyFromShare.mockRejectedValueOnce(httpError(412));
      await open();
      mocks.loadShared.mockClear();
      const again = deferred<SharedProjectionResponse>();
      mocks.loadShared.mockReturnValue(again.promise);

      await press('copy-board');

      expect(mocks.loadShared).toHaveBeenCalledOnce();
      // The table does not blank to a spinner while the board is read again.
      expect(names()).toEqual(['Connor McDavid', 'Igor Shesterkin']);
      await act(async () => again.resolve({ ...shared, updatedAt: '2026-08-03T10:00:00Z' }));
      await settle();
      expect(went).toBeNull();
      expect(notifyError).not.toHaveBeenCalled();
      expect($('.board-changed')?.textContent).toEqual(
        'alex updated this projection while you were viewing it. Nothing was copied. This is the latest version.',
      );

      // The next press is of the board now on screen.
      mocks.copyFromShare.mockReturnValue(new Promise(() => undefined));
      await press('copy-board');
      expect(mocks.copyFromShare).toHaveBeenLastCalledWith('abc123', '2026-08-03T10:00:00Z');
      expect($('.board-changed')).toBeNull();
    });

    it('says which of the two is copying, and holds the other', async () => {
      signIn();
      mocks.copyFromShare.mockReturnValue(new Promise(() => undefined));
      await open();

      await press('draft-board');

      const copy = screen.getByTestId<HTMLButtonElement>('copy-board');
      // Only the pressed button gets an indicator, which is the whole claim of this test.
      expect($$('app-loading-indicator')).toHaveLength(1);
      expect(screen.getByTestId('draft-board').textContent).toEqual('Copying');
      expect(copy.textContent).toEqual('Create copy');
      expect(copy.disabled).toEqual(true);
    });
  });

  // The third press: following the board rather than taking a copy of it.
  describe('following a shared board', () => {
    const followButton = () => screen.getByTestId<HTMLButtonElement>('follow-board');

    it('offers the follow apart from the two copy buttons', async () => {
      signIn();
      await open();

      expect(followButton().textContent).toEqual('Follow');
      expect($('.board-actions')?.contains(followButton())).toBe(false);
    });

    // Apart, but not adrift: on a line of its own the follow read as a button that had wrapped.
    it('keeps the follow in the same row of offers as the two copy buttons', async () => {
      signIn();
      await open();

      const offers = within($('.board-offers')!);
      for (const id of ['copy-board', 'draft-board', 'follow-board']) {
        expect(offers.getByTestId(id)).toBeTruthy();
      }
    });

    // A bell beside the word, never in place of it: the word is what tells a follow from a copy.
    it('marks the follow with a bell, and the unfollow with the bell struck out', async () => {
      signIn();
      await open();
      expect(followButton().querySelector('app-icon[data-name="follow"]')).not.toBeNull();
      expect(followButton().textContent).toBe('Follow');
      const pressed = followButton();

      await press('follow-board');

      expect(followButton().querySelector('app-icon[data-name="unfollow"]')).not.toBeNull();
      expect(followButton().textContent).toBe('Unfollow');
      // Another button, as Angular's `@if` draws one: the focus goes with the one that was pressed.
      expect(followButton()).not.toBe(pressed);
    });

    // Following tracks the author from here on, so no copy is taken and no stamp is sent.
    it('follows the link and takes no copy', async () => {
      signIn();
      await open();

      await press('follow-board');

      expect(mocks.followShare).toHaveBeenCalledExactlyOnceWith('abc123');
      expect(mocks.copyFromShare).not.toHaveBeenCalled();
      expect(went).toBeNull();
      // Confirmed in a toast that goes away, not in a line left under the button.
      expect(notifySuccess).toHaveBeenCalledWith('Added to My Projections.');
      expect($('.follow-note')).toBeNull();
      expect(followButton().textContent).toContain('Unfollow');
      expect(capture).toHaveBeenCalledWith('shared_projection_followed');
    });

    // 200 rather than 201: the follow was already there, which is a remark and not a failure.
    it('says so quietly when the board is already followed', async () => {
      signIn();
      mocks.followShare.mockResolvedValue({ projection: { id: 'f1' }, alreadyFollowed: true });
      await open();

      await press('follow-board');

      expect(notifyError).not.toHaveBeenCalled();
      expect(notifySuccess).toHaveBeenCalledWith('You already follow this projection.');
      expect(capture).not.toHaveBeenCalledWith('shared_projection_followed');
    });

    it("says beside the button when the link is the reader's own board", async () => {
      signIn();
      mocks.followShare.mockRejectedValue(httpError(400));
      await open();

      await press('follow-board');

      expect(notifyError).not.toHaveBeenCalled();
      expect($('.follow-note')?.textContent).toEqual('This is your own projection.');
    });

    it('says beside the button when the link was taken down meanwhile', async () => {
      signIn();
      mocks.followShare.mockRejectedValue(httpError(404));
      await open();

      await press('follow-board');

      expect(notifyError).not.toHaveBeenCalled();
      expect($('.follow-note')?.textContent).toEqual('This share link is no longer active.');
    });

    it('surfaces any other failure as a toast', async () => {
      signIn();
      mocks.followShare.mockRejectedValue(new Error('boom'));
      await open();

      await press('follow-board');

      expect(notifyError).toHaveBeenCalledExactlyOnceWith(
        "Couldn't follow this projection. Please try again.",
      );
      expect(followButton().disabled).toBe(false);
    });

    /** A row of the reader's projection list, following the link `shareToken`. */
    const followOf = (id: string, shareToken: string) =>
      ({ id, kind: 'imported', origin: { shareToken, authorUsername: 'alex' } }) as unknown;
    const own = { id: 'own', kind: 'projection', name: 'Mine' } as unknown;
    const held = (...rows: unknown[]) => mocks.listAll.mockResolvedValue(rows);

    // The reload that used to offer Follow again to someone already following.
    it('reads on the way in that the board is already followed, and offers Unfollow', async () => {
      signIn();
      held(own, followOf('other', 'zzz'), followOf('f1', 'abc123'));
      await open();

      expect(mocks.listAll).toHaveBeenCalledOnce();
      expect(followButton().textContent).toContain('Unfollow');
      expect(followButton().disabled).toBe(false);
      await press('follow-board');
      expect(mocks.deleteProjection).toHaveBeenCalledWith('f1');
    });

    it("offers Follow when none of the reader's projections follows this link", async () => {
      signIn();
      held(followOf('other', 'zzz'));
      await open();

      expect(followButton().textContent).toBe('Follow');
      expect(followButton().disabled).toBe(false);
    });

    it('holds the button while the follow state is still being read', async () => {
      signIn();
      const list = deferred<ProjectionSummaryResponse[]>();
      mocks.listAll.mockReturnValue(list.promise);
      await open();
      expect(followButton().disabled).toBe(true);

      await act(async () => list.resolve([]));
      await settle();

      expect(followButton().disabled).toBe(false);
    });

    // Nobody signed out can hold a follow, and their press goes to the account form anyway.
    it('does not look the follow up for a visitor without an account', async () => {
      await open();

      expect(mocks.listAll).not.toHaveBeenCalled();
      expect(followButton().disabled).toBe(false);
    });

    // A failed lookup leaves Follow, which still works: the server answers with the follow held.
    it('falls back to Follow when the follow state cannot be read', async () => {
      signIn();
      mocks.listAll.mockRejectedValue(new Error('boom'));
      mocks.followShare.mockResolvedValue({ projection: { id: 'f1' }, alreadyFollowed: true });
      await open();
      expect(followButton().disabled).toBe(false);
      expect(notifyError).not.toHaveBeenCalled();

      await press('follow-board');

      expect(followButton().textContent).toContain('Unfollow');
    });

    it('unfollows, deleting the follow, and offers Follow again', async () => {
      signIn();
      held(followOf('f1', 'abc123'));
      await open();

      await press('follow-board');

      expect(mocks.deleteProjection).toHaveBeenCalledWith('f1');
      expect(mocks.followShare).not.toHaveBeenCalled();
      expect(followButton().textContent).toBe('Follow');
      expect(notifySuccess).toHaveBeenCalledWith('Removed from My Projections.');
      expect($('.follow-note')).toBeNull();
      expect(capture).toHaveBeenCalledWith('shared_projection_unfollowed');
    });

    // The mis-click, undone on the spot: the follow this press made is the one deleted.
    it('unfollows the follow a press on this page just made', async () => {
      signIn();
      mocks.followShare.mockResolvedValue({ projection: { id: 'new1' }, alreadyFollowed: false });
      await open();

      await press('follow-board');
      await press('follow-board');

      expect(mocks.deleteProjection).toHaveBeenCalledWith('new1');
      expect(followButton().textContent).toBe('Follow');
    });

    it('treats a follow that is already gone as unfollowed', async () => {
      signIn();
      held(followOf('f1', 'abc123'));
      mocks.deleteProjection.mockRejectedValue(httpError(404));
      await open();

      await press('follow-board');

      expect(notifyError).not.toHaveBeenCalled();
      expect(followButton().textContent).toBe('Follow');
    });

    it('keeps Unfollow and says so when the unfollow fails', async () => {
      signIn();
      held(followOf('f1', 'abc123'));
      mocks.deleteProjection.mockRejectedValue(new Error('boom'));
      await open();

      await press('follow-board');

      expect(notifyError).toHaveBeenCalledOnce();
      expect(followButton().textContent).toContain('Unfollow');
      expect(followButton().disabled).toBe(false);
    });

    // The same trip a copy makes, and the stored press says which button it was.
    it('writes the press down and sends a signed-out reader to the account form', async () => {
      await open();

      await press('follow-board');

      expect(mocks.remember).toHaveBeenCalledExactlyOnceWith('abc123', 'follow');
      expect(mocks.followShare).not.toHaveBeenCalled();
      expect(went?.url).toEqual('/register?returnUrl=%2Fs%2Fabc123&reason=shared-board');
    });
  });

  // The press that was interrupted by the sign-in, picked back up on the way in. These are as much
  // about the copy not happening on sight as about it happening at all.
  describe('coming back from the account form with the press still in hand', () => {
    it('drafts against the board without being asked twice', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'draft' });
      await open();

      expect(mocks.taken).toHaveBeenCalledExactlyOnceWith('abc123');
      expect(mocks.copyFromShare).toHaveBeenCalledExactlyOnceWith('abc123', undefined);
      expect(went).toEqual({ url: '/draft/new/board/copy1', state: null });
    });

    // Development mounts every page twice; one press is still one copy.
    it('makes one copy of one press under strict mode', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'draft' });
      await open({ strict: true });

      expect(mocks.taken).toHaveBeenCalledOnce();
      expect(mocks.copyFromShare).toHaveBeenCalledOnce();
      expect(went?.url).toEqual('/draft/new/board/copy1');
    });

    // Signing up can take minutes; the copy is still of the board they pressed on.
    it('sends the stamp of the board they pressed on before signing up', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'draft', seenUpdatedAt: '2026-08-01T09:00:00Z' });
      await open();

      expect(mocks.copyFromShare).toHaveBeenCalledWith('abc123', '2026-08-01T09:00:00Z');
    });

    it('opens the copy for editing when that was the button', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'projection' });
      await open();

      expect(went).toEqual({ url: '/projections/copy1', state: { [RENAME_ON_OPEN]: true } });
    });

    // The board used to flash up for the second the copy took, before the editor replaced it.
    it('waits on a spinner rather than the board while the copy is made', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'projection' });
      mocks.copyFromShare.mockReturnValue(new Promise(() => undefined));
      await open();

      expect($$('app-loading-indicator')).toHaveLength(1);
      expect(screen.queryByTestId('copy-board')).toBeNull();
    });

    it('falls back to the board when the copy fails', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'projection' });
      mocks.copyFromShare.mockRejectedValue(new Error('down'));
      await open();

      expect(notifyError).toHaveBeenCalledWith("Couldn't copy this projection. Please try again.");
      expect(await screen.findByTestId('copy-board')).toBeTruthy();
    });

    // The page is about to leave for the editor, so the whole board would be read for nobody.
    it('does not fetch the board while the copy is made', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'projection' });
      mocks.copyFromShare.mockReturnValue(new Promise(() => undefined));
      await open();

      expect(mocks.loadShared).not.toHaveBeenCalled();
    });

    it('fetches the board once when the copy fails after the page has settled', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'projection' });
      const copy = deferred<{ id: string }>();
      mocks.copyFromShare.mockReturnValue(copy.promise);
      await open();

      await act(async () => copy.reject(new Error('down')));
      await settle();

      expect(notifyError).toHaveBeenCalled();
      expect(mocks.loadShared).toHaveBeenCalledExactlyOnceWith('abc123');
      expect(screen.getByTestId('copy-board')).toBeTruthy();
    });

    // A changed board is read again after a press on the page, but here it was never read: the one
    // fetch that letting go of the press makes is already the latest.
    it('fetches the board once when the board changed before the copy was made', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'draft', seenUpdatedAt: '2026-08-01T09:00:00Z' });
      const copy = deferred<{ id: string }>();
      mocks.copyFromShare.mockReturnValue(copy.promise);
      await open();

      await act(async () => copy.reject(httpError(412)));
      await settle();

      expect(mocks.loadShared).toHaveBeenCalledOnce();
      expect(notifyError).not.toHaveBeenCalled();
      expect($('.board-changed')).not.toBeNull();
      expect(screen.getByTestId('draft-board')).toBeTruthy();
    });

    // A follow leaves the reader on the board they came to read, so unlike a copy it does not hold
    // the page on a spinner on the way in.
    it('follows the board on the way back in, and leaves the board on screen', async () => {
      signIn();
      mocks.pending.mockReturnValue({ action: 'follow' });
      await open();

      expect(mocks.followShare).toHaveBeenCalledExactlyOnceWith('abc123');
      expect(mocks.copyFromShare).not.toHaveBeenCalled();
      expect(went).toBeNull();
      expect($('table')).not.toBeNull();
      expect(notifySuccess).toHaveBeenCalledWith('Added to My Projections.');
    });

    // Nobody pressed anything, so nothing is copied.
    it('copies nothing for a reader who simply opened the link', async () => {
      signIn();
      await open();

      expect(mocks.copyFromShare).not.toHaveBeenCalled();
      expect(went).toBeNull();
      expect(screen.getByTestId('draft-board')).toBeTruthy();
    });

    // The trip to the account form did not end in one. The press is spent either way.
    it('shows the board rather than copying when the sign-in did not take', async () => {
      mocks.pending.mockReturnValue({ action: 'draft' });
      await open();

      expect(mocks.taken).toHaveBeenCalledWith('abc123');
      expect(mocks.copyFromShare).not.toHaveBeenCalled();
      expect(went).toBeNull();
      expect(screen.getByTestId<HTMLButtonElement>('draft-board').disabled).toBe(false);
    });
  });

  describe('the board and what it offers', () => {
    // The whole board, for a visitor who has no account as much as for one who does.
    it('shows a signed-out visitor every row, and the way to an account of their own', async () => {
      await open();

      expect(text()).toContain('Showing 2 of 2');
      expect($('.cta-title')?.textContent).toEqual('Make a projection for your own league');
      expect($('.cta-body')).toBeNull();
    });

    it('sends them back to this board once they have signed in or signed up', async () => {
      await open();

      expect(screen.getByTestId('cta-login').getAttribute('href')).toEqual(
        '/login?returnUrl=%2Fs%2Fabc123',
      );
      expect(screen.getByTestId('cta-register').getAttribute('href')).toEqual(
        '/register?returnUrl=%2Fs%2Fabc123',
      );
    });

    it('counts a visit to the board once, and none to a link that is not active', async () => {
      await open();
      sortBy('Goals');
      await settle();
      expect(capture).toHaveBeenCalledExactlyOnceWith('shared_projection_viewed');

      capture.mockClear();
      mocks.loadShared.mockRejectedValue(httpError(404));
      await open();
      expect(capture).not.toHaveBeenCalled();
    });

    it('copies the board and opens a draft against it', async () => {
      signIn();
      await open();

      await press('draft-board');

      expect(mocks.copyFromShare).toHaveBeenCalledWith('abc123', '2026-08-02T10:00:00Z');
      expect(went?.url).toEqual('/draft/new/board/copy1');
      expect(capture).toHaveBeenCalledWith('shared_projection_imported', { destination: 'draft' });
    });

    // db-service numbers a second copy, so both buttons keep working and this page has nothing to
    // say about it.
    it('makes another copy when pressed again, rather than sending them off to find the first', async () => {
      signIn();
      mocks.copyFromShare.mockResolvedValue({ id: 'copy2', name: 'Shared board (2)' });
      await open();

      await press('draft-board');

      expect(went?.url).toEqual('/draft/new/board/copy2');
      expect(text()).not.toContain('You already have a copy');
      expect(notifyError).not.toHaveBeenCalled();
    });

    // A clash can still reach us, but only from two copies landing together. It is worth retrying.
    it('treats a name clash as an ordinary failure now, not as a dead end', async () => {
      signIn();
      mocks.copyFromShare.mockRejectedValue(httpError(409));
      await open();

      await press('draft-board');

      expect(notifyError).toHaveBeenCalledOnce();
      expect(text()).not.toContain('You already have a copy');
      expect(screen.getByTestId<HTMLButtonElement>('draft-board').disabled).toBe(false);
    });

    it('surfaces any other failure and lets them try again', async () => {
      signIn();
      mocks.copyFromShare.mockRejectedValue(new Error('boom'));
      await open();

      await press('draft-board');

      expect(notifyError).toHaveBeenCalledOnce();
      expect(screen.getByTestId<HTMLButtonElement>('draft-board').disabled).toBe(false);
    });

    // Angular's `takeUntilDestroyed`.
    it('drops the answer to a copy once the reader has left the page', async () => {
      signIn();
      const copy = deferred<{ id: string }>();
      mocks.copyFromShare.mockReturnValue(copy.promise);
      const page = await open();
      await press('copy-board');

      page.unmount();
      copy.reject(new Error('down'));
      await waitFor(() => expect(mocks.copyFromShare).toHaveBeenCalledOnce());
      await settle();

      expect(notifyError).not.toHaveBeenCalled();
    });
  });
});
