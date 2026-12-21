import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DraftPlayerLookup } from '../../../../src/app/draft-mode/draft-player-lookup';
import type { DerivedRoster } from '../../../../src/app/draft-mode/draft-roster';
import type { Player } from '../../../../src/app/models/player.model';
import type { SkaterPosition } from '../../../../src/app/models/position.model';
import { DraftPlayerLookupContext } from '../player-lookup';
import { DraftRosterPanel } from './draft-roster-panel';

// Angular's roster panel has no spec of its own; these pin what it draws, so the page's spec can
// stub the panel.

function skater(id: number, name: string, positions: SkaterPosition[]): Player {
  return {
    type: 'skater',
    id,
    name,
    teamAbbrev: 'EDM',
    positions: new Set(positions),
    stats: { scoring: {} as never, utility: { gp: 82, toiPerGame: 1200 } },
  };
}

const ROSTER: DerivedRoster = {
  slots: [
    { id: 'c-0', slotKey: 'c', label: 'C', playerId: 97 },
    { id: 'd-0', slotKey: 'd', label: 'D', playerId: null },
  ],
  unplaced: [29],
};

describe('DraftRosterPanel', () => {
  function renderPanel() {
    const lookup = new DraftPlayerLookup([
      skater(97, 'Connor McDavid', ['C']),
      skater(29, 'Leon Draisaitl', ['C', 'LW']),
    ]);
    return render(
      <DraftPlayerLookupContext value={lookup}>
        <DraftRosterPanel roster={ROSTER} draftedCount={2} totalSlots={2} />
      </DraftPlayerLookupContext>,
    );
  }

  it('lists every slot, filled or empty, under the count of players drafted', () => {
    const { container } = renderPanel();

    expect(container.querySelector('.roster-header h2')?.textContent).toEqual('Your roster');
    expect(container.querySelector('.roster-count')?.textContent).toEqual('2 / 2');
    const slots = Array.from(container.querySelectorAll<HTMLElement>('.roster-slot'));
    expect(slots.map((slot) => slot.querySelector('.slot-chip')?.textContent)).toEqual([
      'C',
      'D',
      'Extra',
    ]);
    expect(slots.map((slot) => slot.classList.contains('filled'))).toEqual([true, false, true]);
    expect(slots[0].querySelector('.slot-chip')?.classList).toContain('pos--c');
    expect(slots[1].querySelector('.slot-empty')?.textContent).toEqual('Empty');
  });

  it('names each player with his positions and club, and lists one with no slot left as Extra', () => {
    const { container } = renderPanel();

    const slots = Array.from(container.querySelectorAll<HTMLElement>('.roster-slot'));
    expect(slots[0].querySelector('.slot-name')?.textContent).toEqual('Connor McDavid');
    expect(slots[0].querySelector('.slot-team')?.textContent).toEqual('EDM');
    expect(slots[0].querySelector('app-player-avatar')?.classList).toContain('avatar-sm');
    expect(slots[2].querySelector('.slot-chip')?.classList).toContain('pos--util');
    expect(slots[2].querySelector('.slot-name')?.textContent).toEqual('Leon Draisaitl');
    expect(
      Array.from(slots[2].querySelectorAll('.slot-sub .pos-chip')).map((chip) => chip.textContent),
    ).toEqual(['C', 'LW']);
  });
});
