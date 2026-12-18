import { moduleClasses } from '../class-names';
import styles from './loading-indicator.module.css';

const cx = moduleClasses(styles);

export interface LoadingIndicatorProps {
  /** `page` (the default) fills the content area with a spinner; `inline` sits in a line of text. */
  readonly variant?: 'page' | 'inline';
  /**
   * What is being waited on, as a verb phrase carrying no ellipsis of its own: "Loading preview",
   * "Syncing". The dots supply the ellipsis, and a label bringing one would render five.
   */
  readonly label?: string;
}

/**
 * The one thing that says "this is working": Angular's `<app-loading-indicator>`, whose comment
 * says why it has two shapes and why the dots move. The `<app-loading-indicator>` element is
 * kept, since the e2e suites wait for none of them to be visible.
 */
export function LoadingIndicator({ variant = 'page', label = '' }: LoadingIndicatorProps) {
  return (
    <app-loading-indicator>
      {variant === 'inline' ? (
        <span className={cx('loading-inline')}>
          {label}
          <span className={cx('loading-dots')} aria-hidden="true"></span>
        </span>
      ) : (
        // role="status" with a name, because the page shape has no text of its own: without it a
        // screen reader is handed an empty box for however long the wait lasts. The inline shape
        // needs none, its label is already the text.
        <div className={cx('loading-container')} role="status" aria-label="Loading">
          <div className={cx('loading-spinner')}></div>
        </div>
      )}
    </app-loading-indicator>
  );
}
