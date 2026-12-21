import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DraftPlayerLookup } from '../../../../src/app/draft-mode/draft-player-lookup';
import type { Player } from '../../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../../src/app/models/position.model';
import { DraftPlayerLookupContext } from '../player-lookup';
import {
  DraftPicksPanel,
  type DraftPickRound,
  type DraftPicksPanelProps,
} from './draft-picks-panel';

// Angular's draft-picks-panel.spec.ts, case for case. Angular's mocks the lookup (names, and
// whether the board draws avatars); this one hands the panel a real pool with those answers. Where
// Angular's reads the `playerId` each position-chips component was given, this one gives the two
// players different positions and reads which chips each row draws.

function skater(id: number, positions: SkaterPosition[], headshot?: string): Player {
  return {
    type: 'skater',
    id,
    name: `Player ${id}`,
    headshot,
    positions: new Set(positions),
    stats: { scoring: {} as never, utility: { gp: 82, toiPerGame: 1200 } },
  };
}

describe('DraftPicksPanel', () => {
  const pickRounds: DraftPickRound[] = [
    {
      round: 1,
      picks: [
        { overall: 1, playerId: 7, teamName: 'My Team', mine: true },
        { overall: 2, playerId: 9, teamName: 'Team 2', mine: false },
      ],
    },
  ];

  function renderPanel(showAvatars = false, props: Partial<DraftPicksPanelProps> = {}) {
    const players = [
      skater(7, ['C'], showAvatars ? 'https://cdn.test/7.png' : undefined),
      skater(9, ['D']),
    ];
    return render(
      <DraftPlayerLookupContext value={new DraftPlayerLookup(players)}>
        <DraftPicksPanel pickRounds={pickRounds} editingPick={null} picksCount={2} {...props} />
      </DraftPlayerLookupContext>,
    );
  }

  // The avatar's colour used to be the only sign of a pick's position here, and the avatar is
  // hidden while no player has a picture.
  it("shows each pick's positions beside its team", () => {
    const { container } = renderPanel();

    const chips = Array.from(container.querySelectorAll('app-player-position-chips'));

    expect(
      chips.map((chip) =>
        Array.from(chip.querySelectorAll('.pos-chip')).map((pos) => pos.textContent),
      ),
    ).toEqual([['C'], ['D']]);
    expect(chips.map((chip) => chip.parentElement?.classList.contains('feed-sub'))).toEqual([
      true,
      true,
    ]);
  });

  // The row is a grid with a track for the avatar. While the avatars are hidden the track goes
  // too, or the name would start a gap's width late in every row.
  it('drops the avatar track while no player has a picture', () => {
    const { container } = renderPanel(false);

    const list = container.querySelector('.feed-list') as HTMLElement;

    expect(list.classList.contains('feed-list--no-avatars')).toBe(true);
  });

  it('keeps the avatar track while the players have pictures', () => {
    const { container } = renderPanel(true);

    const list = container.querySelector('.feed-list') as HTMLElement;

    expect(list.classList.contains('feed-list--no-avatars')).toBe(false);
  });

  // Not in Angular's spec: the two buttons each row offers, which the page's spec stubs out.
  it('asks to change or remove a pick by its overall number, and offers neither while locked', async () => {
    const user = userEvent.setup();
    const onStartEdit = vi.fn();
    const onRequestRemove = vi.fn();
    const { container, rerender } = renderPanel(false, { onStartEdit, onRequestRemove });

    const rows = Array.from(container.querySelectorAll<HTMLElement>('.feed-row'));
    expect(rows.map((row) => row.querySelector('.feed-team')?.textContent)).toEqual([
      'You',
      'Team 2',
    ]);
    await user.click(screen.getAllByRole('button', { name: 'Change pick' })[1]);
    await user.click(screen.getAllByRole('button', { name: 'Remove pick' })[0]);
    expect(onStartEdit).toHaveBeenCalledWith(2);
    expect(onRequestRemove).toHaveBeenCalledWith(1);

    rerender(
      <DraftPlayerLookupContext value={new DraftPlayerLookup([])}>
        <DraftPicksPanel pickRounds={pickRounds} editingPick={2} picksCount={2} locked />
      </DraftPlayerLookupContext>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelectorAll('.feed-row')[1].classList).toContain('is-editing');
  });

  it('says so while no pick has been made', () => {
    const { container } = render(
      <DraftPicksPanel pickRounds={[]} editingPick={null} picksCount={0} />,
    );

    expect(container.querySelector('.feed-list')).toBeNull();
    expect(container.querySelector('.feed-empty')?.textContent).toEqual('No picks yet.');
  });
});
