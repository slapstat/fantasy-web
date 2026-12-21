import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { openPopovers } from '../../../shared/popover/open-popovers';
import { loadTooltips } from '../../../shared/tooltip/tooltip';
import { FullSeasonDialog, type FullSeasonConfig } from './full-season-dialog';

// Angular's full-season-dialog.spec.ts, case for case. Where Angular's reads a signal or calls a
// method of the component, this one ticks the drawn boxes, types into the drawn field (an `input`
// event, as Angular's calls its handler with one) and reads what the dialog shows, or the config
// it hands on when confirmed.
describe('FullSeasonDialog', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  const draw = () => {
    const props = {
      onConfirm: vi.fn<(config: FullSeasonConfig) => void>(),
      onCancelled: vi.fn<() => void>(),
    };
    return { ...render(<FullSeasonDialog {...props} />), props };
  };

  const goalieBox = () =>
    screen.getByRole<HTMLInputElement>('checkbox', { name: 'Scale goalies to 84 games too' });
  const scalingBox = () =>
    screen.getByRole<HTMLInputElement>('checkbox', {
      name: "Scale each player's stats with games played",
    });
  const minGamesField = () => document.querySelector<HTMLInputElement>('#full-season-min-games');
  const typeMinGames = (value: string) => fireEvent.input(minGamesField()!, { target: { value } });
  const confirm = () => userEvent.click(screen.getByRole('button', { name: 'Set to 84 games' }));
  const lastConfig = (onConfirm: ReturnType<typeof draw>['props']['onConfirm']) =>
    onConfirm.mock.calls.at(-1)![0];

  it('defaults to scaling on with a 20-game minimum, and to leaving goalies alone', async () => {
    const { props } = draw();

    expect(scalingBox().checked).toEqual(true);
    expect(minGamesField()?.value).toEqual('20');
    expect(goalieBox().checked).toEqual(false);
    await confirm();
    expect(lastConfig(props.onConfirm)).toEqual({
      scaleStats: true,
      minGamesToScale: 20,
      scaleGoalies: false,
    });
  });

  it('toggles the goalie option on and off', async () => {
    draw();

    await userEvent.click(goalieBox());
    expect(goalieBox().checked).toEqual(true);
    await userEvent.click(goalieBox());
    expect(goalieBox().checked).toEqual(false);
  });

  it('toggles scaling on and off', async () => {
    draw();

    await userEvent.click(scalingBox());
    expect(scalingBox().checked).toEqual(false);
    await userEvent.click(scalingBox());
    expect(scalingBox().checked).toEqual(true);
  });

  it('clamps a negative minimum to 0 and rounds', async () => {
    const { props } = draw();

    typeMinGames('-5');
    await confirm();
    expect(lastConfig(props.onConfirm).minGamesToScale).toEqual(0);

    typeMinGames('18.6');
    await confirm();
    expect(lastConfig(props.onConfirm).minGamesToScale).toEqual(19);
    // The box shows what the minimum became, as Angular's `[value]` writes it on a change.
    expect(minGamesField()?.value).toEqual('19');
  });

  it('emits the chosen config on confirm', async () => {
    const { props } = draw();

    typeMinGames('25');
    await confirm();

    expect(props.onConfirm).toHaveBeenCalledWith({
      scaleStats: true,
      minGamesToScale: 25,
      scaleGoalies: false,
    });
  });

  it('emits scaleStats false when scaling is turned off', async () => {
    const { props } = draw();

    await userEvent.click(scalingBox());
    await confirm();

    expect(props.onConfirm).toHaveBeenCalledWith({
      scaleStats: false,
      minGamesToScale: 20,
      scaleGoalies: false,
    });
  });

  it('emits scaleGoalies true once the goalie option is ticked', async () => {
    const { props } = draw();

    await userEvent.click(goalieBox());
    await confirm();

    expect(props.onConfirm).toHaveBeenCalledWith({
      scaleStats: true,
      minGamesToScale: 20,
      scaleGoalies: true,
    });
  });

  it('shows the minimum-games input only while scaling is on', async () => {
    const { container } = draw();
    expect(container.querySelectorAll('.min-games-row')).toHaveLength(1);

    await userEvent.click(scalingBox());

    expect(container.querySelectorAll('.min-games-row')).toHaveLength(0);
  });

  it('warns only once the goalie option is ticked', async () => {
    const { container } = draw();
    expect(container.querySelectorAll('.option-warning')).toHaveLength(0);

    await userEvent.click(goalieBox());

    const warning = container.querySelector('.option-warning')!;
    expect(warning.textContent).toContain('built on 82 games');
    expect(warning.getAttribute('role')).toEqual('alert');
    expect(goalieBox().getAttribute('aria-describedby')).toEqual('full-season-goalie-warning');
  });

  // Beyond Angular's spec: what its template and constructor do that the cases above do not read.
  it('is an alertdialog named by its question and described by its body', () => {
    draw();

    const dialog = screen.getByRole('alertdialog', { name: 'Set to 84 games?' });
    expect(dialog.getAttribute('aria-modal')).toEqual('true');
    expect(dialog.getAttribute('aria-describedby')).toEqual('full-season-body');
    expect(document.getElementById('full-season-body')?.textContent).toEqual(
      'Goalie totals stay unchanged.',
    );
    expect(goalieBox().hasAttribute('aria-describedby')).toEqual(false);
  });

  it('clears the menu that opened it, without sending the focus back to that menu', () => {
    const menu = { close: vi.fn() };
    openPopovers.add(menu);
    try {
      draw();

      expect(menu.close).toHaveBeenCalledWith(false);
    } finally {
      openPopovers.remove(menu);
    }
  });

  it('stays open on Escape and on a click beside it; Cancel is the way out', async () => {
    const { container, props } = draw();

    await userEvent.keyboard('{Escape}');
    await userEvent.click(container.querySelector('.dialog-backdrop')!);
    expect(props.onCancelled).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(props.onCancelled).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('shows the minimum it holds when scaling is turned back on', async () => {
    draw();
    typeMinGames('30');

    await userEvent.click(scalingBox());
    await userEvent.click(scalingBox());

    expect(minGamesField()?.value).toEqual('30');
  });
});
