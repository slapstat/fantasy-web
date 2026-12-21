import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToiInput, type ToiInputProps } from './toi-input';

// Angular's toi-input.spec.ts, case for case, and two more on the `[value]` binding the field is
// written by. Where Angular's subscribed to an output, this one hands the callback in.

function setup(props: Partial<ToiInputProps> = {}) {
  const view = render(<ToiInput toiInSeconds={120} {...props} />);
  return {
    ...view,
    input: view.container.querySelector('input') as HTMLInputElement,
    update: (next: Partial<ToiInputProps>) =>
      view.rerender(<ToiInput toiInSeconds={120} {...props} {...next} />),
  };
}

describe('ToiInput', () => {
  it('should create', () => {
    const { container, input } = setup();

    expect(container.querySelector('app-toi-input')).not.toBeNull();
    expect(input.classList).toContain('stat-input');
  });

  it('should display formatted value', () => {
    const { input } = setup();

    expect(input.value).toEqual('2:00');
  });

  it('should emit toiInput on input', () => {
    const onToiInput = vi.fn();
    const { input } = setup({ onToiInput });

    fireEvent.input(input, { target: { value: '3:00' } });

    expect(onToiInput).toHaveBeenCalledTimes(1);
    // The field's own event, whose field the table reads the typed time from.
    const event = onToiInput.mock.calls[0][0] as Event;
    expect(event.type).toEqual('input');
    expect((event.target as HTMLInputElement).value).toEqual('3:00');
  });

  it('should emit toiKeydown on keydown', () => {
    const onToiKeydown = vi.fn();
    const { input } = setup({ onToiKeydown });

    fireEvent.keyDown(input, { key: 'ArrowUp' });

    expect(onToiKeydown).toHaveBeenCalledTimes(1);
    const event = onToiKeydown.mock.calls[0][0] as KeyboardEvent;
    expect(event).toBeInstanceOf(KeyboardEvent);
    expect(event.key).toEqual('ArrowUp');
  });

  it('should reset input value on blur', () => {
    const { input } = setup();

    // Simulate user typing something that doesn't trigger onInput or triggers it but the stored
    // time doesn't change.
    input.value = 'invalid';
    fireEvent.blur(input);

    expect(input.value).toEqual('2:00');
  });

  // Angular's `[value]` binding writes the field only when the time it is given changes.
  it('writes the field again when the stored time changes', () => {
    const { input, update } = setup();
    input.value = '2:0';

    update({ toiInSeconds: 1325 });

    expect(input.value).toEqual('22:05');
  });

  it('leaves what was typed alone while the stored time stays the same', () => {
    const { input, update } = setup();
    input.value = '2:0';

    update({ toiInSeconds: 120, warning: 'Over 60 minutes per game' });

    expect(input.value).toEqual('2:0');
    expect(input.classList).toContain('has-warning');
  });
});
