import { fireEvent, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  daysBefore,
  daysBetween,
  formatDay,
  formatMonth,
  monthOf,
  monthWeeks,
  shiftMonth,
  sinceCaption,
} from '../../../../src/app/player-scout/compare-menu/compare-days';
import { loadPopovers } from '../../../shared/popover/popover';
import { CompareMenu, type CompareMenuProps } from './compare-menu';

// Angular's compare-menu.spec.ts, case for case: the day and calendar arithmetic (which both apps
// run from compare-days.ts), then the menu. Angular's gives the layout through PLANNER_LAYOUT;
// here a phone is a window whose `(max-width: 640px)` matches. Where Angular's spec sets an input
// and detects changes, this one draws the menu again with the new props.

const TODAY = '2026-10-20';

describe('the day arithmetic', () => {
  it('counts days back across a month', () => {
    expect(daysBefore(TODAY, 7)).toBe('2026-10-13');
    expect(daysBefore(TODAY, 20)).toBe('2026-09-30');
    expect(daysBefore('2026-01-03', 5)).toBe('2025-12-29');
  });

  it('counts the days between two days, across a month and a year', () => {
    expect(daysBetween('2026-10-15', TODAY)).toBe(5);
    expect(daysBetween('2026-09-30', TODAY)).toBe(20);
    expect(daysBetween('2025-12-29', '2026-01-03')).toBe(5);
  });

  it('writes a day as the page does', () => {
    expect(formatDay('2026-10-07')).toBe('7 Oct');
    expect(formatDay(null)).toBe('');
  });
});

describe('sinceCaption', () => {
  it('says when there is nothing to compare with, and nothing until the answer lands', () => {
    expect(sinceCaption({ kind: 'NONE' })).toEqual('No earlier projection to compare with yet.');
    expect(sinceCaption(null)).toBe('');
  });

  it('says when a nearer day answered than the one asked for: a gap in the kept days', () => {
    const kept = {
      requested: '2026-10-17',
      kind: 'SNAPSHOT' as const,
      resolved: '2026-10-17',
      earliestSnapshot: '2026-10-14',
    };
    expect(sinceCaption(kept)).toBe('');
    expect(sinceCaption({ ...kept, resolved: '2026-10-16' })).toEqual(
      'Compared with 16 Oct, the nearest day kept.',
    );
  });

  it('says nothing for the preseason, which the button already names', () => {
    expect(sinceCaption({ kind: 'PRESEASON' })).toBe('');
    expect(sinceCaption({ requested: '2026-10-07', kind: 'PRESEASON' })).toBe('');
  });
});

describe('the calendar arithmetic', () => {
  it('lays a month out as six weeks, Monday first', () => {
    const weeks = monthWeeks('2026-10');

    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    // The first of October 2026 is a Thursday.
    expect(weeks[0]).toEqual([
      null,
      null,
      null,
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
    ]);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks[5]).toEqual([null, null, null, null, null, null, null]);
  });

  it('starts a month that opens on a Monday in the first column, and one on a Sunday in the last', () => {
    expect(monthWeeks('2027-02')[0][0]).toBe('2027-02-01');
    expect(monthWeeks('2026-11')[0]).toEqual([null, null, null, null, null, null, '2026-11-01']);
  });

  it('turns months across the new year, and names one', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthOf('2026-10-14')).toBe('2026-10');
    expect(formatMonth('2026-11')).toBe('November 2026');
  });
});

