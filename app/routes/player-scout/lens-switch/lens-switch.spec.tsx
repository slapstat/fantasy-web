import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LensSwitch } from './lens-switch';

// Angular's lens-switch.spec.ts, case for case, and the host's group, which Angular's sets in
// its `host:` metadata.

describe('LensSwitch', () => {
  it('presses the side the headings sort by and asks for the other', async () => {
    const onPicked = vi.fn();
    const { container } = render(
      <LensSwitch lens="change" sinceLabel="vs 7 Oct" onPicked={onPicked} />,
    );

    const options = [...container.querySelectorAll<HTMLButtonElement>('.lens-option')];
    expect(options.map((option) => option.textContent.trim())).toEqual(['Projection', 'Change']);
    expect(options.map((option) => option.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    await userEvent.click(options[0]);
    expect(onPicked).toHaveBeenCalledWith('value');
  });

  it('is one group, named for what it sorts, with its label hidden from a screen reader', () => {
    const { container } = render(<LensSwitch lens="value" />);

    const host = container.querySelector('app-lens-switch')!;
    expect(host.getAttribute('role')).toBe('group');
    expect(host.getAttribute('aria-label')).toBe('Sort the columns by');
    expect(host.querySelector('.lens-label')!.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.lens-option--on')!.textContent).toBe('Projection');
  });
});
