import { Icon } from '../icon/icon';
import { moduleClasses } from '../class-names';
import { notifications as appNotifications, useNotifications } from './notifications';
import styles from './toast.module.css';

const cx = moduleClasses(styles);

/** The toasts of `notifications`, bottom centre: Angular's `<app-toast>`. */
function Toasts({
  notifications = appNotifications,
}: {
  readonly notifications?: typeof appNotifications;
}) {
  const active = useNotifications(notifications);
  if (active.length === 0) {
    return null;
  }
  return (
    <div className={cx('toast-stack')}>
      {active.map((notification) => (
        // A failure interrupts the screen reader; a confirmation waits its turn.
        <div
          key={notification.id}
          className={cx('toast', `toast--${notification.type}`)}
          role={notification.type === 'error' ? 'alert' : 'status'}
          aria-live={notification.type === 'error' ? 'assertive' : 'polite'}
        >
          {notification.type === 'success' && (
            <Icon className={cx('toast-icon')} name="check-circle" />
          )}
          <span className={cx('toast-message')}>{notification.message}</span>
          <button
            type="button"
            className={cx('toast-close')}
            onClick={() => notifications.dismiss(notification.id)}
            aria-label="Dismiss"
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Angular's `<app-toast>` element, with the toasts in it. */
export function Toast(props: { readonly notifications?: typeof appNotifications }) {
  return (
    <app-toast>
      <Toasts {...props} />
    </app-toast>
  );
}
