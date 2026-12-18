import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadTooltips } from '../tooltip/tooltip';
import { HelpTip } from './help-tip';

// Angular's help-tip.spec.ts, case for case.

/** The tip's text, wherever its bubble is drawn; empty while none shows. */
const bubbleText = () => document.querySelector('[role="tooltip"]')?.textContent ?? '';

describe('HelpTip', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  function setup() {
    const { container } = render(
      <HelpTip
        text="Goalies projected for fewer games are ranked last."
        label="What the goalie minimum does"
      />,
    );
    return { trigger: container.querySelector('button')! };
  }

  it('names what it explains, since the icon itself reads as nothing', () => {
    const { trigger } = setup();

    expect(trigger.getAttribute('aria-label')).toEqual('What the goalie minimum does');
  });

  // A plain click, as a tap is: no hover comes before it on a touch device.
  it('opens and closes on a tap, which is the only way in on a touch device', async () => {
    const { trigger } = setup();

    act(() => trigger.click());
    await waitFor(() => expect(bubbleText()).toContain('are ranked last'));

    act(() => trigger.click());
    await waitFor(() => expect(bubbleText()).not.toContain('are ranked last'));
  });

  it('still opens on hover for a mouse', async () => {
    const { trigger } = setup();

    fireEvent.mouseEnter(trigger);
    await waitFor(() => expect(bubbleText()).toContain('are ranked last'));

    fireEvent.mouseLeave(trigger);
    await waitFor(() => expect(bubbleText()).not.toContain('are ranked last'));
  });
});
