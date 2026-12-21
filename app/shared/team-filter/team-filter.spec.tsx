import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TeamFilter } from './team-filter';

// Angular's team filter has no spec of its own; these pin what its template says.

describe('TeamFilter', () => {
  it('offers every team after "All teams", labelled for screen readers', () => {
    const { container } = render(
      <TeamFilter value="ALL" teams={['CGY', 'EDM']} onValueChange={() => {}} />,
    );
    const select = container.querySelector('select')!;

    expect([...select.options].map((option) => [option.value, option.textContent])).toEqual([
      ['ALL', 'All teams'],
      ['CGY', 'CGY'],
      ['EDM', 'EDM'],
    ]);
    expect(container.querySelector('label')?.getAttribute('for')).toEqual(select.id);
  });

  it('passes the team picked up to the page', () => {
    const changed = vi.fn();
    const { container } = render(
      <TeamFilter value="ALL" teams={['CGY', 'EDM']} onValueChange={changed} />,
    );

    fireEvent.change(container.querySelector('select')!, { target: { value: 'EDM' } });

    expect(changed).toHaveBeenCalledWith('EDM');
  });

  it("shows a team the page changes, as Angular's binding writes it", () => {
    const { container, rerender } = render(
      <TeamFilter value="ALL" teams={['CGY', 'EDM']} onValueChange={() => {}} />,
    );

    rerender(<TeamFilter value="CGY" teams={['CGY', 'EDM']} onValueChange={() => {}} />);

    expect(container.querySelector('select')!.value).toEqual('CGY');
  });

  // Angular writes the select's value before its options are drawn, so a filter drawn afresh
  // shows "All teams" whatever team it is bound to (checked against Angular's own build).
  it("shows all teams when drawn afresh, as Angular's does", () => {
    const { container } = render(
      <TeamFilter value="EDM" teams={['CGY', 'EDM']} onValueChange={() => {}} />,
    );

    expect(container.querySelector('select')!.value).toEqual('ALL');
  });
});
