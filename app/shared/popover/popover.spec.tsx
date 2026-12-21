import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadTooltips, Tooltip } from '../tooltip/tooltip';
import { openPopovers } from './open-popovers';
import { loadPopovers, Popover } from './popover';

// Angular's popover-trigger.directive.spec.ts, case for case, on the same host: four triggers, a
// menu with a value field and a search box, and a set of choices with one marked as made.

function Menu() {
  return (
    <>
      <button id="menu-item" type="button">
        Hide column
      </button>
      <input id="decimals" type="number" />
      <input id="search" type="search" />
    </>
  );
}

function Host() {
  return (
    <>
      <Popover
        trigger={
          <button id="labelled" type="button">
            League setup
          </button>
        }
      >
        <Menu />
      </Popover>
      <Popover
        trigger={<button id="icon-only" type="button" aria-label="Column settings for Goals" />}
      >
        <Menu />
      </Popover>
      <Popover
        label="Compare with"
        trigger={
          <button id="renamed" type="button">
            15 Oct
          </button>
        }
      >
        <Menu />
      </Popover>
      <Popover
        trigger={
          <button id="chosen" type="button">
            Pick one
          </button>
        }
      >
        <button id="first-choice" type="button">
          First
        </button>
        <button id="made-choice" type="button" data-popover-initial-focus>
          Second
        </button>
      </Popover>
      <button id="elsewhere" type="button">
        Elsewhere
      </button>
    </>
  );
}

function panel(): HTMLElement | null {
  return document.querySelector('.app-popover-panel');
}

const button = (id: string) => document.querySelector<HTMLButtonElement>(`#${id}`)!;

/** Opens the popover on the trigger `id` and waits for its panel. */
async function open(id: string) {
  await userEvent.click(button(id));
  await waitFor(() => expect(panel()).not.toBeNull());
}

