import { FAILURE_ON_OUR_SIDE_MESSAGE, isFailureOnOurSide } from '../../http/http-error';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import styles from './error-state.module.css';

const cx = moduleClasses(styles);

export interface ErrorStateProps {
  readonly title?: string;
  readonly message?: string;
  /** The failure itself. One on our side replaces a message that points at the reader's connection. */
  readonly error?: unknown;
  readonly retryable?: boolean;
  readonly onRetry?: () => void;
}

/**
 * A load that failed, said in the page's own words: Angular's `<app-error-state>`. A title the
 * page gives is written on the host element too, as Angular writes the static `title="…"` every
 * one of its pages gives the element, so the whole box shows it as the browser's tooltip.
 */
export function ErrorState({
  title: givenTitle,
  message = 'Check your connection and try again.',
  error,
  retryable = true,
  onRetry,
}: ErrorStateProps) {
  const title = givenTitle ?? 'Something went wrong';
  const shownMessage = isFailureOnOurSide(error) ? FAILURE_ON_OUR_SIDE_MESSAGE : message;
  return (
    <app-error-state title={givenTitle}>
      <div className={cx('state', 'state--error')} role="alert">
        <Icon name="alert-triangle" size={48} className={cx('state-icon')} />
        <p className={cx('state-title')}>{title}</p>
        <p className={cx('state-message')}>{shownMessage}</p>
        {retryable && (
          <button type="button" className={cx('btn btn-secondary')} onClick={() => onRetry?.()}>
            Try again
          </button>
        )}
      </div>
    </app-error-state>
  );
}
