import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analytics, consent } from '../../reporting/reporting';
import { renderAt } from '../../testing/render-at';
import { ConsentBanner } from './consent-banner';

describe('ConsentBanner', () => {
  beforeEach(() => {
    consent.set('pending');
  });

  afterEach(() => {
    consent.set(null);
  });

  const banners = (container: HTMLElement) => container.querySelectorAll('.consent-banner');

  it('shows the banner while the decision is pending', () => {
    const { container } = renderAt(<ConsentBanner />);

    expect(banners(container)).toHaveLength(1);
  });

  // Consent has to be informed to count, so the banner must always offer a way to read what
  // it's asking about: a banner with no policy behind it is decoration.
  it('links to the privacy policy', () => {
    renderAt(<ConsentBanner />);

    expect(screen.getByRole('link', { name: 'privacy policy' }).getAttribute('href')).toBe(
      '/privacy',
    );
  });

  it('renders nothing once consent is granted', () => {
    consent.set('granted');
    const { container } = renderAt(<ConsentBanner />);

    expect(banners(container)).toHaveLength(0);
  });

  it('renders nothing once consent is denied', () => {
    consent.set('denied');
    const { container } = renderAt(<ConsentBanner />);

    expect(banners(container)).toHaveLength(0);
  });

  // Null means analytics is disabled or still loading: a cookie banner for a system that
  // isn't running would be worse than no banner.
  it('renders nothing when analytics is disabled', () => {
    consent.set(null);
    const { container } = renderAt(<ConsentBanner />);

    expect(banners(container)).toHaveLength(0);
  });

  it('opts in when Accept is clicked', async () => {
    const optIn = vi.spyOn(analytics, 'optIn').mockImplementation(() => undefined);
    const optOut = vi.spyOn(analytics, 'optOut').mockImplementation(() => undefined);
    renderAt(<ConsentBanner />);

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));

    expect(optIn).toHaveBeenCalledTimes(1);
    expect(optOut).not.toHaveBeenCalled();
  });

  it('opts out when Decline is clicked', async () => {
    const optIn = vi.spyOn(analytics, 'optIn').mockImplementation(() => undefined);
    const optOut = vi.spyOn(analytics, 'optOut').mockImplementation(() => undefined);
    renderAt(<ConsentBanner />);

    await userEvent.click(screen.getByRole('button', { name: 'Decline' }));

    expect(optOut).toHaveBeenCalledTimes(1);
    expect(optIn).not.toHaveBeenCalled();
  });
});
