import { fireEvent, render, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DECIMAL_SETTINGS } from '../../../../src/app/draft-projection/projection-settings-section/model';
import { loadTooltips } from '../../tooltip/tooltip';
import { StatInput, type StatInputProps } from './stat-input';

// Angular's stat-input has no spec of its own; the row's spec reaches it through the row. These
// pin what the row's cases do not: the read-only and not-applicable cells, the field that the
// component writes rather than binds, and its warning.

const BASE: StatInputProps = {
  isStatApplicable: true,
  playerId: 7,
  statKey: 'goals',
  value: 41,
  decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 1 },
};

function setup(props: Partial<StatInputProps> = {}) {
  const view = render(<StatInput {...BASE} {...props} />);
  return {
    ...view,
    input: () => view.container.querySelector('input'),
    update: (next: Partial<StatInputProps>) =>
      view.rerender(<StatInput {...BASE} {...props} {...next} />),
  };
}

describe('StatInput', () => {
  beforeAll(async () => {
    await loadTooltips();
  });

  it('draws a dash for a stat that is not his kind, whatever value it is handed', () => {
    // A goalie's line holds no goals: the value is not there at all.
    const { container, input } = setup({
      isStatApplicable: false,
      value: undefined as unknown as number,
    });

    expect(input()).toBeNull();
    expect(container.querySelector('app-stat-input > .stat-placeholder')?.textContent).toEqual('—');
  });

  it('shows the value as text, padded to its decimals, on a read-only table', () => {
    const { container, input } = setup({ readonly: true });

    expect(input()).toBeNull();
    expect(container.querySelector('.stat-readonly')?.textContent).toEqual('41.0');
  });

  it('shows a read-only time on ice as minutes and seconds, never below nothing', () => {
    const { container, update } = setup({ readonly: true, statKey: 'toiPerGame', value: 1325.6 });
    expect(container.querySelector('.stat-readonly')?.textContent).toEqual('22:06');

    update({ value: -12 });
    expect(container.querySelector('.stat-readonly')?.textContent).toEqual('0:00');
  });

  it('draws a time on ice as its own field', () => {
    const onStatInput = vi.fn();
    const { container } = setup({ statKey: 'toiPerGame', value: 1320, onStatInput });
    const field = container.querySelector('app-toi-input input') as HTMLInputElement;

    expect(field.value).toEqual('22:00');
    fireEvent.input(field, { target: { value: '21:30' } });
    expect(onStatInput.mock.calls[0][0]).toMatchObject({ playerId: 7, key: 'toiPerGame' });
    expect(onStatInput.mock.calls[0][0].event.target).toBe(field);
  });

  it('writes the field itself rather than binding it, and follows the stored value', () => {
    const { input, update } = setup();
    const field = input()!;

    // No `value` attribute: the text is the property, written by the component.
    expect(field.getAttribute('value')).toBeNull();
    expect(field.value).toEqual('41.0');

    update({ value: 42 });
    expect(field.value).toEqual('42.0');

    update({ value: 42, decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 2 } });
    expect(field.value).toEqual('42.00');
  });

  it('leaves a focused field holding the stored number alone, however it is written', () => {
    const { input, update } = setup();
    const field = input()!;
    fireEvent.focus(field);
    field.value = '41,00';

    // A new settings object with the same decimals writes nothing, as Angular's computed does.
    update({ decimalSettings: { ...DEFAULT_DECIMAL_SETTINGS, goals: 1 } });
    expect(field.value).toEqual('41,00');

    fireEvent.blur(field);
    expect(field.value).toEqual('41.0');
  });

  it('marks a stat that breaks a rule and says why on hover', async () => {
    const { input, update } = setup({ warning: 'More goals than shots on goal' });
    const field = input()!;

    expect(field.classList).toContain('has-warning');
    fireEvent.mouseEnter(field);
    await waitFor(() =>
      expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(
        'More goals than shots on goal',
      ),
    );

    update({ warning: null });
    expect(field.classList).not.toContain('has-warning');
    // The same field: a warning that comes and goes does not take the focus or the text with it.
    expect(input()).toBe(field);
  });

  it('steps by the smallest amount its column shows and reports the stepped field', () => {
    const onStatInput = vi.fn();
    const { input } = setup({ onStatInput });
    const field = input()!;

    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(field.value).toEqual('40.9');
    expect(onStatInput).toHaveBeenCalledTimes(1);
    expect(onStatInput.mock.calls[0][0].event.type).toEqual('keydown');

    fireEvent.keyDown(field, { key: 'ArrowLeft' });
    expect(onStatInput).toHaveBeenCalledTimes(1);
  });
});
