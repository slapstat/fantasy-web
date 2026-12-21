import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DraftPlayerLookup } from '../../../../src/app/draft-mode/draft-player-lookup';
import type { Player } from '../../../../src/app/models/player.model';
import type { PositionFilter, ScoredProjection } from '../../../../src/app/models/projection.model';
import { loadTooltips } from '../../../shared/tooltip/tooltip';
import { DraftPlayerLookupContext } from '../player-lookup';
import { DraftAvailablePanel, type DraftAvailablePanelProps } from './draft-available-panel';

// Angular's draft-available-panel.spec.ts, case for case, on the same inputs. Angular's mocks the
// lookup to call every player Connor McDavid of EDM and to say whether the board draws avatars;
// this one hands the panel a pool that answers the same. Where Angular's subscribes to an output,
// this one passes the matching `on…` prop.

function player(id: number, headshot?: string): Player {
  return {
    type: 'skater',
    id,
    name: 'Connor McDavid',
    teamAbbrev: 'EDM',
    headshot,
    positions: new Set(['C']),
    stats: { scoring: {} as never, utility: { gp: 82, toiPerGame: 1200 } },
  };
}

/** A pool of the players the cases draw, with a picture somewhere in it while avatars are on. */
function lookupFor(showAvatars: boolean): DraftPlayerLookup {
  return new DraftPlayerLookup([
    player(97),
    player(31),
    player(1, showAvatars ? 'https://cdn.test/1.png' : undefined),
  ]);
}

const BASE: DraftAvailablePanelProps = {
  editingInfo: null,
  searchTerm: '',
  positionFilters: [{ value: 'ALL', label: 'All' }],
  selectedPositions: ['ALL'],
  showStats: false,
  pageSizeOptions: [{ label: '50', value: 50 }],
  pageSize: 50,
  scoreHeading: 'Value',
  visibleAvailable: [],
  availableCount: 0,
  hasMore: false,
  isMyPick: true,
  isComplete: false,
  scoringType: 'category',
  statColumns: [],
};

function renderWith(props: DraftAvailablePanelProps, showAvatars = true) {
  const lookup = lookupFor(showAvatars);
  const tree = (next: DraftAvailablePanelProps) => (
    <DraftPlayerLookupContext value={lookup}>
      <DraftAvailablePanel {...next} />
    </DraftPlayerLookupContext>
  );
  const rendered = render(tree(props));
  return {
    ...rendered,
    rerenderWith: (next: DraftAvailablePanelProps) => rendered.rerender(tree(next)),
  };
}