describe('CompareMenu', () => {
  beforeAll(async () => {
    await loadPopovers();
  });

  /** A window as narrow as a phone: `(max-width: 640px)` matches. */
  const phone = () =>
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (media: string) =>
        ({
          media,
          matches: media === '(max-width: 640px)',
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );

  function draw(
    on: boolean,
    since: string | null,
    earliestKept: string | null = '2026-10-14',
    today = TODAY,
  ) {
    const onSinceChange = vi.fn();
    const onCleared = vi.fn();
    const props = (changes: Partial<CompareMenuProps>): CompareMenuProps => ({
      on,
      since,
      today,
      earliestKept,
      onSinceChange,
      onCleared,
      ...changes,
    });
    const view = render(<CompareMenu {...props({})} />);
    /** Angular's `fixture.componentInstance.x = …; fixture.detectChanges()`. */
    const redraw = (changes: Partial<CompareMenuProps>) =>
      view.rerender(<CompareMenu {...props(changes)} />);
    return { ...view, redraw, onSinceChange, onCleared };
  }

  /** The button's words, as ng-mocks' `formatText` reads them. */
  const text = (element: Element) => element.textContent.replace(/\s+/g, ' ').trim();
  const button = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('.compare-btn')!;
  const cross = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('.compare-clear');
  const panel = () => document.querySelector<HTMLElement>('.app-popover-panel');
  const open = async (container: HTMLElement) => {
    await userEvent.click(button(container));
    await waitFor(() => expect(panel()).not.toBeNull());
    return panel()!;
  };
  /** The button pressed again, which closes the menu. */
  const shut = async (container: HTMLElement) => {
    await userEvent.click(button(container));
    await waitFor(() => expect(panel()).toBeNull());
  };
  const preseason = (menu: HTMLElement) => menu.querySelector<HTMLButtonElement>('.preseason')!;
  const days = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLButtonElement>('.day')];
  const day = (menu: HTMLElement, iso: string) =>
    menu.querySelector<HTMLButtonElement>(`.day[data-day="${iso}"]`)!;
  const offered = (menu: HTMLElement) =>
    days(menu)
      .filter((cell) => !cell.disabled)
      .map((cell) => cell.dataset['day']);
  const month = (menu: HTMLElement) => menu.querySelector('.month-name')!.textContent.trim();
  const turns = (menu: HTMLElement) => [...menu.querySelectorAll<HTMLButtonElement>('.month-turn')];
  /** A key pressed on a day, as Angular's spec dispatches it: on that day, wherever focus is. */
  const press = (target: HTMLElement, key: string) => fireEvent.keyDown(target, { key });
  const focused = () => (document.activeElement as HTMLElement | null)?.dataset['day'];

  it('reads Projection Change while no comparison is on, and as the day once one is', () => {
    const { container, redraw } = draw(false, null);
    expect(text(button(container))).toBe('Projection Change');
    expect(button(container).classList).not.toContain('compare-btn--on');

    redraw({ on: true, since: '2026-10-15' });

    expect(text(button(container))).toBe('Change since 15 Oct');
    expect(button(container).classList).toContain('compare-btn--on');
  });

  it('names the preseason and nothing more', () => {
    const { container } = draw(true, null);

    expect(text(button(container))).toBe('Change since preseason');
  });

  it('keeps reading Projection Change while the comparison is off, whatever day it kept', () => {
    const { container } = draw(false, '2026-10-15');

    expect(text(button(container))).toBe('Projection Change');
  });

  it('shortens to the day alone on a phone, where the chips sit beside it', () => {
    phone();
    const { container, redraw } = draw(true, '2026-10-15');
    expect(text(button(container))).toBe('vs 15 Oct');

    redraw({ since: null });
    expect(text(button(container))).toBe('vs preseason');

    redraw({ on: false, since: null });
    expect(text(button(container))).toBe('Projection Change');
  });

  it('has no cross in rest, where there is nothing to switch off', () => {
    const { container } = draw(false, '2026-10-15');

    expect(cross(container)).toBeNull();
  });

  it('switches the comparison off from the cross, in one press and without opening the menu', async () => {
    const { container, onSinceChange, onCleared } = draw(true, '2026-10-15');
    const clear = cross(container)!;
    expect(clear.getAttribute('aria-label')).toBe('Stop comparing');

    await userEvent.click(clear);

    expect(onCleared).toHaveBeenCalledTimes(1);
    expect(onSinceChange).not.toHaveBeenCalled();
    expect(panel()).toBeNull();
    // The cross goes with the comparison: focus lands on the button it sat on.
    expect(document.activeElement).toBe(button(container));
  });

  it('offers the preseason or a day of the calendar, with an "or" between, and no title', async () => {
    const { container } = draw(false, null);

    const menu = await open(container);

    expect(menu.querySelector('.menu-title')).toBeNull();
    expect(menu.getAttribute('aria-label')).toBe('Projection change since');
    expect(menu.querySelector('.or')!.textContent.trim()).toBe('or');
    expect(preseason(menu).textContent.trim()).toBe('Preseason');
    expect(month(menu)).toBe('October 2026');
    expect([...menu.querySelectorAll('th')].map((th) => th.textContent.trim())).toEqual([
      'Mo',
      'Tu',
      'We',
      'Th',
      'Fr',
      'Sa',
      'Su',
    ]);
    expect(days(menu)).toHaveLength(31);
    expect(menu.querySelectorAll('button')).toHaveLength(1 + 2 + 31);
  });

  it('lets only a day on record be pressed: from the first kept to yesterday', async () => {
    const { container } = draw(false, null);

    const menu = await open(container);

    expect(offered(menu)).toEqual([
      '2026-10-14',
      '2026-10-15',
      '2026-10-16',
      '2026-10-17',
      '2026-10-18',
      '2026-10-19',
    ]);
    // Nothing says why the others do not answer.
    expect(menu.textContent).not.toContain('kept');
  });

  it('marks today, which is what the days are compared with and so is not one of them', async () => {
    const { container } = draw(false, null);

    const today = day(await open(container), TODAY);

    expect(today.disabled).toBe(true);
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.getAttribute('aria-label')).toBe('20 October, today');
    expect(today.classList).toContain('day--today');
  });

  it('names each day in full for a screen reader, and shows its date alone', async () => {
    const { container } = draw(false, null);

    const cell = day(await open(container), '2026-10-15');

    expect(cell.getAttribute('aria-label')).toBe('15 October');
    expect(cell.textContent.trim()).toBe('15');
  });

  it('switches on against the day pressed, or the preseason, closing the menu each time', async () => {
    const { container, onSinceChange, onCleared } = draw(false, null);

    await userEvent.click(day(await open(container), '2026-10-16'));
    await waitFor(() => expect(panel()).toBeNull());
    await userEvent.click(preseason(await open(container)));
    await waitFor(() => expect(panel()).toBeNull());

    expect(onSinceChange.mock.calls).toEqual([['2026-10-16'], [null]]);
    expect(onCleared).not.toHaveBeenCalled();
  });

  it('picks nothing for the reader: opening and closing the menu changes nothing', async () => {
    const { container, onSinceChange, onCleared } = draw(false, null);

    const menu = await open(container);
    expect(preseason(menu).getAttribute('aria-pressed')).toBe('false');
    expect(days(menu).some((cell) => cell.getAttribute('aria-pressed') === 'true')).toBe(false);
    await shut(container);

    expect(panel()).toBeNull();
    expect(onSinceChange).not.toHaveBeenCalled();
    expect(onCleared).not.toHaveBeenCalled();
  });

  it('marks the day picked and opens on it', async () => {
    const { container } = draw(true, '2026-10-15');

    const menu = await open(container);

    expect(
      days(menu)
        .filter((cell) => cell.getAttribute('aria-pressed') === 'true')
        .map((cell) => cell.dataset['day']),
    ).toEqual(['2026-10-15']);
    expect(day(menu, '2026-10-15').classList).toContain('day--picked');
    expect(preseason(menu).getAttribute('aria-pressed')).toBe('false');
    await waitFor(() => expect(focused()).toBe('2026-10-15'));
  });

  it('does not mark the day kept from last time while the comparison is off', async () => {
    const { container } = draw(false, '2026-10-15');

    const menu = await open(container);

    expect(day(menu, '2026-10-15').getAttribute('aria-pressed')).toBe('false');
    expect(day(menu, '2026-10-15').classList).not.toContain('day--picked');
  });

  it('marks the preseason as the pick once the comparison is on with no day, and opens on it', async () => {
    const { container } = draw(true, null);

    const menu = await open(container);

    expect(preseason(menu).getAttribute('aria-pressed')).toBe('true');
    expect(days(menu).some((cell) => cell.classList.contains('day--picked'))).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(preseason(menu)));
  });

  it('opens on the month of the day picked, and otherwise on the latest month with a day in it', async () => {
    const picked = draw(true, '2026-10-20', '2026-10-14', '2026-11-15');
    expect(month(await open(picked.container))).toBe('October 2026');
    await shut(picked.container);

    const rest = draw(false, null, '2026-10-14', '2026-11-15');
    expect(month(await open(rest.container))).toBe('November 2026');
    await shut(rest.container);

    // On the first of a month the latest day is in the month before.
    const first = draw(false, null, '2026-10-14', '2026-11-01');
    expect(month(await open(first.container))).toBe('October 2026');
  });

  it('turns the months no further than the days there are, and picks nothing on the way', async () => {
    const { container, onSinceChange } = draw(false, null, '2026-10-14', '2026-11-15');
    const menu = await open(container);
    const [earlier, later] = turns(menu);
    expect(earlier.getAttribute('aria-label')).toBe('Previous month');
    expect(later.getAttribute('aria-label')).toBe('Next month');
    expect(later.getAttribute('aria-disabled')).toBe('true');
    expect(earlier.getAttribute('aria-disabled')).toBeNull();

    await userEvent.click(later);
    expect(month(menu)).toBe('November 2026');

    await userEvent.click(earlier);
    expect(month(menu)).toBe('October 2026');
    expect(offered(menu)[0]).toBe('2026-10-14');
    expect(earlier.getAttribute('aria-disabled')).toBe('true');
    expect(later.getAttribute('aria-disabled')).toBeNull();

    await userEvent.click(earlier);
    expect(month(menu)).toBe('October 2026');

    expect(panel()).not.toBeNull();
    expect(onSinceChange).not.toHaveBeenCalled();
  });

  it('starts over from its own month each time it opens', async () => {
    const { container } = draw(false, null, '2026-10-14', '2026-11-15');
    await userEvent.click(turns(await open(container))[0]);
    expect(month(panel()!)).toBe('October 2026');
    await shut(container);

    expect(month(await open(container))).toBe('November 2026');
  });

  // React's own, and where it differs from Angular (docs/REACT-MIGRATION.md, wave 7): Angular's
  // pill opens the panel on the month left showing and only then starts over, so after a month
  // turned and Escape the day picked is not drawn when focus is placed, and Preseason takes it.
  it('opens on the day picked again after a month turned and Escape', async () => {
    const { container } = draw(true, '2026-11-10', '2026-10-14', '2026-11-15');
    await userEvent.click(turns(await open(container))[0]);
    expect(month(panel()!)).toBe('October 2026');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());

    const menu = await open(container);

    expect(month(menu)).toBe('November 2026');
    await waitFor(() => expect(focused()).toBe('2026-11-10'));
  });

  it('keeps the day picked on show even once it falls before the first on record', async () => {
    const { container } = draw(true, '2026-09-28', '2026-10-14');

    const menu = await open(container);

    expect(month(menu)).toBe('September 2026');
    expect(day(menu, '2026-09-28').classList).toContain('day--picked');
    expect(day(menu, '2026-09-28').disabled).toBe(true);
    expect(turns(menu)[0].getAttribute('aria-disabled')).toBe('true');
  });

  it('makes the days one tab stop: the day picked, or the latest that can be pressed', async () => {
    const stops = (menu: HTMLElement) =>
      days(menu)
        .filter((cell) => cell.getAttribute('tabindex') === '0')
        .map((cell) => cell.dataset['day']);

    const picked = draw(true, '2026-10-15');
    expect(stops(await open(picked.container))).toEqual(['2026-10-15']);
    await shut(picked.container);

    const rest = draw(false, null);
    expect(stops(await open(rest.container))).toEqual(['2026-10-19']);
  });

  it('walks the days with the arrows, stopping at the first and last on record, and picks nothing', async () => {
    const { container, onSinceChange } = draw(true, '2026-10-16');
    const menu = await open(container);
    await waitFor(() => expect(focused()).toBe('2026-10-16'));

    press(day(menu, '2026-10-16'), 'ArrowLeft');
    expect(focused()).toBe('2026-10-15');
    expect(day(menu, '2026-10-15').getAttribute('tabindex')).toBe('0');
    expect(day(menu, '2026-10-16').getAttribute('tabindex')).toBe('-1');

    press(day(menu, '2026-10-15'), 'ArrowUp');
    expect(focused()).toBe('2026-10-14');
    press(day(menu, '2026-10-14'), 'ArrowLeft');
    expect(focused()).toBe('2026-10-14');

    press(day(menu, '2026-10-14'), 'ArrowRight');
    press(day(menu, '2026-10-15'), 'ArrowDown');
    expect(focused()).toBe('2026-10-19');

    // The week of the 12th runs Monday to Sunday: its ends, held to the days on record.
    press(day(menu, '2026-10-16'), 'Home');
    expect(focused()).toBe('2026-10-14');
    press(day(menu, '2026-10-16'), 'End');
    expect(focused()).toBe('2026-10-18');

    expect(panel()).not.toBeNull();
    expect(onSinceChange).not.toHaveBeenCalled();
  });

  it('turns the month when the arrows cross its edge, and with Page Up and Page Down', async () => {
    const { container } = draw(true, '2026-11-01', '2026-10-14', '2026-11-15');
    const menu = await open(container);
    expect(month(menu)).toBe('November 2026');

    press(day(menu, '2026-11-01'), 'ArrowLeft');
    expect(month(menu)).toBe('October 2026');
    expect(focused()).toBe('2026-10-31');

    press(day(menu, '2026-10-31'), 'PageDown');
    expect(month(menu)).toBe('November 2026');
    // November has no 31st, and the 30th is not a day yet: the last day there is.
    expect(focused()).toBe('2026-11-14');

    press(day(menu, '2026-11-14'), 'PageUp');
    expect(month(menu)).toBe('October 2026');
    expect(focused()).toBe('2026-10-14');
  });

  it('offers the preseason alone while there is no day on record', async () => {
    const { container } = draw(false, null, null);

    const menu = await open(container);

    expect(preseason(menu)).not.toBeNull();
    expect(menu.querySelector('.days')).toBeNull();
    expect(menu.querySelector('.month')).toBeNull();
  });

  it('offers the preseason alone on the first day kept, when yesterday is not one yet', async () => {
    const { container } = draw(false, null, TODAY);

    expect((await open(container)).querySelector('.days')).toBeNull();
  });

  // Angular's `month` is a linkedSignal of the home month: the months the reader turned to stand
  // until the home month itself moves, and then the menu shows the new one.
  it('goes back to its home month when the day it is linked to moves it, and only then', async () => {
    const { container, redraw } = draw(false, null, '2026-09-01', '2026-11-15');
    const menu = await open(container);
    const [earlier] = turns(menu);
    await userEvent.click(earlier);
    await userEvent.click(earlier);
    expect(month(menu)).toBe('September 2026');

    // A day in the home month already, November: the turned month stands.
    redraw({ on: true, since: '2026-11-03' });
    expect(month(menu)).toBe('September 2026');

    // A day in October moves the home month there, and the menu with it.
    redraw({ on: true, since: '2026-10-05' });
    expect(month(menu)).toBe('October 2026');
  });
});
