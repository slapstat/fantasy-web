import { useSyncExternalStore } from 'react';
import {
  type AppNotification,
  Notifications,
  tabStorage,
} from '../../../src/app/services/notifications';
import { reporter } from '../../reporting/reporting';

/**
 * React's toasts, for any page to call: `notifications.error(…)` reports and shows a failure,
 * `notice` and `success` only show (`src/app/services/notifications.ts`, shared with Angular's
 * `NotificationService`). The shell's `<Toast>` draws them.
 */
export const notifications = new Notifications((message, context) =>
  reporter.reportMessage(message, context),
);
// What an Angular page had on screen as it handed the tab to React.
notifications.takeCarried(tabStorage());

const NONE: readonly AppNotification[] = [];

/** The toasts on screen; none in a page rendered at build time. */
export function useNotifications(
  source: Notifications = notifications,
): readonly AppNotification[] {
  return useSyncExternalStore(source.subscribe, source.current, () => NONE);
}
