import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderAt } from '../../testing/render-at';
import { signIn } from '../../testing/session';
import { SiteFooter } from './site-footer';

describe('SiteFooter', () => {
  const render = (loggedIn: boolean, url = '/draft?league=12') => {
    if (loggedIn) {
      signIn();
    }
    return renderAt(<SiteFooter />, url);
  };

  const links = (container: HTMLElement) => [
    ...container.querySelectorAll<HTMLAnchorElement>('.site-footer-links a'),
  ];
  const feedbackLink = (container: HTMLElement) =>
    links(container).find((anchor) => anchor.textContent.trim() === 'Send Feedback');

  // Only an account can be answered, so the form is for signed-in readers.
  it.each([
    { loggedIn: true, shown: true },
    { loggedIn: false, shown: false },
  ])('links the feedback form: signed in $loggedIn', ({ loggedIn, shown }) => {
    const { container } = render(loggedIn);

    expect(feedbackLink(container) !== undefined).toEqual(shown);
  });

  // The query string is dropped: a reset or verification link carries its token there.
  it('tells the form which page the reader was on, without its query string', () => {
    const { container } = render(true, '/reset-password?token=live');

    expect(feedbackLink(container)?.getAttribute('href')).toEqual(
      '/feedback?from=%2Freset-password',
    );
  });

  it('sends no page along from the feedback form itself', () => {
    const { container } = render(true, '/feedback?from=%2Fprivacy');

    expect(feedbackLink(container)?.getAttribute('href')).toEqual('/feedback');
  });

  // The footer is the only place in the app that offers a way to reach us, and half the
  // people who need one are signed out (they cannot get in) while the other half are signed
  // in (something is wrong once they are). Both states have to show it.
  it.each([true, false])('offers a contact address while signed in is %s', (loggedIn) => {
    const { container } = render(loggedIn);

    const contact = container.querySelector('.site-footer-links a[href^="mailto:"]');
    expect(contact?.getAttribute('href')).toEqual('mailto:info@slapstat.com');
    // The address is the link text, not a word like "Contact" standing in for it. Someone who
    // wants to write from their phone, or note it down for later, should be able to read it
    // off the page without clicking anything.
    expect(contact?.textContent.trim()).toEqual('info@slapstat.com');
  });

  // The refund policy is part of the terms, and the footer's Terms link is the way to it. A
  // separate Refunds link was taken out at Alexander's request.
  it.each([true, false])('has no separate Refunds link while signed in is %s', (loggedIn) => {
    const { container } = render(loggedIn);

    const labels = links(container).map((anchor) => anchor.textContent.trim());
    expect(labels).toContain('Terms');
    expect(labels).not.toContain('Refunds');
  });

  it('offers a visitor the way in', () => {
    render(false);

    expect(screen.getByRole('link', { name: 'Sign In' }).getAttribute('href')).toBe('/login');
    expect(screen.getByRole('link', { name: 'Get Started' }).getAttribute('href')).toBe(
      '/register',
    );
  });
});
