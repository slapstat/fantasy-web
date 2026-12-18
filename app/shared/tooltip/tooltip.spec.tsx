import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tooltip, type TooltipText } from './tooltip';

function Host({ text }: { readonly text: TooltipText | null }) {
  return (
    <Tooltip text={text}>
      <button type="button">host</button>
    </Tooltip>
  );
}

function setup(initial: TooltipText | null) {
  const { rerender } = render(<Host text={initial} />);
  return {
    button: screen.getByRole('button', { name: 'host' }),
    setText: (text: TooltipText | null) => rerender(<Host text={text} />),
  };
}

/** The bubble's text, wherever Base UI portals it; empty while none shows. */
const bubbleText = () => document.querySelector('[role="tooltip"]')?.textContent ?? '';

describe('Tooltip', () => {
  it('describes the host for screen readers only while there is text', () => {
    const { button, setText } = setup('Over 100%');
    expect(button.getAttribute('aria-describedby')).toBeTruthy();

    setText(null);
    expect(button.getAttribute('aria-describedby')).toBeNull();
  });

  it('shows the tooltip bubble on hover and removes it on leave', async () => {
    const { button } = setup('Over 100%');

    await userEvent.hover(button);
    await waitFor(() => expect(bubbleText()).toContain('Over 100%'));

    await userEvent.unhover(button);
    await waitFor(() => expect(bubbleText()).not.toContain('Over 100%'));
  });

  it('dismisses itself when the trigger is activated', async () => {
    const { button } = setup('Over 100%');
    await userEvent.hover(button);
    await waitFor(() => expect(bubbleText()).toContain('Over 100%'));

    // A tap synthesises a hover and never a leave, so without this the bubble would sit over
    // whatever the button just opened.
    await userEvent.click(button);
    await waitFor(() => expect(bubbleText()).not.toContain('Over 100%'));
  });

  it('does not open a tooltip when there is no text', async () => {
    const { button } = setup(null);
    await userEvent.hover(button);

    expect(bubbleText()).toEqual('');
  });

  it('hides an open tooltip when the text is cleared', async () => {
    const { button, setText } = setup('Over 100%');
    await userEvent.hover(button);
    await waitFor(() => expect(bubbleText()).toContain('Over 100%'));

    setText(null);
    await waitFor(() => expect(bubbleText()).not.toContain('Over 100%'));
  });

  it('shows a list tip as one bullet per item, and describes it as one line', async () => {
    const { button } = setup(['Team share: starters only.', 'All games: every game.']);
    const description = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    expect(description?.textContent).toEqual('Team share: starters only. All games: every game.');

    await userEvent.hover(button);
    await waitFor(() => expect(document.querySelectorAll('[role="tooltip"] li')).toHaveLength(2));
    const items = [...document.querySelectorAll('[role="tooltip"] li')].map((li) =>
      li.textContent?.trim(),
    );
    expect(items).toEqual(['Team share: starters only.', 'All games: every game.']);
  });
});
