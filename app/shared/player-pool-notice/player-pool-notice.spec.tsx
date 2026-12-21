import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlayerPoolNotice } from './player-pool-notice';

// Angular's player-pool-notice.spec.ts, case for case. Where Angular's reads the notice's
// `newPlayersOnly` model, this one reads what the notice hands its caller and what its own box
// shows, drawn with no caller feeding the value back, as Angular's MockRender binds it one way.
describe('PlayerPoolNotice', () => {
  function draw(newPlayerCount: number, newPlayersOnly = false) {
    const props = {
      newPlayerCount,
      newPlayersOnly,
      onNewPlayersOnlyChange: vi.fn<(newPlayersOnly: boolean) => void>(),
      onAcknowledged: vi.fn<() => void>(),
    };
    return { ...render(<PlayerPoolNotice {...props} />), props };
  }

  const checkbox = (container: HTMLElement) =>
    container.querySelector<HTMLInputElement>('#new-players-only')!;

  it('says how many players were added', () => {
    const { container } = draw(12);

    const text = container.textContent;
    expect(container.querySelector('.pool-notice')).not.toBeNull();
    expect(text).toContain('12 players have been added');
    expect(text).toContain('Your existing projections are unchanged');
  });

  // What the new players start from is not said: the footer is the one reassurance.
  it('keeps the footer to the existing projections', () => {
    const footer = draw(3).container.querySelector('.pool-notice__footer')!;

    expect(footer.textContent.trim()).toBe('Your existing projections are unchanged.');
  });

  it('reads as one player for a single addition', () => {
    expect(draw(1).container.textContent).toContain('1 player has been added');
  });

  /**
   * Players who left the pool are the table's business, not this notice's — their rows are kept
   * and hidden, and saying "removed" here would claim something that did not happen.
   */
  it('says nothing about players leaving', () => {
    const text = draw(12).container.textContent;

    expect(text).not.toContain('removed');
  });

  it('renders nothing when no one is waiting to be acknowledged', () => {
    expect(draw(0).container.querySelector('.pool-notice')).toBeNull();
  });

  // The filter lives in the notice now, bound both ways to the table's.
  it('narrows to the new players from its own checkbox', async () => {
    const { container, props } = draw(12);

    expect(checkbox(container).checked).toBe(false);
    await userEvent.click(checkbox(container));

    expect(props.onNewPlayersOnlyChange).toHaveBeenCalledWith(true);
    // The notice holds its own value, as Angular's model does, with no caller to feed it back.
    expect(checkbox(container).checked).toBe(true);
  });

  it('shows the filter as on when the table already is', () => {
    const { container } = draw(12, true);

    expect(checkbox(container).checked).toBe(true);
  });

  /**
   * No close icon: the notice stays until it is acknowledged, and acknowledging is the page's to
   * do, since it is the page that saves the projection.
   */
  it('asks to be acknowledged rather than closing itself', async () => {
    const { container, props } = draw(12);

    expect(container.querySelector('.pool-notice__dismiss')).toBeNull();
    await userEvent.click(container.querySelector<HTMLButtonElement>('button.btn')!);

    expect(props.onAcknowledged).toHaveBeenCalledOnce();
    expect(container.querySelector('.pool-notice')).not.toBeNull();
  });

  // Beyond Angular's spec: the label names the box, and the table's own value wins once it moves.
  it('names the box by its label, so a click on the words ticks it', async () => {
    const { container, getByLabelText, props } = draw(12);

    await userEvent.click(getByLabelText('View new players only'));
    await userEvent.click(container.querySelector('.pool-notice__filter')!);

    expect(props.onNewPlayersOnlyChange.mock.calls).toEqual([[true], [false]]);
    expect(checkbox(container).checked).toBe(false);
  });

  it('follows the table when the table changes the filter', async () => {
    const { container, rerender } = render(<PlayerPoolNotice newPlayerCount={12} />);
    await userEvent.click(checkbox(container));
    expect(checkbox(container).checked).toBe(true);

    rerender(<PlayerPoolNotice newPlayerCount={12} newPlayersOnly={true} />);
    rerender(<PlayerPoolNotice newPlayerCount={12} newPlayersOnly={false} />);

    expect(checkbox(container).checked).toBe(false);
  });
});
