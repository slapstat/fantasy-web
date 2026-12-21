import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { FocusEvent } from 'react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../../src/app/draft-projection/projection-settings-section/model';
import type { Goalie, Skater } from '../../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../../src/app/models/position.model';
import type {
  ActiveColumns,
  PlayerScore,
  Projection,
} from '../../../../src/app/models/projection.model';
import type {
  ScoringStatKey,
  SkaterUtilityStatKey,
} from '../../../../src/app/models/stat-key.model';
import { loadPopovers } from '../../popover/popover';
import { loadTooltips } from '../../tooltip/tooltip';
import { PlayerRow, type PlayerRowProps } from './player-row';

// Angular's player-row.spec.ts, case for case. Its children were real there too (the stat cells,
// the headshot, the chips), so this one draws the real row inside a table and reads it as
// Angular's read the fixture's element. A few cases follow for what Angular's spec left to the
// table's: the rank field, the position menu and the focus the table follows.

const mockSkater: Skater = {
  id: 1,
  type: 'skater',
  name: 'Connor McDavid',
  positions: new Set(['C']),
  stats: {
    utility: { gp: 82, toiPerGame: 1320 },
    scoring: {
      stpg: 0,
      stpa: 0,
      stp: 0,
      hatTricks: 0,
      defPoints: 0,
      shifts: 0,
      toi: 0,
      goals: 64,
      assists: 89,
      points: 153,
      plusMinus: 33,
      pim: 36,
      ppg: 22,
      ppa: 38,
      ppp: 60,
      shg: 1,
      sha: 0,
      shp: 1,
      gwg: 8,
      sog: 348,
      shPct: 18.4,
      fw: 812,
      fl: 623,
      hits: 42,
      blocks: 28,
    },
  },
};

const mockSkaterProjection: Projection = {
  type: 'skater',
  playerId: 1,
  stats: {
    scoring: {
      ...mockSkater.stats.scoring,
    },
    utility: { ...mockSkater.stats.utility },
  },
};

const mockGoalie: Goalie = {
  id: 101,
  type: 'goalie',
  name: 'Igor Shesterkin',
  stats: {
    utility: { gp: 58 },
    scoring: {
      otl: 0,
      winPct: 0,
      toi: 0,
      gs: 58,
      w: 36,
      l: 17,
      sho: 3,
      sa: 1720,
      sv: 1565,
      ga: 155,
      gaa: 2.67,
      svPct: 0.91,
    },
  },
};

const mockGoalieProjection: Projection = {
  type: 'goalie',
  playerId: 101,
  stats: {
    scoring: {
      ...mockGoalie.stats.scoring,
    },
    utility: { ...mockGoalie.stats.utility },
  },
};

const mockPlayerScore: PlayerScore = {
  fantasyPoints: 500,
  zScore: 2.5,
};

const mockActiveColumns: ActiveColumns = {
  scoring: new Set<ScoringStatKey>(['goals', 'assists', 'w', 'svPct']),
  utility: new Set<SkaterUtilityStatKey>(['gp', 'toiPerGame']),
};

const DEFAULTS: PlayerRowProps = {
  positionRank: 1,
  totalRank: 1,
  projection: mockSkaterProjection,
  playerScore: mockPlayerScore,
  player: mockSkater,
  showHeadshot: true,
  activeColumns: mockActiveColumns,
  scoringType: 'category',
  decimalSettings: DEFAULT_DECIMAL_SETTINGS,
  isEditing: false,
};

function rowOf(props: PlayerRowProps) {
  return (
    <table>
      <tbody>
        <PlayerRow {...props} />
      </tbody>
    </table>
  );
}

/**
 * Draws the row, as Angular's `setInputs` does the first time; `setInputs` again sets the inputs
 * once more over the same row, from the defaults, as Angular's did.
 */
function setup(overrides: Partial<PlayerRowProps> = {}) {
  const view = render(rowOf({ ...DEFAULTS, ...overrides }));
  return {
    ...view,
    row: view.container.querySelector('tr') as HTMLTableRowElement,
    cells: () => view.container.querySelectorAll('td'),
    setInputs: (next: Partial<PlayerRowProps> = {}) =>
      view.rerender(rowOf({ ...DEFAULTS, ...next })),
  };
}

/** Each chip's position and its colour class, in the order the name cell draws them. */
const positionChips = (container: HTMLElement) =>
  Array.from<HTMLElement>(container.querySelectorAll('.player-name .pos-chip')).map(
    (chip) =>
      `${chip.textContent?.trim()} ${[...chip.classList].find((name) => name.startsWith('pos--'))}`,
  );

