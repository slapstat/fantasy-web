import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DropChip } from './drop-chip';

// Angular's drop-chip.spec.ts, case for case.

describe('DropChip', () => {
  const words = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('.drop-btn')!;
  const cross = (container: HTMLElement) =>
    container.querySelector<HTMLButtonElement>('.drop-clear')!;

  it('names the drop, and nothing of what his going costs', () => {
    const { container } = render(<DropChip name="Eeli Tolvanen" />);

    // One space between the two halves, Angular's `&ngsp;`.
    expect(words(container).textContent).toBe('Dropping Eeli Tolvanen');
  });

  it('asks for another drop on the words, and for none on the cross', async () => {
    const onPickAnother = vi.fn();
    const onCleared = vi.fn();
    const { container } = render(
      <DropChip name="Eeli Tolvanen" onPickAnother={onPickAnother} onCleared={onCleared} />,
    );

    await userEvent.click(words(container));
    expect(onPickAnother).toHaveBeenCalledTimes(1);
    expect(onCleared).not.toHaveBeenCalled();
    await userEvent.click(cross(container));
    expect(onCleared).toHaveBeenCalledTimes(1);
    expect(cross(container).getAttribute('aria-label')).toBeTruthy();
  });

  it('says Swapping out while the list prices trades as well as pickups', () => {
    const { container } = render(<DropChip name="Eeli Tolvanen" trading />);

    expect(words(container).textContent).toBe('Swapping out Eeli Tolvanen');
  });
});