describe('DraftAvailablePanel', () => {
  beforeAll(() => loadTooltips());

  function panelProps(
    selectedPositions: readonly PositionFilter[],
    pageSize = 50,
    availableCount = 0,
  ): DraftAvailablePanelProps {
    return {
      ...BASE,
      positionFilters: [
        { value: 'ALL', label: 'All' },
        { value: 'C', label: 'C' },
        { value: 'LW', label: 'LW' },
      ],
      selectedPositions,
      pageSizeOptions: [
        { label: '50', value: 50 },
        { label: '100', value: 100 },
      ],
      pageSize,
      availableCount,
    };
  }

  function renderPanel(
    selectedPositions: readonly PositionFilter[],
    pageSize = 50,
    availableCount = 0,
    showAvatars = true,
  ) {
    return renderWith(panelProps(selectedPositions, pageSize, availableCount), showAvatars);
  }

  function chips(container: HTMLElement): HTMLButtonElement[] {
    return Array.from(container.querySelectorAll<HTMLButtonElement>('.filter-chip'));
  }

  describe('the draft button', () => {
    const row = {
      projection: { playerId: 97 },
      score: { fantasyPoints: 400, zScore: 10.05 },
      qualified: true,
    } as unknown as ScoredProjection;

    const renderRow = (isMyPick: boolean, locked = false) =>
      renderWith({
        ...BASE,
        locked,
        visibleAvailable: [row],
        availableCount: 1,
        isMyPick,
      });

    const button = (container: HTMLElement): HTMLButtonElement =>
      container.querySelector('.available-row .row-draft') as HTMLButtonElement;

    /**
     * The stylesheet lays the row out as a grid and puts the score and the button in its rail
     * column on lines of their own, which works only while each is a grid item: a child of the
     * row, not of a wrapper.
     */
    it('puts the score and the button in the row itself', () => {
      const { container } = renderRow(false);

      const rowElement = container.querySelector('.available-row') as HTMLElement;
      expect(rowElement.querySelector(':scope > .row-score')).not.toBeNull();
      expect(rowElement.querySelector(':scope > .row-draft')).not.toBeNull();
    });

    it('keeps a column for the button while there is one', () => {
      const { container } = renderRow(false);

      const list = container.querySelector('.available-list') as HTMLElement;
      expect(list.classList.contains('available-list--no-actions')).toBe(false);
    });

    it('drops the button column on a locked board, which has no button', () => {
      const { container } = renderRow(false, true);

      const list = container.querySelector('.available-list') as HTMLElement;
      expect(button(container)).toBeNull();
      expect(list.classList.contains('available-list--no-actions')).toBe(true);
    });

    // Angular's asks the button for an `appTooltip` input and finds none; this one finds no
    // description on it, and no tip on hovering it.
    it("reads Draft on another team's pick, with no tooltip", async () => {
      const user = userEvent.setup();
      const { container } = renderRow(false);

      expect(button(container).textContent?.trim()).toEqual('Draft');
      expect(button(container).hasAttribute('aria-describedby')).toBe(false);
      await user.hover(button(container));
      expect(screen.queryByRole('tooltip')).toBeNull();
      expect(button(container).getAttribute('aria-label')).toEqual('Draft: Connor McDavid');
    });

    it("reads Draft on the user's own pick too", () => {
      const { container } = renderRow(true);

      expect(button(container).textContent?.trim()).toEqual('Draft');
      expect(button(container).getAttribute('aria-label')).toEqual('Draft: Connor McDavid');
    });
  });

  it("prints the player's place in the available list, not his place among the hits", () => {
    const { container } = renderWith({
      ...BASE,
      searchTerm: 'mar',
      visibleAvailable: [
        {
          projection: { playerId: 97 },
          score: { fantasyPoints: 100, zScore: 1 },
          qualified: true,
        } as unknown as ScoredProjection,
      ],
      boardRanks: new Map([[97, 157]]),
      availableCount: 1,
    });

    expect(container.querySelector('.row-rank')?.textContent?.trim()).toEqual('157');
  });

  /**
   * Label and value side by side ran a league's categories past the row, and the last ones fell
   * to a line of their own. Each stat is a cell with the label over the value, which the
   * stylesheet stacks, so the two have to stay separate elements.
   */
  it('shows each stat as its label with the value under it', () => {
    const { container } = renderWith({
      ...BASE,
      showStats: true,
      visibleAvailable: [
        {
          projection: {
            playerId: 97,
            type: 'skater',
            stats: { utility: {}, scoring: { goals: 48, assists: 98 } },
          },
          score: { fantasyPoints: 100, zScore: 1 },
          qualified: true,
        } as unknown as ScoredProjection,
      ],
      availableCount: 1,
      statColumns: ['goals', 'assists'],
    });

    const cells = Array.from(container.querySelectorAll<HTMLElement>('.stat-chip'));

    expect(
      cells.map((cell) => [
        cell.querySelector('.stat-key')?.textContent?.trim(),
        cell.querySelector('.stat-value')?.textContent?.trim(),
      ]),
    ).toEqual([
      ['Goals', '48'],
      ['Assists', '98'],
    ]);
  });

  /**
   * The strip once wrote every rate to two places, so a .915 goalie and a .906 one both read
   * 0.91. A rate takes the decimals the editor gives it; a count stays whole.
   */
  it('writes each rate stat to the decimals the editor uses for it', () => {
    const { container } = renderWith({
      ...BASE,
      showStats: true,
      visibleAvailable: [
        {
          projection: {
            playerId: 31,
            type: 'goalie',
            stats: { utility: {}, scoring: { w: 33.4, gaa: 2.456, svPct: 0.9149 } },
          },
          score: { fantasyPoints: 100, zScore: 1 },
          qualified: true,
        } as unknown as ScoredProjection,
      ],
      availableCount: 1,
      statColumns: ['w', 'gaa', 'svPct'],
    });

    const values = Array.from(container.querySelectorAll<HTMLElement>('.stat-value')).map((cell) =>
      cell.textContent?.trim(),
    );

    expect(values).toEqual(['33', '2.46', '0.915']);
  });

  it('marks every chosen position as active', () => {
    const { container } = renderPanel(['C', 'LW']);

    const active = chips(container)
      .filter((chip) => chip.classList.contains('active'))
      .map((chip) => chip.textContent?.trim());

    expect(active).toEqual(['C', 'LW']);
  });

  it('prints how many players are still available next to the title', () => {
    const { container } = renderPanel(['ALL'], 50, 412);

    expect(container.querySelector('.available-count')?.textContent?.trim()).toEqual('412');
  });

  // The stats switch is a checkbox: it carries its state as checked, and emits whatever the
  // box ends up as rather than the opposite of what it shows.
  it('checks the stats box only while stats are on, and emits the new state', async () => {
    const user = userEvent.setup();
    const toggled: boolean[] = [];
    const props = { ...panelProps(['ALL']), onStatsToggle: (on: boolean) => toggled.push(on) };
    const { container, rerenderWith } = renderWith(props);
    const box = container.querySelector('.stats-checkbox') as HTMLInputElement;

    expect(box.type).toEqual('checkbox');
    expect(box.checked).toEqual(false);
    await user.click(box);
    expect(toggled).toEqual([true]);

    rerenderWith({ ...props, showStats: true });
    expect(box.checked).toEqual(true);
    await user.click(box);
    expect(toggled).toEqual([true, false]);
  });

  it('emits the chip that was clicked so the parent can toggle it', async () => {
    const user = userEvent.setup();
    const onPositionFilterToggle = vi.fn();
    const { container } = renderWith({ ...panelProps(['C']), onPositionFilterToggle });

    await user.click(chips(container)[2]);

    expect(onPositionFilterToggle.mock.calls).toEqual([['LW']]);
  });

  // The avatar hides itself; the list has to drop the grid column it sat in, or every row's
  // name would slide into the avatar's narrow slot.
  it('drops the avatar column while the board has no avatars to draw', () => {
    const list = (container: HTMLElement): HTMLElement =>
      container.querySelector('.available-list') as HTMLElement;

    expect(list(renderPanel(['ALL'], 50, 1).container).classList).not.toContain(
      'available-list--no-avatars',
    );

    expect(list(renderPanel(['ALL'], 50, 1, false).container).classList).toContain(
      'available-list--no-avatars',
    );
  });

  it('selects the current page size in the dropdown', () => {
    const { container } = renderPanel(['ALL']);

    const select = container.querySelector('.page-size-select') as HTMLSelectElement;

    expect(Array.from(select.options).map((option) => option.textContent?.trim())).toEqual([
      '50',
      '100',
    ]);
    expect(select.value).toEqual('50');
  });

  // The cases below are not in Angular's spec: they pin what the move to React had to rebuild
  // (Angular's `[value]` and `[selected]` bindings, the outputs the page's spec stubs out).

  it('emits the page size picked, as a number, and shows the size the page holds', async () => {
    const user = userEvent.setup();
    const onPageSizeChange = vi.fn();
    const props = { ...panelProps(['ALL'], 100), onPageSizeChange };
    const { container, rerenderWith } = renderWith(props);
    const select = container.querySelector('.page-size-select') as HTMLSelectElement;

    expect(select.value).toEqual('100');
    await user.selectOptions(select, '50');
    expect(onPageSizeChange.mock.calls).toEqual([[50]]);

    rerenderWith({ ...props, pageSize: 50 });
    expect(select.value).toEqual('50');
  });

  // Angular's `[value]`: the box shows the page's term, and what is typed stays as typed while the
  // term the page holds does not change.
  it('writes the search term into the box and emits each change typed', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    const props = { ...panelProps(['ALL']), searchTerm: 'mc', onSearchChange };
    const { rerenderWith } = renderWith(props);
    const box = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search player' });

    expect(box.value).toEqual('mc');
    expect(box.placeholder).toEqual('Search player…');
    await user.type(box, 'd');
    expect(onSearchChange).toHaveBeenLastCalledWith('mcd');
    expect(box.value).toEqual('mcd');

    rerenderWith({ ...props, searchTerm: '' });
    expect(box.value).toEqual('');
  });

  it('offers Pick for the pick being changed, says whose it is, and can cancel', async () => {
    const user = userEvent.setup();
    const onReplace = vi.fn();
    const onCancelEdit = vi.fn();
    const { container } = renderWith({
      ...BASE,
      locked: true,
      editingInfo: { overall: 14, teamName: 'Team 3', mine: false },
      visibleAvailable: [
        {
          projection: { playerId: 97 },
          score: { fantasyPoints: 412.34, zScore: 1 },
          qualified: true,
        } as unknown as ScoredProjection,
      ],
      availableCount: 1,
      scoringType: 'points',
      onReplace,
      onCancelEdit,
    });

    expect(container.querySelector('.available-header h2')).toBeNull();
    expect(container.querySelector('.edit-banner')?.textContent).toEqual(
      'Replacing pick #14 · Team 3Cancel',
    );
    expect(container.querySelector('.available-list')?.classList).not.toContain(
      'available-list--no-actions',
    );
    expect(container.querySelector('.row-score')?.textContent).toEqual('412.3');
    await user.click(screen.getByRole('button', { name: 'Pick' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onReplace).toHaveBeenCalledWith(97);
    expect(onCancelEdit).toHaveBeenCalledTimes(1);
  });

  // Angular's `@if`/`@else if` makes the Draft button anew when the edit ends, so a focused Pick
  // takes its focus away with it rather than handing it to the row's Draft.
  it('draws Draft as a new button when the edit ends, which the focus on Pick does not follow', () => {
    const editing: DraftAvailablePanelProps = {
      ...BASE,
      editingInfo: { overall: 14, teamName: 'Team 3', mine: false },
      visibleAvailable: [
        {
          projection: { playerId: 97 },
          score: { fantasyPoints: 412.34, zScore: 1 },
          qualified: true,
        } as unknown as ScoredProjection,
      ],
      availableCount: 1,
      scoringType: 'points',
    };
    const { rerenderWith } = renderWith(editing);
    const pick = screen.getByRole('button', { name: 'Pick' });
    pick.focus();

    rerenderWith({ ...editing, editingInfo: null });

    const draft = screen.getByRole('button', { name: /^Draft: / });
    expect(draft).not.toBe(pick);
    expect(document.activeElement).not.toBe(draft);
  });

  it('counts what Show more would add, and says so when nobody matches', async () => {
    const user = userEvent.setup();
    const onShowMore = vi.fn();
    const props: DraftAvailablePanelProps = {
      ...BASE,
      visibleAvailable: [
        {
          projection: { playerId: 97 },
          score: { fantasyPoints: 1, zScore: 1 },
          qualified: true,
        } as unknown as ScoredProjection,
      ],
      availableCount: 60,
      hasMore: true,
      onShowMore,
    };
    const { container, rerenderWith } = renderWith(props);

    await user.click(screen.getByRole('button', { name: 'Show more (59 more)' }));
    expect(onShowMore).toHaveBeenCalledTimes(1);

    rerenderWith({ ...props, visibleAvailable: [], availableCount: 0 });
    expect(container.querySelector('.available-list')).toBeNull();
    expect(container.querySelector('.available-empty')?.textContent).toEqual(
      'No available players match.',
    );
  });

  it("lists the best tier left at each position, with a tier's chip on its players", () => {
    const { container } = renderWith({
      ...BASE,
      visibleAvailable: [
        {
          projection: { playerId: 97 },
          score: { fantasyPoints: 1, zScore: 1 },
          qualified: true,
        } as unknown as ScoredProjection,
      ],
      availableCount: 1,
      tierBadges: new Map([[97, { label: 'C1', tooltip: 'Tier 1 of the centers' }]]),
      tierStrip: [
        { position: 'C', tier: 1, remaining: 1, needed: true },
        { position: 'D', tier: 2, remaining: 4, needed: false },
      ],
    });

    const entries = Array.from(container.querySelectorAll<HTMLElement>('.tier-strip-entry'));
    expect(container.querySelector('.tier-strip-label')?.textContent).toEqual('Best tier left');
    expect(entries.map((entry) => entry.textContent)).toEqual(['CT11 left', 'DT24 left']);
    expect(entries.map((entry) => descriptionOf(entry))).toEqual([
      '1 center left in tier 1.',
      '4 defensemen left in tier 2. No open slot for one.',
    ]);
    expect(entries[0].classList).toContain('tier-strip-entry--thin');
    expect(entries[1].classList).toContain('tier-strip-entry--filled');
    const chip = container.querySelector('.tier-chip') as HTMLElement;
    expect(chip.textContent).toEqual('C1');
    expect(descriptionOf(chip)).toEqual('Tier 1 of the centers');
  });
});

/** What a screen reader hears an element described as: its tooltip's text. */
function descriptionOf(element: HTMLElement): string | undefined {
  const id = element.getAttribute('aria-describedby');
  return id ? (document.getElementById(id)?.textContent ?? undefined) : undefined;
}
