import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ToggleSwitch } from './toggle-switch';

// Angular's toggle switch has no spec of its own; these pin what its template says.

describe('ToggleSwitch', () => {
  const button = (container: HTMLElement) => container.querySelector('button')!;

  it('is a switch that says which way it is set', () => {
    const { container, rerender } = render(<ToggleSwitch on={false} />);
    expect(button(container).getAttribute('role')).toEqual('switch');
    expect(button(container).getAttribute('aria-checked')).toEqual('false');
    expect(button(container).classList.contains('on')).toBe(false);

    rerender(<ToggleSwitch on />);
    expect(button(container).getAttribute('aria-checked')).toEqual('true');
    expect(button(container).classList.contains('on')).toBe(true);
  });

  it('asks to be flipped, and leaves the setting to the page', () => {
    const toggled = vi.fn();
    const { container } = render(<ToggleSwitch on={false} onToggled={toggled} />);

    fireEvent.click(button(container));

    expect(toggled).toHaveBeenCalledTimes(1);
    expect(button(container).getAttribute('aria-checked')).toEqual('false');
  });

  it('is named only when given a name', () => {
    expect(button(render(<ToggleSwitch />).container).hasAttribute('aria-label')).toBe(false);
    expect(
      button(render(<ToggleSwitch ariaLabel="Auto-scale" />).container).getAttribute('aria-label'),
    ).toEqual('Auto-scale');
  });

  it('cannot be flipped while disabled', () => {
    const toggled = vi.fn();
    const { container } = render(<ToggleSwitch disabled onToggled={toggled} />);

    fireEvent.click(button(container));

    expect(button(container).disabled).toBe(true);
    expect(toggled).not.toHaveBeenCalled();
  });
});
