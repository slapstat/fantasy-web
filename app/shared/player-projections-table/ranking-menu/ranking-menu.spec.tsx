import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  type ManualRanking,
  PROJECTED_RANKING,
  type RankedPlayerType,
  withMode,
} from '../../../../src/app/models/manual-ranking';
import { RankingMenu } from './ranking-menu';

// Angular's ranking-menu.spec.ts, case for case. Where Angular's reads the menu's `ranking` model,
// this one reads what the menu hands its caller and what it shows pressed, drawn with no caller
// feeding the ranking back, as Angular's MockRender binds it one way.
describe('RankingMenu', () => {
  const draw = (
    ranking: ManualRanking = PROJECTED_RANKING,
    rankableType: RankedPlayerType | null = null,
  ) => {
    const props = {
      ranking,
      rankableType,
      onRankingChange: vi.fn<(ranking: ManualRanking) => void>(),
      onRankRequested: vi.fn<(type: RankedPlayerType) => void>(),
    };
    return { ...render(<RankingMenu {...props} />), props };
  };

  /** The first button whose text is this, as Angular's `buttonSaying`; undefined when none is. */
  const buttonSaying = (text: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent.trim() === text,
    );
  const menuText = () => document.querySelector('app-ranking-menu')?.textContent ?? '';
  const pressedIn = (group: string) =>
    [
      ...screen.getByRole('group', { name: group }).querySelectorAll('button[aria-pressed="true"]'),
    ].map((button) => button.textContent);

  it('offers both player types their own choice', () => {
    draw();

    expect(menuText()).toContain('Skaters');
    expect(menuText()).toContain('Goalies');
  });

  it('switches one type without touching the other', async () => {
    const { props } = draw();

    await userEvent.click(buttonSaying('My order')!);

    const handed = props.onRankingChange.mock.calls.at(-1)![0];
    expect(handed.skater.mode).toBe('manual');
    expect(handed.goalie.mode).toBe('projected');
    // The menu holds its own choice, as Angular's model does, with no caller to feed it back.
    expect(pressedIn('Skaters ranking')).toEqual(['My order']);
    expect(pressedIn('Goalies ranking')).toEqual(['Projected']);
  });

  /** Choosing to order a type by hand is a statement that you mean to start ordering it. */
  it('asks for the view that type is ranked in when it is switched on', async () => {
    const { props } = draw();

    await userEvent.click(buttonSaying('My order')!);

    expect(props.onRankRequested.mock.calls).toEqual([['skater']]);
  });

  it('says nothing about typing places while nothing is ranked by hand', () => {
    draw();

    expect(menuText()).not.toContain('# column');
  });

  it('offers a way back to the view once the table has moved off it', () => {
    draw(withMode(PROJECTED_RANKING, 'goalie', 'manual'), null);

    expect(buttonSaying('Show goalies to rank them')).toBeDefined();
  });

  it('does not offer it while the table is already showing that type', () => {
    draw(withMode(PROJECTED_RANKING, 'goalie', 'manual'), 'goalie');

    expect(buttonSaying('Show goalies to rank them')).toBeUndefined();
  });

  // Beyond Angular's spec: what the way back and the note do, and the order the menu speaks in.
  it('asks for the view again from the way back', async () => {
    const { props } = draw(withMode(PROJECTED_RANKING, 'goalie', 'manual'), null);

    await userEvent.click(buttonSaying('Show goalies to rank them')!);

    expect(props.onRankRequested.mock.calls).toEqual([['goalie']]);
    expect(props.onRankingChange).not.toHaveBeenCalled();
    expect(menuText()).toContain('Type a place in the # column to move a player there.');
  });

  it('says nothing when the mode already chosen is pressed again', async () => {
    const { props } = draw();

    await userEvent.click(buttonSaying('Projected')!);

    expect(props.onRankingChange).not.toHaveBeenCalled();
    expect(props.onRankRequested).not.toHaveBeenCalled();
  });

  it('hands on the new ranking before it asks for the view, as the model emits first', async () => {
    const heard: string[] = [];
    render(
      <RankingMenu
        onRankingChange={() => heard.push('ranking')}
        onRankRequested={() => heard.push('view')}
      />,
    );

    await userEvent.click(buttonSaying('My order')!);

    expect(heard).toEqual(['ranking', 'view']);
  });

  it('follows a new ranking from its caller over the one it set itself', async () => {
    const { rerender } = render(<RankingMenu ranking={PROJECTED_RANKING} />);
    await userEvent.click(buttonSaying('My order')!);
    expect(pressedIn('Skaters ranking')).toEqual(['My order']);

    rerender(<RankingMenu ranking={withMode(PROJECTED_RANKING, 'goalie', 'manual')} />);

    expect(pressedIn('Skaters ranking')).toEqual(['Projected']);
    expect(pressedIn('Goalies ranking')).toEqual(['My order']);
  });
});