describe('Popover and openPopovers', () => {
  // Base UI arrives with the first trigger drawn; the specs open popovers once it has.
  beforeAll(async () => {
    await loadPopovers();
  });

  afterEach(() => vi.unstubAllGlobals());

  const setup = () => render(<Host />);

  it('clears an open popover when a dialog takes the screen', async () => {
    setup();
    await open('labelled');

    // What a blocking dialog does on the way in: the menu that raised it has no reason of its own
    // to close, so it would sit on top of the dialog.
    act(() => openPopovers.closeAll());

    await waitFor(() => expect(panel()).toBeNull());
  });

  it('moves focus into the popover so a keyboard user lands in the menu they opened', async () => {
    setup();
    await open('labelled');

    await waitFor(() => expect(document.activeElement?.id).toEqual('menu-item'));
  });

  it('returns focus to the trigger when Escape closes the popover', async () => {
    setup();
    await open('labelled');
    await waitFor(() => expect(document.activeElement?.id).toEqual('menu-item'));

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(panel()).toBeNull());
    await waitFor(() => expect(document.activeElement).toEqual(button('labelled')));
  });

  it('closes on Enter in a value field and hands focus back to the trigger', async () => {
    setup();
    await open('labelled');
    const field = document.querySelector<HTMLInputElement>('#decimals')!;
    act(() => field.focus());

    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => expect(panel()).toBeNull());
    await waitFor(() => expect(document.activeElement).toEqual(button('labelled')));
  });

  it('spends the Enter that closes it, so its keypress cannot click the trigger open again', async () => {
    setup();
    await open('labelled');
    const field = document.querySelector<HTMLInputElement>('#decimals')!;
    act(() => field.focus());

    // fireEvent answers false when the event's default was prevented. A browser sends no
    // keypress after such a keydown, and it is the keypress a focused button answers with a click.
    expect(fireEvent.keyDown(field, { key: 'Enter' })).toBe(false);
    await waitFor(() => expect(panel()).toBeNull());
  });

  it('leaves the Enter in a search box to the box', async () => {
    setup();
    await open('labelled');

    expect(fireEvent.keyDown(document.querySelector('#search')!, { key: 'Enter' })).toBe(true);
  });

  it('stays open on Enter in a search box, whose list is what the user is after', async () => {
    setup();
    await open('labelled');

    fireEvent.keyDown(document.querySelector('#search')!, { key: 'Enter' });

    expect(panel()).not.toBeNull();
  });

  it('stays open on the Enter that confirms an IME composition', async () => {
    setup();
    await open('labelled');

    fireEvent.keyDown(document.querySelector('#decimals')!, { key: 'Enter', isComposing: true });

    expect(panel()).not.toBeNull();
  });

  it('closes itself when focus leaves for the rest of the page', async () => {
    setup();
    await open('labelled');
    await waitFor(() => expect(document.activeElement?.id).toEqual('menu-item'));

    act(() => button('elsewhere').focus());

    await waitFor(() => expect(panel()).toBeNull());
    // Focus is on its way out of the menu, so closing must not drag it back to the trigger.
    expect(document.activeElement).toEqual(button('elsewhere'));
  });

  it('stays open while focus moves between controls inside it', async () => {
    setup();
    await open('labelled');
    await waitFor(() => expect(document.activeElement?.id).toEqual('menu-item'));

    act(() => document.querySelector<HTMLInputElement>('#decimals')!.focus());

    expect(panel()).not.toBeNull();
  });

  it("names the panel after the trigger's own label when the trigger is icon-only", async () => {
    setup();
    await open('icon-only');

    expect(panel()?.getAttribute('aria-label')).toEqual('Column settings for Goals');
    expect(panel()?.getAttribute('role')).toEqual('dialog');
  });

  it('names the panel after the trigger text when there is any', async () => {
    setup();
    await open('labelled');

    expect(panel()?.getAttribute('aria-label')).toEqual('League setup');
  });

  it('names the panel as told to, where the trigger text is only the value picked', async () => {
    setup();
    await open('renamed');

    expect(panel()?.getAttribute('aria-label')).toEqual('Compare with');
  });

  it('opens on the control marked as the choice already made, not the first one', async () => {
    setup();
    await open('chosen');

    await waitFor(() => expect(document.activeElement?.id).toEqual('made-choice'));
  });

  it('closes, and says so on the trigger, when its trigger scrolls out of the window', async () => {
    const frames: FrameRequestCallback[] = [];
    setup();
    await open('labelled');
    // From here the frames are the spec's to run, as the browser would run them.
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    // Reopened, so the trigger is followed on the stubbed frames.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    await open('labelled');
    button('labelled').getBoundingClientRect = () =>
      ({ top: -300, bottom: -270, left: 10, right: 110, width: 100, height: 30 }) as DOMRect;

    act(() => frames.splice(0).forEach((callback) => callback(0)));

    await waitFor(() => expect(panel()).toBeNull());
    expect(button('labelled').getAttribute('aria-expanded')).toBe('false');
  });

  // What the directive's host bindings give the trigger, before and after the code arrives.
  it('says on the trigger that it opens a dialog, and whether it is open', async () => {
    setup();
    const trigger = button('labelled');
    expect(trigger.getAttribute('aria-haspopup')).toEqual('dialog');
    expect(trigger.getAttribute('aria-expanded')).toEqual('false');

    await open('labelled');

    expect(trigger.getAttribute('aria-expanded')).toEqual('true');
    expect(screen.getByRole('dialog', { name: 'League setup' })).toBe(panel());
  });

  it('closes on a press outside it, and leaves the focus where the press put it', async () => {
    setup();
    await open('labelled');

    await userEvent.click(button('elsewhere'));

    await waitFor(() => expect(panel()).toBeNull());
    expect(document.activeElement).toEqual(button('elsewhere'));
  });

  it('closes on a second press of its trigger', async () => {
    setup();
    await open('labelled');

    await userEvent.click(button('labelled'));

    await waitFor(() => expect(panel()).toBeNull());
  });

  // Beyond Angular's spec: what CDK's overlay gives the directive, which Base UI does otherwise.

  it('keeps Escape to itself, so a dialog it sits in stays open', async () => {
    const dialogEscape = vi.fn<(event: KeyboardEvent) => void>();
    document.addEventListener('keydown', dialogEscape);
    try {
      setup();
      await open('labelled');

      await userEvent.keyboard('{Escape}');

      await waitFor(() => expect(panel()).toBeNull());
      expect(dialogEscape).not.toHaveBeenCalled();
      await userEvent.keyboard('{Escape}');
      expect(dialogEscape).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', dialogEscape);
    }
  });

  it('stays open while a finger scrolls the page, and closes on a tap outside', async () => {
    setup();
    await open('labelled');
    const outside = button('elsewhere');

    fireEvent.touchStart(outside, { touches: [{ clientX: 10, clientY: 300 }] });
    fireEvent.touchMove(outside, { touches: [{ clientX: 10, clientY: 200 }] });
    fireEvent.touchEnd(outside, { touches: [] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(panel()).not.toBeNull();

    await userEvent.click(outside);
    await waitFor(() => expect(panel()).toBeNull());
  });

  it('opens from a trigger that is also a tooltip, and keeps the tooltip', async () => {
    await loadTooltips();
    render(
      <Popover
        trigger={
          <Tooltip text="Pick the columns">
            <button id="both" type="button">
              Columns
            </button>
          </Tooltip>
        }
      >
        <Menu />
      </Popover>,
    );
    const trigger = button('both');
    expect(trigger.getAttribute('aria-describedby')).toBeTruthy();

    await open('both');

    expect(trigger.getAttribute('aria-expanded')).toEqual('true');
    expect(screen.getByRole('dialog', { name: 'Columns' })).toBe(panel());
  });
});
