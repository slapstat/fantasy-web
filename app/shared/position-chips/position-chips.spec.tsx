import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PositionChips } from './position-chips';

// Angular's position-chips.spec.ts, case for case.

describe('PositionChips', () => {
  function chips(positions: string[]): HTMLElement[] {
    const { container } = render(<PositionChips positions={positions} />);
    return Array.from(container.querySelectorAll<HTMLElement>('.pos-chip'));
  }

  it('draws one chip per position, coloured by position', () => {
    const shown = chips(['C', 'RW', 'D']);

    expect(shown.map((chip) => chip.textContent?.trim())).toEqual(['C', 'RW', 'D']);
    expect(shown.every((chip) => chip.classList.contains('pos-chip'))).toBe(true);
    expect(
      shown.map((chip) =>
        chip.classList.contains(`pos--${chip.textContent?.trim().toLowerCase()}`),
      ),
    ).toEqual([true, true, true]);
  });

  it('leaves out the Util flex, which every skater is eligible for', () => {
    expect(chips(['C', 'LW', 'Util', 'IR+']).map((chip) => chip.textContent?.trim())).toEqual([
      'C',
      'LW',
      'IR+',
    ]);
  });

  it('colours a goalie as a goalie', () => {
    expect(chips(['G'])[0].classList).toContain('pos--g');
  });

  it('carries a class the page puts on it, as a class on the Angular host did', () => {
    const { container } = render(<PositionChips positions={['C']} className="lp-player-pos" />);

    expect(container.querySelector('app-position-chips')?.classList).toContain('lp-player-pos');
  });
});
