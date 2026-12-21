import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { SkaterPosition } from '../../../../src/app/models/position.model';
import { loadTooltips } from '../../tooltip/tooltip';
import { PositionMenu } from './position-menu';

// Angular's position-menu.spec.ts, case for case. Where Angular's called the component's
// `toggle`, `useDefault` and `resetAll`, this one presses the buttons that call them, and reads
// `isLocked` off the row's `aria-disabled`.

function setup(positions: SkaterPosition[], overridden = false, overriddenCount = 0) {
  const onPositionsChanged = vi.fn<(positions: SkaterPosition[] | null) => void>();
  const onAllReset = vi.fn<() => void>();
  const view = render(
    <PositionMenu
      playerName="Jason Robertson"
      positions={new Set(positions)}
      overridden={overridden}
      overriddenCount={overriddenCount}
      onPositionsChanged={onPositionsChanged}
      onAllReset={onAllReset}
    />,
  );
  return { ...view, onPositionsChanged, onAllReset };
}

const row = (position: SkaterPosition) => screen.getByRole('checkbox', { name: position });

describe('PositionMenu', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  it('adds a position the pool does not report', async () => {
    const { onPositionsChanged } = setup(['LW']);

    await userEvent.click(row('RW'));

    expect(onPositionsChanged.mock.calls).toEqual([[['LW', 'RW']]]);
  });

  it('emits positions in the order the app lists them, not the order they were clicked', async () => {
    const { onPositionsChanged } = setup(['RW']);

    await userEvent.click(row('C'));

    expect(onPositionsChanged.mock.calls).toEqual([[['C', 'RW']]]);
  });

  it('removes a position the owner does not want', async () => {
    const { onPositionsChanged } = setup(['LW', 'RW']);

    await userEvent.click(row('RW'));

    expect(onPositionsChanged.mock.calls).toEqual([[['LW']]]);
  });

  /** A skater eligible nowhere is filtered out of every position, so the board loses them. */
  it('will not untick the last position a player has', async () => {
    const { onPositionsChanged } = setup(['C']);

    expect(row('C').getAttribute('aria-disabled')).toEqual('true');
    expect(row('C').getAttribute('aria-checked')).toEqual('true');
    expect(row('LW').getAttribute('aria-disabled')).toEqual('false');
    await userEvent.click(row('C'));

    expect(onPositionsChanged).not.toHaveBeenCalled();
    // The locked row says why, where the others say nothing.
    fireEvent.mouseEnter(row('C'));
    await waitFor(() =>
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(
        'A player has to keep at least one position',
      ),
    );
  });

  it('offers the way back to the default positions only once there is a correction', () => {
    expect(setup(['C'], false).container.textContent).not.toContain('Use default positions');
    expect(setup(['C'], true, 1).container.textContent).toContain('Use default positions');
  });

  it('goes back to the default positions', async () => {
    const { onPositionsChanged } = setup(['D'], true, 1);

    await userEvent.click(screen.getByRole('button', { name: 'Use default positions' }));

    expect(onPositionsChanged.mock.calls).toEqual([[null]]);
  });

  /**
   * The way out of a pool full of corrections, offered where someone is already standing when
   * they think about positions. The toolbar carries the same action, but only after a scan past
   * the search and filter controls.
   */
  it('offers to put every player back once another one is corrected', () => {
    expect(setup(['C'], false, 2).container.textContent).toContain('Reset every player to default');
  });

  it('leaves it out when nothing at all is corrected', () => {
    const { container } = setup(['C'], false, 0);

    expect(container.textContent).not.toContain('Reset every player to default');
    // Nothing to offer at all: no footer.
    expect(container.querySelector('.position-menu-footer')).toBeNull();
  });

  /** Two buttons doing the same thing is a choice the reader has to stop and make. */
  it('leaves it out when this player is the only one corrected', () => {
    const text = setup(['LW'], true, 1).container.textContent;

    expect(text).toContain('Use default positions');
    expect(text).not.toContain('Reset every player to default');
  });

  it('asks for every player to go back to default', async () => {
    const { onAllReset } = setup(['LW'], true, 3);

    await userEvent.click(screen.getByRole('button', { name: 'Reset every player to default' }));

    expect(onAllReset).toHaveBeenCalledTimes(1);
  });
});
