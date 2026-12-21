import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DraftPlayerLookup } from '../../../../src/app/draft-mode/draft-player-lookup';
import type { Goalie } from '../../../../src/app/models/player.model';
import { DraftPlayerLookupContext } from '../player-lookup';
import { PlayerAvatar } from './player-avatar';

// Angular's player-avatar.spec.ts, case for case, on the same fixtures; the pool goes into the
// lookup the board hands its panels, as the Angular spec fills the service the avatar was given.

function goalie(id: number, headshot?: string): Goalie {
  return {
    id,
    type: 'goalie',
    name: `Goalie ${id}`,
    headshot,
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
}

function avatarOf(container: HTMLElement): HTMLElement {
  return container.querySelector('app-player-avatar') as HTMLElement;
}

describe('PlayerAvatar', () => {
  function renderAvatar(players: Goalie[]): HTMLElement {
    const { container } = render(
      <DraftPlayerLookupContext value={new DraftPlayerLookup(players)}>
        <PlayerAvatar playerId={1} />
      </DraftPlayerLookupContext>,
    );
    return avatarOf(container);
  }

  it('draws the initials of a player without a picture while the board has avatars', () => {
    const avatar = renderAvatar([goalie(1), goalie(2, 'https://cdn.test/2.png')]);

    expect(avatar.classList).toContain('pos--g');
    expect(avatar.classList).not.toContain('avatar--none');
    expect(avatar.textContent?.trim()).toEqual('G1');
  });

  it('hides itself while no player in the pool has a picture', () => {
    const avatar = renderAvatar([goalie(1), goalie(2)]);

    expect(avatar.classList).toContain('pos--g');
    expect(avatar.classList).toContain('avatar--none');
  });

  // Angular's `linkedSignal`: a picture that fails falls back to the initials, and the next
  // picture the recycled avatar is given is tried afresh.
  it('falls back to the initials when the picture fails, until the picture changes', () => {
    const tree = (headshot: string) => (
      <DraftPlayerLookupContext value={new DraftPlayerLookup([goalie(1, headshot)])}>
        <PlayerAvatar playerId={1} small />
      </DraftPlayerLookupContext>
    );
    const { container, rerender } = render(tree('https://cdn.test/1.png'));
    const avatar = avatarOf(container);

    expect(avatar.classList).toContain('avatar-sm');
    const img = avatar.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toEqual('https://cdn.test/1.png');
    expect(img.getAttribute('alt')).toEqual('');

    fireEvent.error(img);
    expect(avatar.querySelector('img')).toBeNull();
    expect(avatar.textContent).toEqual('G1');

    rerender(tree('https://cdn.test/1b.png'));
    expect(avatar.querySelector('img')?.getAttribute('src')).toEqual('https://cdn.test/1b.png');
  });
});
