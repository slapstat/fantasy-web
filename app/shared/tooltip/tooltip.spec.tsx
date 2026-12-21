import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadTooltips, Tooltip, type TooltipText } from './tooltip';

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

/** What a screen reader reads as the element's description: the texts its ids point at. */
const descriptionOf = (element: Element) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

describe('Tooltip', () => {
  // The bubble's code arrives with the first tooltip drawn; the specs hover once it has.
  beforeAll(async () => {
    await loadTooltips();
  });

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

  // The browser still fires `mouseenter` on a disabled button or select, and Angular's directive,
  // a host listener, showed the tip there ("Previous page" on Player Scout's first page); React's
  // own `onMouseEnter` is not called on a disabled control.
  it('shows the bubble on hover of a disabled trigger too', async () => {
    render(
      <Tooltip text="Previous page">
        <button type="button" disabled>
          host
        </button>
      </Tooltip>,
    );
    const button = screen.getByRole('button', { name: 'host' });

    fireEvent.mouseEnter(button);
    await waitFor(() => expect(bubbleText()).toContain('Previous page'));

    fireEvent.mouseLeave(button);
    await waitFor(() => expect(bubbleText()).not.toContain('Previous page'));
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

  // CDK's AriaDescriber describes nothing a screen reader would read twice.
  it('describes nothing a trigger says already, or a tip of only spaces', () => {
    const { rerender } = render(
      <Tooltip text="Copy link">
        <button type="button" aria-label="Copy link" />
      </Tooltip>,
    );
    const copy = screen.getByRole('button', { name: 'Copy link' });
    expect(copy.getAttribute('aria-describedby')).toBeNull();

    rerender(
      <Tooltip text="Copied">
        <button type="button" aria-label="Copy link" />
      </Tooltip>,
    );
    expect(document.getElementById(copy.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Copied',
    );

    rerender(
      <Tooltip text="  ">
        <button type="button" aria-label="Copy link" />
      </Tooltip>,
    );
    expect(copy.getAttribute('aria-describedby')).toBeNull();
  });

  it('leaves Escape to the page while it shows', async () => {
    const pageEscape = vi.fn<(event: KeyboardEvent) => void>();
    document.addEventListener('keydown', pageEscape);
    try {
      const { button } = setup('Over 100%');
      await userEvent.hover(button);
      await waitFor(() => expect(bubbleText()).toContain('Over 100%'));

      await userEvent.keyboard('{Escape}');

      expect(pageEscape).toHaveBeenCalledTimes(1);
      expect(pageEscape.mock.calls[0]?.[0].defaultPrevented).toBe(false);
      expect(bubbleText()).toContain('Over 100%');
    } finally {
      document.removeEventListener('keydown', pageEscape);
    }
  });

  // CDK's AriaDescriber writes one element per message, which every trigger with that text shares,
  // and removes it once nothing is described by it.
  it('describes triggers with the same text by one shared element', () => {
    const descriptions = () =>
      [...document.querySelectorAll('#cdk-describedby-message-container > *')].filter(
        (element) => element.textContent === 'Ranked last',
      );
    const { rerender, unmount } = render(
      <>
        <Tooltip text="Ranked last">
          <button type="button">first</button>
        </Tooltip>
        <Tooltip text="Ranked last">
          <button type="button">second</button>
        </Tooltip>
      </>,
    );
    const first = screen.getByRole('button', { name: 'first' });
    const second = screen.getByRole('button', { name: 'second' });

    expect(descriptions()).toHaveLength(1);
    expect(first.getAttribute('aria-describedby')).toBe(descriptions()[0]?.id);
    expect(second.getAttribute('aria-describedby')).toBe(descriptions()[0]?.id);
    expect(descriptionOf(first)).toBe('Ranked last');

    rerender(
      <Tooltip text="Ranked last">
        <button type="button">first</button>
      </Tooltip>,
    );
    expect(descriptions()).toHaveLength(1);
    expect(descriptionOf(screen.getByRole('button', { name: 'first' }))).toBe('Ranked last');

    unmount();
    expect(descriptions()).toHaveLength(0);
  });

  it("adds its description after the trigger's own, and again when React writes those anew", () => {
    const { rerender } = render(
      <Tooltip text="Over 100%">
        <button type="button" aria-describedby="own-note">
          host
        </button>
      </Tooltip>,
    );
    const button = screen.getByRole('button', { name: 'host' });
    const [own, tip] = button.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(own).toBe('own-note');
    expect(document.getElementById(tip ?? '')?.textContent).toBe('Over 100%');

    rerender(
      <Tooltip text="Over 100%">
        <button type="button" aria-describedby="other-note">
          host
        </button>
      </Tooltip>,
    );
    const [ownAgain, tipAgain] = button.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(ownAgain).toBe('other-note');
    expect(document.getElementById(tipAgain ?? '')?.textContent).toBe('Over 100%');
  });

  // The directive draws nothing until it is hovered: a list of a thousand rows with eight tips each
  // paid for a second render of every tip on every filter while each set its trigger as state.
  it('is drawn once on its way in, with nothing of the bubble until it opens', () => {
    const commits = vi.fn();
    render(
      <Profiler id="tip" onRender={commits}>
        <Tooltip text="Over 100%">
          <button type="button">host</button>
        </Tooltip>
      </Profiler>,
    );

    expect(commits).toHaveBeenCalledTimes(1);
    expect(commits.mock.calls[0]?.[1]).toBe('mount');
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
