import { afterEach, describe, expect, it, vi } from 'vitest';
import { reporter } from '../../reporting/reporting';
import { notifications } from './notifications';

/** React's queue tells error reporting what Angular's NotificationService tells it. */
describe('notifications', () => {
  afterEach(() => {
    for (const { id } of notifications.current()) {
      notifications.dismiss(id);
    }
  });

  it('reports a failure it shows, with what it was written about', () => {
    const report = vi.spyOn(reporter, 'reportMessage').mockImplementation(() => undefined);

    notifications.error("Couldn't save.", { board: 'b1' });

    expect(report).toHaveBeenCalledWith("Couldn't save.", { board: 'b1' });
    expect(notifications.current().map(({ message }) => message)).toEqual(["Couldn't save."]);
  });

  it('only shows a notice and a success', () => {
    const report = vi.spyOn(reporter, 'reportMessage').mockImplementation(() => undefined);

    notifications.notice('Draft saved elsewhere.');
    notifications.success('Saved.');

    expect(report).not.toHaveBeenCalled();
    expect(notifications.current()).toHaveLength(2);
  });

  /** An Angular page that says something on its way to a React one: a page load would drop it. */
  it('shows what the Angular page before carried over, once, and reports none of it again', async () => {
    sessionStorage.setItem(
      'slapstat.carried-notifications',
      JSON.stringify({
        at: Date.now(),
        toasts: [{ message: "That projection isn't in this account.", type: 'error' }],
      }),
    );
    // The page's first load of the module, with the reporter it reports through.
    vi.resetModules();
    const report = vi
      .spyOn((await import('../../reporting/reporting')).reporter, 'reportMessage')
      .mockImplementation(() => undefined);

    const fresh = (await import('./notifications')).notifications;

    expect(fresh.current().map(({ message, type }) => ({ message, type }))).toEqual([
      { message: "That projection isn't in this account.", type: 'error' },
    ]);
    expect(sessionStorage.getItem('slapstat.carried-notifications')).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });
});
