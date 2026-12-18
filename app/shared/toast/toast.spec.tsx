import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Notifications } from '../../../src/app/services/notifications';
import { Toast } from './toast';

/** A queue of its own, which reports to a spy rather than to Sentry. */
const queue = () => new Notifications(vi.fn());

describe('Toast', () => {
  it('draws nothing while there is nothing to say', () => {
    const { container } = render(<Toast notifications={queue()} />);

    expect(container.querySelector('.toast-stack')).toBeNull();
  });

  // A failure interrupts the screen reader; a confirmation waits its turn.
  it('announces a failure at once and a confirmation politely', () => {
    const notifications = queue();
    render(<Toast notifications={notifications} />);

    act(() => {
      notifications.error("Couldn't save.");
      notifications.success('Saved.');
    });

    const failure = screen.getByRole('alert');
    expect([...failure.classList].filter((name) => !name.startsWith('_'))).toEqual([
      'toast',
      'toast--error',
    ]);
    expect(failure.getAttribute('aria-live')).toBe('assertive');
    expect(failure.querySelector('.toast-message')?.textContent).toBe("Couldn't save.");
    expect(failure.querySelector('.toast-icon')).toBeNull();
    const confirmation = screen.getByRole('status');
    expect(confirmation.classList.contains('toast--success')).toBe(true);
    expect(confirmation.getAttribute('aria-live')).toBe('polite');
    expect(confirmation.querySelector('app-icon.toast-icon')).not.toBeNull();
  });

  it('takes a toast away when it is dismissed', async () => {
    const notifications = queue();
    render(<Toast notifications={notifications} />);
    act(() => notifications.notice('Draft saved elsewhere.'));

    expect(screen.getByRole('alert')).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(notifications.current()).toEqual([]);
  });

  it('draws nothing into a page rendered at build time, whatever is queued', () => {
    const notifications = queue();
    notifications.error('Something broke.');

    expect(renderToString(<Toast notifications={notifications} />)).toBe('<app-toast></app-toast>');
  });
});
