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
});
