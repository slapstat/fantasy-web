import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlatformTabs } from './platform-tabs';

// Angular's <app-platform-tabs> has no spec of its own; these hold the port to its template.
describe('PlatformTabs', () => {
  it('offers the platforms in the order given, named for a screen reader, none chosen yet', () => {
    render(<PlatformTabs platforms={['yahoo', 'espn']} label="Fantasy platform to import from" />);

    const list = screen.getByRole('tablist', { name: 'Fantasy platform to import from' });
    const tabs = screen.getAllByRole('tab');
    expect(list).toBeTruthy();
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Yahoo', 'ESPN']);
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'false']);
    expect(document.querySelector('.provider-tab--active')).toBeNull();
    // Each wears its platform's mark: Yahoo's drawing, ESPN's picture.
    expect(tabs[0].querySelector('app-yahoo-mark')).toBeTruthy();
    expect(tabs[1].querySelector('img')?.getAttribute('src')).toEqual('/espn-logo.png');
  });

  it('marks the chosen platform and says which one a click asks for, leaving the choice to the host', async () => {
    const onSelectedChange = vi.fn();
    render(
      <PlatformTabs
        platforms={['yahoo', 'espn']}
        label="Platform"
        selected="espn"
        onSelectedChange={onSelectedChange}
      />,
    );

    const [yahoo, espn] = screen.getAllByRole('tab');
    expect(espn.getAttribute('aria-selected')).toEqual('true');
    expect(espn.classList.contains('provider-tab--active')).toBe(true);
    await userEvent.click(yahoo);

    expect(onSelectedChange).toHaveBeenCalledWith('yahoo');
    // Nothing moves until the host says so.
    expect(yahoo.getAttribute('aria-selected')).toEqual('false');
  });

  it('carries the compact class on its element only when asked, for the phone rule to read', () => {
    const { container, rerender } = render(<PlatformTabs platforms={['espn']} label="Platform" />);
    const host = container.querySelector('app-platform-tabs') as HTMLElement;
    expect(host.classList.contains('platform-tabs--compact')).toBe(false);

    rerender(<PlatformTabs platforms={['espn']} label="Platform" compact />);

    expect(host.classList.contains('platform-tabs--compact')).toBe(true);
  });
});
