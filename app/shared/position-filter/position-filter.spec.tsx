import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PositionFilter } from './position-filter';

// Angular's position filter has no spec of its own; these pin what its template says.

describe('PositionFilter', () => {
  it('offers every position, labelled for screen readers', () => {
    const { container } = render(<PositionFilter value="ALL" onValueChange={() => {}} />);
    const select = container.querySelector('select')!;

    expect([...select.options].map((option) => [option.value, option.textContent])).toEqual([
      ['ALL', 'All players'],
      ['SKATER', 'Forwards/Defensemen'],
      ['LW', 'LW'],
      ['C', 'C'],
      ['RW', 'RW'],
      ['D', 'D'],
      ['G', 'G'],
    ]);
    expect(container.querySelector('label')?.getAttribute('for')).toEqual(select.id);
  });

  it('passes the position picked up to the page', () => {
    const changed = vi.fn();
    const { container } = render(<PositionFilter value="ALL" onValueChange={changed} />);

    fireEvent.change(container.querySelector('select')!, { target: { value: 'D' } });

    expect(changed).toHaveBeenCalledWith('D');
  });

  it("shows a position the page changes, as Angular's binding writes it", () => {
    const { container, rerender } = render(<PositionFilter value="ALL" onValueChange={() => {}} />);

    rerender(<PositionFilter value="G" onValueChange={() => {}} />);

    expect(container.querySelector('select')!.value).toEqual('G');
  });

  // Angular writes the select's value before its options are drawn, so a filter drawn afresh
  // shows its first option whatever it is bound to (checked against Angular's own build).
  it("shows its first option when drawn afresh, as Angular's does", () => {
    const { container } = render(<PositionFilter value="G" onValueChange={() => {}} />);

    expect(container.querySelector('select')!.value).toEqual('ALL');
  });
});
