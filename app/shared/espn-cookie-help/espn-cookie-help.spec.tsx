import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { EspnCookieHelp } from './espn-cookie-help';

// Angular's <app-espn-cookie-help> has no spec of its own; this holds the port to its template.
describe('EspnCookieHelp', () => {
  it('keeps the steps behind a link that opens and closes them', async () => {
    const { container } = render(<EspnCookieHelp />);
    const toggle = screen.getByRole('button');
    expect(toggle.textContent).toEqual('How do I find these?');
    expect(container.querySelector('.espn-help')).toBeNull();

    await userEvent.click(toggle);

    const steps = Array.from(container.querySelectorAll('.espn-help li')).map((step) =>
      step.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(steps).toEqual([
      'Sign in at fantasy.espn.com in your browser.',
      'Open your browser developer tools (F12), then go to Application (or Storage) → Cookies → fantasy.espn.com.',
      "Copy the espn_s2 and SWID values, including SWID's braces, and paste them above.",
    ]);
    const link = screen.getByRole('link', { name: 'fantasy.espn.com' });
    expect(link.getAttribute('href')).toEqual('https://fantasy.espn.com');
    expect(link.getAttribute('target')).toEqual('_blank');
    expect(link.getAttribute('rel')).toEqual('noopener noreferrer');
    expect(toggle.textContent).toEqual('Hide');

    await userEvent.click(toggle);

    expect(container.querySelector('.espn-help')).toBeNull();
    expect(toggle.textContent).toEqual('How do I find these?');
  });
});