/** The tooltip bubble's text, wherever Base UI portals it; empty while none shows. */
const bubbleText = () => (document.querySelector('[role="tooltip"]')?.textContent ?? '').trim();

describe('PlayerRow', () => {
  beforeAll(async () => {
    await Promise.all([loadTooltips(), loadPopovers()]);
  });

  describe('the injury marker', () => {
    const badge = (container: HTMLElement) => container.querySelector<HTMLElement>('.injury-badge');
    /** What the tooltip bubble says while the badge is hovered. */
    const badgeTooltip = async (container: HTMLElement) => {
      fireEvent.mouseEnter(badge(container)!);
      await waitFor(() => expect(bubbleText()).not.toEqual(''));
      return bubbleText();
    };

    it('says nothing about a player who is not on the report', () => {
      const { container } = setup();
      expect(badge(container)).toBeNull();
    });

    it('marks a player who is out and puts the whole report in the tooltip', async () => {
      const { container } = setup({
        injury: {
          playerId: 1,
          status: 'Out',
          bodyPart: 'Knee',
          expectedReturn: '2026-11-07',
        },
      });

      expect(badge(container)!.textContent?.trim()).toBe('OUT');
      expect(await badgeTooltip(container)).toBe('Out, knee, expected back 7 November');
    });

    it('shortens the statuses a roster page already abbreviates', () => {
      const { container, setInputs } = setup({
        injury: { playerId: 1, status: 'Injured Reserve' },
      });
      expect(badge(container)!.textContent?.trim()).toBe('IR');

      setInputs({ injury: { playerId: 1, status: 'Day-To-Day' } });
      expect(badge(container)!.textContent?.trim()).toBe('DTD');

      setInputs({ injury: { playerId: 1, status: 'Suspension' } });
      expect(badge(container)!.textContent?.trim()).toBe('SUSP');
    });

    it('says only what the report says, when it says little', async () => {
      const { container } = setup({ injury: { playerId: 1, status: 'Out' } });

      expect(await badgeTooltip(container)).toBe('Out');
    });
  });

  it('should display skater name and positions', () => {
    const { container } = setup();
    const nameCell = container.querySelector('.player-name')!;
    expect(nameCell.textContent).toContain('Connor McDavid');
    expect(positionChips(container)).toEqual(['C pos--c']);
  });

  /**
   * On a phone the name's span is cut with an ellipsis, and the chips once sat inside it: every
   * name longer than the column lost its positions with its last letters. They live in the
   * group the phone layout puts under the name, so they stay whole however long the name.
   */
  it('keeps the positions out of the span that a long name is cut short in', () => {
    const { container } = setup();
    const nameText = container.querySelector('.player-name-text') as HTMLElement;
    const meta = container.querySelector('.player-identity > .player-meta');

    expect(nameText.textContent?.trim()).toEqual('Connor McDavid');
    expect(nameText.querySelector('.pos-chip')).toBeNull();
    expect(meta?.querySelector('.pos-chip')).not.toBeNull();
    expect(positionChips(container)).toEqual(['C pos--c']);
  });

  describe('the short name a phone shows', () => {
    const nameText = (container: HTMLElement) =>
      container.querySelector('.player-name-text') as HTMLElement;

    /** The stylesheet swaps the two below 640px; the markup carries both at every width. */
    it('carries the short form beside the full name, hidden from a screen reader', () => {
      const { container } = setup({ shortName: 'C. McDavid' });
      const short = nameText(container).querySelector('.player-name-short') as HTMLElement;

      expect(nameText(container).classList).toContain('player-name-text--short');
      expect(nameText(container).querySelector('.player-name-full')?.textContent?.trim()).toEqual(
        'Connor McDavid',
      );
      expect(short.textContent?.trim()).toEqual('C. McDavid');
      expect(short.getAttribute('aria-hidden')).toEqual('true');
    });

    /** No short form (it would collide, or there is none): the full name shows at every width. */
    it('draws the full name alone when there is no short form', () => {
      const { container } = setup({ shortName: null });

      expect(nameText(container).classList).not.toContain('player-name-text--short');
      expect(nameText(container).querySelector('.player-name-short')).toBeNull();
    });
  });

  // The same coloured chips the draft board draws, one per position the skater is eligible for.
  it('draws a coloured chip for every position a skater holds', () => {
    const { container } = setup({
      player: { ...mockSkater, positions: new Set<SkaterPosition>(['C', 'RW']) },
    });

    expect(positionChips(container)).toEqual(['C pos--c', 'RW pos--rw']);
  });

  describe('the headshot', () => {
    const headshot = (container: HTMLElement) => container.querySelector('app-player-headshot');

    // A player without a picture still gets the circle, so his name lines up with the rest.
    it('draws initials for a player without a picture while the table shows headshots', () => {
      const { container } = setup({ showHeadshot: true });

      expect(headshot(container)?.textContent?.trim()).toEqual('CM');
    });

    it('draws nothing beside the name while the table shows no headshots', () => {
      const { container } = setup({ showHeadshot: false });

      expect(headshot(container)).toBeNull();
      expect(container.querySelector('.player-name')!.textContent).toContain('Connor McDavid');
    });
  });

  it('should display goalie name and position', () => {
    const { container } = setup({
      projection: mockGoalieProjection,
      player: mockGoalie,
    });
    const nameCell = container.querySelector('.player-name')!;
    expect(nameCell.textContent).toContain('Igor Shesterkin');
    expect(positionChips(container)).toEqual(['G pos--g']);
  });

  it('should display rank and total rank', () => {
    const { container } = setup({
      positionRank: 5,
      totalRank: 10,
    });
    const rankCell = container.querySelector('.col-rank')!;
    expect(rankCell.textContent).toContain('5 (10)');
  });

  it('should display fantasy points when scoringType is points', () => {
    const { container } = setup({ scoringType: 'points' });
    const fanPtsCell = container.querySelector('.fan-pts-cell')!;
    expect(fanPtsCell.textContent).toContain('500');
  });

  it('should display skater stats and "—" for goalie stats', () => {
    const { cells } = setup();
    const tds = cells();

    expect(tds[2].querySelector('input')?.value).toEqual('82'); // gp
    expect(tds[3].querySelector('input')?.value).toEqual('22:00'); // toi
    expect(tds[4].querySelector('input')?.value).toEqual('64'); // goals
    expect(tds[5].querySelector('input')?.value).toEqual('89'); // assists
    expect(tds[6].textContent?.trim()).toEqual('—'); // w
    expect(tds[7].textContent?.trim()).toEqual('—'); // svPct
  });

  it('should display goalie stats and "—" for skater stats', () => {
    const { cells } = setup({
      projection: mockGoalieProjection,
      player: mockGoalie,
    });
    const tds = cells();

    expect(tds[2].querySelector('input')?.value).toEqual('58'); // gp
    expect(tds[3].textContent?.trim()).toEqual('—'); // toi
    expect(tds[4].textContent?.trim()).toEqual('—'); // goals
    expect(tds[5].textContent?.trim()).toEqual('—'); // assists
    expect(tds[6].querySelector('input')?.value).toEqual('36'); // w
    expect(tds[7].querySelector('input')?.value).toEqual('0.910'); // svPct, set to 3 decimals
  });

  it('pads a stat out to the decimals its column is set to', () => {
    const { cells } = setup({ decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 3 } });

    const goalsInput = cells()[4].querySelector('input')!;
    expect(goalsInput.value).toEqual('64.000');
  });

  it('keeps the padding when the cell is entered', () => {
    const { cells } = setup({ decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 3 } });

    const goalsInput = cells()[4].querySelector('input')!;
    fireEvent.focus(goalsInput);

    expect(goalsInput.value).toEqual('64.000');
  });

  it('leaves a half-typed value alone, then pads it again on blur', () => {
    const { cells } = setup({ decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 3 } });

    const goalsInput = cells()[4].querySelector('input')!;
    fireEvent.focus(goalsInput);
    goalsInput.value = '64';

    expect(goalsInput.value).toEqual('64');

    fireEvent.blur(goalsInput);

    expect(goalsInput.value).toEqual('64.000');
  });

  it('corrects a typed value the table stored as something else', () => {
    const { cells, setInputs } = setup({
      decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 1 },
    });

    const goalsInput = cells()[4].querySelector('input')!;
    fireEvent.focus(goalsInput);
    goalsInput.value = '64.06';

    setInputs({
      decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 1 },
      projection: {
        ...mockSkaterProjection,
        stats: {
          ...mockSkaterProjection.stats,
          scoring: { ...mockSkaterProjection.stats.scoring, goals: 64.1 },
        },
      } as Projection,
    });

    expect(goalsInput.value).toEqual('64.1');
  });

  it('steps by the smallest amount the column can show', () => {
    const { cells } = setup({
      decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 1, assists: 0 },
    });
    const tds = cells();
    const goals = tds[4].querySelector('input') as HTMLInputElement;
    const assists = tds[5].querySelector('input') as HTMLInputElement;
    const goalsBefore = Number(goals.value);
    const assistsBefore = Number(assists.value);

    fireEvent.keyDown(goals, { key: 'ArrowUp' });
    fireEvent.keyDown(assists, { key: 'ArrowDown' });

    expect(Number(goals.value)).toBeCloseTo(goalsBefore + 0.1, 10);
    expect(Number(assists.value)).toBeCloseTo(assistsBefore - 1, 10);
  });

  it('leaves defencemen points to defencemen — a forward has none of the category', () => {
    const defenceColumns: ActiveColumns = {
      utility: new Set<SkaterUtilityStatKey>(['gp']),
      scoring: new Set<ScoringStatKey>(['defPoints']),
    };

    const { cells, setInputs } = setup({ activeColumns: defenceColumns });
    expect(cells()[3].textContent?.trim()).toEqual('—');

    setInputs({
      activeColumns: defenceColumns,
      player: { ...mockSkater, positions: new Set<SkaterPosition>(['D']) },
    });
    expect(cells()[3].querySelector('input')).not.toBeNull();
  });

  it('should emit statInput on input change', () => {
    const onStatInput = vi.fn();
    const { container } = setup({ onStatInput });

    const input = container.querySelector('input.stat-input') as HTMLInputElement;
    fireEvent.input(input, { target: { value: '70' } });

    expect(onStatInput).toHaveBeenCalled();
    // The field's own event: the table reads what was typed off its target.
    const [{ playerId, key, event }] = onStatInput.mock.calls[0];
    expect({ playerId, key }).toEqual({ playerId: 1, key: 'gp' });
    expect((event as Event).target).toBe(input);
  });

  it('should apply editing-row class when isEditing is true', () => {
    const { row } = setup({ isEditing: true });
    expect(row.classList.contains('editing-row')).toEqual(true);
  });

  // ----- What Angular's spec left to the table's ------------------------------------------------

  it('reports the arrow keys of a TOI/G cell with the player, and a stepped stat as typed', () => {
    const onToiKeydown = vi.fn();
    const onStatInput = vi.fn();
    const { cells } = setup({
      onToiKeydown,
      onStatInput,
      decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 1 },
    });

    fireEvent.keyDown(cells()[3].querySelector('input')!, { key: 'ArrowUp' });
    expect(onToiKeydown).toHaveBeenCalledTimes(1);
    expect(onToiKeydown.mock.calls[0][0].playerId).toEqual(1);
    expect((onToiKeydown.mock.calls[0][0].event as KeyboardEvent).key).toEqual('ArrowUp');

    const goals = cells()[4].querySelector('input')!;
    fireEvent.keyDown(goals, { key: 'ArrowUp' });
    expect(onStatInput).toHaveBeenCalledTimes(1);
    const [{ key, event }] = onStatInput.mock.calls[0];
    expect(key).toEqual('goals');
    expect(((event as Event).target as HTMLInputElement).value).toEqual('64.1');
  });

  describe('the rank the owner sets', () => {
    it('shows the place in a field, and reports a place once it is committed', () => {
      const onRankChanged = vi.fn();
      setup({ rankEditable: true, positionRank: 4, onRankChanged });
      const field = screen.getByRole('spinbutton', { name: 'Rank for Connor McDavid' });
      expect((field as HTMLInputElement).value).toEqual('4');

      // Typing is not a change: Angular's `(change)` waits for the field to be committed.
      fireEvent.input(field, { target: { value: '2.7' } });
      expect(onRankChanged).not.toHaveBeenCalled();

      fireEvent.change(field, { target: { value: '2.7' } });
      expect(onRankChanged).toHaveBeenCalledWith({ playerId: 1, rank: 2 });
    });

    it('puts back the place the row has for anything that is not one', () => {
      const onRankChanged = vi.fn();
      setup({ rankEditable: true, positionRank: 4, onRankChanged });
      const field = screen.getByRole<HTMLInputElement>('spinbutton');

      fireEvent.change(field, { target: { value: '0' } });

      expect(onRankChanged).not.toHaveBeenCalled();
      expect(field.value).toEqual('4');
    });
  });

  describe('the positions the owner corrects', () => {
    it('opens the position menu from the chips and reports the change with the player', async () => {
      const onPositionsChanged = vi.fn();
      setup({ positionsEditable: true, onPositionsChanged });

      await userEvent.click(
        screen.getByRole('button', { name: 'Positions for Connor McDavid, C' }),
      );
      await userEvent.click(await screen.findByRole('checkbox', { name: 'LW' }));

      expect(onPositionsChanged).toHaveBeenCalledWith({ playerId: 1, positions: ['C', 'LW'] });
    });

    it('offers no menu for a goalie, nor where positions cannot be edited', () => {
      const { container, setInputs } = setup({ positionsEditable: false });
      expect(container.querySelector('button.player-positions')).toBeNull();
      expect(container.querySelector('app-position-chips.player-positions-static')).not.toBeNull();

      setInputs({ positionsEditable: true, player: mockGoalie, projection: mockGoalieProjection });
      expect(container.querySelector('button.player-positions')).toBeNull();
    });
  });

  describe('the focus the table follows', () => {
    it('says when the focus comes into the row and when it leaves it', () => {
      const onFocusIn = vi.fn();
      // What the table reads off the event while it handles it: the row, and where focus went.
      const seen: { currentTarget: EventTarget | null; relatedTarget: EventTarget | null }[] = [];
      const onFocusOut = vi.fn((event: FocusEvent<HTMLTableRowElement>) =>
        seen.push({ currentTarget: event.currentTarget, relatedTarget: event.relatedTarget }),
      );
      const { cells, row } = setup({ onFocusIn, onFocusOut });
      const goals = cells()[4].querySelector('input')!;
      const assists = cells()[5].querySelector('input')!;

      act(() => goals.focus());
      expect(onFocusIn).toHaveBeenCalledWith(1);

      act(() => assists.focus());
      act(() => assists.blur());
      expect(seen).toEqual([
        { currentTarget: row, relatedTarget: assists },
        { currentTarget: row, relatedTarget: null },
      ]);
    });

    // React's focus events bubble through a portal, where the browser's focusin on the row does
    // not reach: the position menu's panel is drawn at the end of the page.
    it('does not count the position menu, drawn outside the row, as the row', async () => {
      const onFocusIn = vi.fn();
      const onFocusOut = vi.fn();
      const { row } = setup({ positionsEditable: true, onFocusIn, onFocusOut });
      const trigger = screen.getByRole('button', { name: 'Positions for Connor McDavid, C' });

      await userEvent.click(trigger);
      const lw = await screen.findByRole('checkbox', { name: 'LW' });
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'C' })),
      );
      expect(row.contains(document.activeElement)).toBe(false);

      // The trigger's focus came into the row, and its leaving for the panel went out of it.
      expect(onFocusIn).toHaveBeenCalledTimes(1);
      expect(onFocusOut).toHaveBeenCalledTimes(1);

      act(() => lw.focus());
      expect(onFocusIn).toHaveBeenCalledTimes(1);
      expect(onFocusOut).toHaveBeenCalledTimes(1);
    });
  });

  // The row compares its score and its tier chip by what it shows of them, since the table hands
  // every row new ones on every edit: a figure that moved must still be drawn.
  describe('drawn again with a new score or tier chip', () => {
    it('shows points that changed, in a points league', () => {
      const { container, setInputs } = setup({ scoringType: 'points' });

      setInputs({ scoringType: 'points', playerScore: { fantasyPoints: 512, zScore: 2.5 } });

      expect(container.querySelector('.fan-pts-cell')!.textContent).toContain('512');
    });

    it('shows a z-score that changed, in a category league', () => {
      const { container, setInputs } = setup();
      const before = container.querySelector('.fan-pts-cell')!.textContent;

      setInputs({ playerScore: { fantasyPoints: 500, zScore: 3.75 } });

      const after = container.querySelector('.fan-pts-cell')!.textContent;
      expect(after).not.toBe(before);
      expect(after).toContain('3.75');
    });

    it('shows a tier chip whose label changed', () => {
      const { container, setInputs } = setup({
        tierBadge: { label: 'T1', tooltip: 'Tier 1 of the centers' },
      });

      setInputs({ tierBadge: { label: 'T2', tooltip: 'Tier 2 of the centers' } });

      expect(container.querySelector('.tier-chip')!.textContent).toBe('T2');
    });
  });
});
