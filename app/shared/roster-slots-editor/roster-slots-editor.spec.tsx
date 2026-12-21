import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RosterSlots } from '../../../src/app/api/models/roster-slots';
import { RosterSlotsEditor } from './roster-slots-editor';

// Angular's roster-slots-editor.spec.ts, case for case. Where Angular's calls the input handler
// with a made-up event, this one fires `input` on the drawn field and reads what the grid says.
describe('RosterSlotsEditor', () => {
  const DEFAULT_SLOTS: RosterSlots = { c: 2, lw: 2, rw: 2, w: 0, f: 0, d: 4, util: 0, bn: 4, g: 2 };

  const draw = (rosterSlots: RosterSlots = DEFAULT_SLOTS, disabled?: boolean) => {
    const onRosterSlotsChange = vi.fn<(slots: RosterSlots) => void>();
    const view = render(
      <RosterSlotsEditor
        rosterSlots={rosterSlots}
        onRosterSlotsChange={onRosterSlotsChange}
        disabled={disabled}
      />,
    );
    /** The slots as the grid holds them now: the last it said, or what it was given. */
    const slots = () => onRosterSlotsChange.mock.lastCall?.[0] ?? rosterSlots;
    return { ...view, onRosterSlotsChange, slots };
  };

  /** The field under a position's label. */
  const fieldOf = (container: HTMLElement, label: string) =>
    [...container.querySelectorAll('.roster-slot')]
      .find((slot) => slot.querySelector('.roster-slot-label')?.textContent === label)!
      .querySelector('input')!;

  const typeInto = (field: HTMLInputElement, value: string) =>
    fireEvent.input(field, { target: { value } });

  it('updates a single roster slot as it is typed', () => {
    const { container, slots } = draw();

    typeInto(fieldOf(container, 'D'), '6');
    expect(slots().d).toEqual(6);
    expect(slots().c).toEqual(2);
  });

  it('keeps a count past 50 as typed, and holds it to 0..50 once its box is left', () => {
    const { container, slots } = draw();
    const bench = fieldOf(container, 'BN');

    // The "6" of 60 is set as typed; the 60 waits, where it was held to 50 over the text.
    typeInto(bench, '6');
    expect(slots().bn).toEqual(6);
    typeInto(bench, '60');
    expect(bench.value).toEqual('60');
    expect(slots().bn).toEqual(6);

    fireEvent.blur(bench);
    expect(slots().bn).toEqual(50);
    // The count is written back into the field, as Angular's `[value]` writes the changed count.
    expect(bench.value).toEqual('50');

    typeInto(bench, '-3');
    fireEvent.keyDown(bench, { key: 'Enter' });
    expect(slots().bn).toEqual(0);
    expect(bench.value).toEqual('0');
  });

  it('ignores non-numeric input', () => {
    const { container, onRosterSlotsChange, slots } = draw();
    const field = fieldOf(container, 'C');

    // A number field reports text it cannot read as "" (jsdom sanitises it as browsers do), so
    // the field is made to report "abc" itself, as Angular's spec hands its handler a target
    // holding it.
    Object.defineProperty(field, 'value', { configurable: true, get: () => 'abc', set: () => {} });
    fireEvent.input(field);

    expect(onRosterSlotsChange).not.toHaveBeenCalled();
    expect(slots().c).toEqual(2);
  });

  it('writes nothing for a "-" typed first, which a number field reports as no value', () => {
    const { container, onRosterSlotsChange } = draw();

    typeInto(fieldOf(container, 'C'), '');

    expect(onRosterSlotsChange).not.toHaveBeenCalled();
  });

  it('renders a slot input per position, the wing and forward flex after the named forwards', () => {
    const { container } = draw();

    expect(
      [...container.querySelectorAll('.roster-slot-label')].map((label) =>
        label.textContent.trim(),
      ),
    ).toEqual(['C', 'LW', 'RW', 'W', 'F', 'D', 'Util', 'BN', 'G']);
  });

  it('edits the forward flex slots like any other', () => {
    const { container, slots } = draw();

    typeInto(fieldOf(container, 'F'), '9');
    typeInto(fieldOf(container, 'W'), '3');

    expect(slots().f).toEqual(9);
    expect(slots().w).toEqual(3);
  });

  // Beyond Angular's spec: the `[value]` and `[disabled]` bindings the template carries.
  it('shows each count in its field, and none can be typed in while disabled', () => {
    const { container } = draw(DEFAULT_SLOTS, true);

    const fields = [...container.querySelectorAll('input')];
    expect(fields.map((field) => field.value)).toEqual([
      '2',
      '2',
      '2',
      '0',
      '0',
      '4',
      '0',
      '4',
      '2',
    ]);
    expect(fields.every((field) => field.disabled)).toBe(true);
    expect(fields[0].getAttribute('type')).toEqual('number');
    expect(fields[0].getAttribute('min')).toEqual('0');
    expect(fields[0].getAttribute('max')).toEqual('50');
    expect(container.querySelector('app-roster-slots-editor')).not.toBeNull();
  });
});
