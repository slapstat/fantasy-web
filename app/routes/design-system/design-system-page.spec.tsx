import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { DesignSystemPage, SECTIONS } from './design-system-page';

/** jsdom does not animate, and the scroll area (Base UI) asks an element for its animations. */
Object.assign(Element.prototype, { getAnimations: (): Animation[] => [] });

describe('DesignSystemPage', () => {
  it('draws every section under a heading its link in the contents leads to', () => {
    render(<DesignSystemPage />);

    for (const [id, name] of Object.entries(SECTIONS)) {
      expect(screen.getByRole('heading', { level: 2, name }).id).toBe(id);
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(`#${id}`);
    }
  });

  it('sorts the player table by the column pressed, and says which way', async () => {
    const user = userEvent.setup();
    render(<DesignSystemPage />);
    const table = within(screen.getAllByRole('table')[0]);
    const first = () => within(table.getAllByRole('row')[1]).getAllByRole('cell')[1].textContent;
    expect(first()).toContain('Marcus Hallgren');

    await user.click(table.getByRole('button', { name: 'HIT' }));

    expect(first()).toContain('Cole Whitaker');
    expect(table.getByRole('columnheader', { name: 'HIT' }).getAttribute('aria-sort')).toBe(
      'descending',
    );
    expect(table.getByRole('columnheader', { name: 'Fan Pts' }).getAttribute('aria-sort')).toBe(
      'none',
    );
  });

  it('gives a slider with one value one thumb', () => {
    const { container } = render(<DesignSystemPage />);

    expect(container.querySelectorAll('[data-slot="slider-thumb"]')).toHaveLength(1);
  });

  it('keeps a dialog open on a click beside it, and closes it on Escape', async () => {
    const user = userEvent.setup();
    render(<DesignSystemPage />);
    await user.click(screen.getByRole('button', { name: 'Dialog' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rename projection' });

    await user.click(document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement);
    expect(dialog.isConnected).toBe(true);
    expect(dialog.hasAttribute('data-open')).toBe(true);

    await user.keyboard('{Escape}');
    await expect.poll(() => screen.queryByRole('dialog')).toBeNull();
  });
});
