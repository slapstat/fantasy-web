import { fireEvent, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadPopovers } from '../../../shared/popover/popover';
import { RankFloor } from './rank-floor';

// Angular's rank-floor.spec.ts, case for case, and the own field's `[value]` binding as the menu
// draws it. Angular's gives the layout through PLANNER_LAYOUT; here a phone is a window whose
// `(max-width: 640px)` matches.

describe('RankFloor', () => {
  beforeAll(async () => {
    await loadPopovers();
  });

  function draw(floor: number | null, depth: number | null = 192, ranked = 770) {
    const onPicked = vi.fn();
    const onCleared = vi.fn();
    const view = render(
      <RankFloor
        floor={floor}
        depth={depth}
        ranked={ranked}
        onPicked={onPicked}
        onCleared={onCleared}
      />,
    );
    return { ...view, onPicked, onCleared };
  }

  /** The button's words, as ng-mocks' `formatText` reads them. */
  const text = (element: Element) => element.textContent.replace(/\s+/g, ' ').trim();
  const button = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('.floor-btn')!;
  const cross = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('.floor-clear');
  const panel = () => document.querySelector<HTMLElement>('.app-popover-panel');
  const open = async (container: HTMLElement) => {
    await userEvent.click(button(container));
    await waitFor(() => expect(panel()).not.toBeNull());
    return panel()!;
  };
  const closed = () => waitFor(() => expect(panel()).toBeNull());
  const step = (depth: number) =>
    [...panel()!.querySelectorAll<HTMLButtonElement>('.step')].find(
      (el) => el.textContent.trim() === String(depth),
    )!;
  const own = (menu: HTMLElement) => menu.querySelector<HTMLInputElement>('.own-input')!;
  /** A value written into the own field, as Angular's spec writes it: one `input` event. */
  const type = (field: HTMLInputElement, value: string) =>
    fireEvent.input(field, { target: { value } });

  it('names the question while no depth is held, and the depth once one is', () => {
    const { container } = draw(null);
    expect(text(button(container))).toBe('Any rank');
    expect(cross(container)).toBeNull();

    const held = draw(200).container;
    expect(text(button(held))).toBe('Top 200');
    expect(cross(held)).not.toBeNull();
  });

  it('offers the league its own rostered depth, and marks it when it is the one held', async () => {
    const { container, onPicked, unmount } = draw(null, 192);
    const rostered = (await open(container)).querySelector<HTMLButtonElement>('.rostered')!;
    expect(rostered.textContent.trim()).toBe('Rostered depth (192)');
    expect(rostered.getAttribute('aria-pressed')).toBe('false');

    await userEvent.click(rostered);
    expect(onPicked).toHaveBeenCalledWith(192);
    await closed();
    unmount();

    const menu = await open(draw(192, 192).container);
    expect(menu.querySelector('.rostered')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('leaves the rostered depth out where it would cut nobody', async () => {
    const thin = draw(null, 192, 150);
    expect((await open(thin.container)).querySelector('.rostered')).toBeNull();
    thin.unmount();

    expect((await open(draw(null, null).container)).querySelector('.rostered')).toBeNull();
  });

  it('holds the list to a depth pressed on the ladder, and closes behind the answer', async () => {
    const { container, onPicked } = draw(null);
    await open(container);

    await userEvent.click(step(300));

    expect(onPicked).toHaveBeenCalledWith(300);
    await closed();
  });

  it('draws a depth every ranked player already sits inside as one that does not answer', async () => {
    const { container } = draw(null, null, 250);
    await open(container);

    expect(step(100).disabled).toBe(false);
    expect(step(200).disabled).toBe(false);
    expect(step(300).disabled).toBe(true);
    expect(step(500).disabled).toBe(true);
  });

  it("takes a depth of the reader's own, and reads an emptied field as the whole list", async () => {
    const { container, onPicked, onCleared } = draw(null);
    const field = own(await open(container));

    type(field, '175');
    expect(onPicked).toHaveBeenCalledWith(175);

    type(field, '');
    expect(onCleared).toHaveBeenCalled();
  });

  it('holds an own depth to the places there are, since a deeper one cuts nobody', async () => {
    const { container, onPicked } = draw(null, null, 300);
    const field = own(await open(container));

    type(field, '900');

    expect(onPicked).toHaveBeenCalledWith(299);
  });

  it('holds an own depth to nothing while no count of the ranked has landed', async () => {
    const { container, onPicked } = draw(null, null, 0);
    const field = own(await open(container));
    expect(field.getAttribute('max')).toBeNull();

    type(field, '200');

    expect(onPicked).toHaveBeenCalledWith(200);
  });

  it('gives the whole list back on the cross, and leaves focus on the pill', async () => {
    const { container, onCleared } = draw(200);

    await userEvent.click(cross(container)!);

    expect(onCleared).toHaveBeenCalled();
    expect(document.activeElement).toBe(button(container));
  });

  it('wears the depth alone on a phone, where the line has three controls on it', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (media: string) =>
        ({
          media,
          matches: media === '(max-width: 640px)',
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    const { container } = draw(200);

    expect(text(button(container))).toBe('Top 200');
    // One span rather than the sentence's two: the words have nowhere to go on a phone.
    expect(container.querySelectorAll('.floor-lead')).toHaveLength(0);
  });

  it('shows the depth held in its own field each time the menu opens, and nothing while none is', async () => {
    const held = draw(175);
    expect(own(await open(held.container)).value).toBe('175');
    await userEvent.click(button(held.container));
    await closed();
    expect(own(await open(held.container)).value).toBe('175');
    held.unmount();

    const whole = draw(null);
    expect(own(await open(whole.container)).value).toBe('');
  });
});
