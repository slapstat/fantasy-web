import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { environment } from '../../../src/environments/environment';
import { OffseasonDataNotice } from './offseason-data-notice';

// Angular's offseason-data-notice.spec.ts, case for case: the same build flags flipped on the
// shared `environment` object, and put back after each case.
describe('OffseasonDataNotice', () => {
  const originalEnabled = environment.offseasonEnabled;
  const originalSyncDisabled = environment.yahooSyncDisabled;
  const originalSharedNotice = environment.sharedNoticeEnabled;

  afterEach(() => {
    environment.offseasonEnabled = originalEnabled;
    environment.yahooSyncDisabled = originalSyncDisabled;
    environment.sharedNoticeEnabled = originalSharedNotice;
  });

  it('shows the off-season data caveats when the off-season flag is on', () => {
    environment.offseasonEnabled = true;
    const { container } = render(<OffseasonDataNotice />);

    const text = container.textContent.toLowerCase();
    expect(container.querySelector('.offseason-notice')).not.toBeNull();
    expect(text).toContain('off-season');
    expect(text).toContain('rookie');
    expect(text).toContain('trades and signings');
    // The unavailable sync is hidden rather than explained — nothing to caveat.
    expect(text).not.toContain('yahoo sync');
  });

  // The two branches are the same notice drawn two ways, and the whole point of the switch is
  // that it can go back. What must not differ is what the notice says.
  it('says the same thing drawn through the shared notice as drawn by hand', () => {
    environment.offseasonEnabled = true;

    environment.sharedNoticeEnabled = false;
    const byHand = render(<OffseasonDataNotice />).container;
    const handText = byHand.textContent.replace(/\s+/g, ' ').trim();
    expect(byHand.querySelector('.offseason-notice')).not.toBeNull();
    expect(byHand.querySelector('app-notice')).toBeNull();

    environment.sharedNoticeEnabled = true;
    const shared = render(<OffseasonDataNotice />).container;
    const sharedText = shared.textContent.replace(/\s+/g, ' ').trim();
    expect(shared.querySelector('app-notice')).not.toBeNull();
    expect(shared.querySelector('.offseason-notice')).toBeNull();

    expect(sharedText).toEqual(handText);
  });

  it('renders nothing while the off-season flag is off', () => {
    environment.offseasonEnabled = false;
    const { container } = render(<OffseasonDataNotice />);

    expect(container.querySelector('.offseason-notice')).toBeNull();
    expect(container.textContent.trim()).toEqual('');
  });

  // The notice used to piggyback on yahooSyncDisabled, which meant any pause of the Yahoo sync
  // announced an off-season that wasn't happening. The two flags are independent now.
  it('renders nothing while Yahoo sync is disabled but the off-season flag is off', () => {
    environment.offseasonEnabled = false;
    environment.yahooSyncDisabled = true;
    const { container } = render(<OffseasonDataNotice />);

    expect(container.querySelector('.offseason-notice')).toBeNull();
  });

  // Beyond Angular's spec: the shared branch is the warning notice with the info glyph, a note.
  it('draws the shared branch as a warning notice with the info glyph and the role of a note', () => {
    environment.offseasonEnabled = true;
    environment.sharedNoticeEnabled = true;
    const { container } = render(<OffseasonDataNotice />);

    const notice = container.querySelector('app-notice')!;
    expect(notice.classList.contains('notice--warning')).toBe(true);
    expect(notice.getAttribute('role')).toEqual('note');
    expect(notice.querySelectorAll('app-icon')).toHaveLength(1);
    // The info glyph, not the warning tone's own triangle.
    expect(notice.querySelector('svg.lucide-info')).not.toBeNull();
    expect(notice.querySelector('svg.lucide-triangle-alert')).toBeNull();
    expect(notice.querySelector('.offseason-notice__title')?.textContent).toEqual(
      "It's the NHL off-season",
    );
  });
});
