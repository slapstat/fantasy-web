import type { ReactNode } from 'react';
import {
  type NoticeTone,
  type NoticeVariant,
  TONE_ICONS,
} from '../../../src/app/shared/notice/notice-tones';
import { moduleClasses } from '../class-names';
import { Icon, type IconName } from '../icon/icon';
import styles from './notice.module.css';

export type { NoticeTone, NoticeVariant };

const cx = moduleClasses(styles);

export interface NoticeProps {
  readonly tone?: NoticeTone;
  readonly variant?: NoticeVariant;
  /** Overrides the tone's own glyph. Null takes it. */
  readonly icon?: IconName | null;
  /** False for a notice that reads as a sentence and would only be interrupted by a glyph. */
  readonly showIcon?: boolean;
  /** The caller's, not the tone's: see the component's comment. */
  readonly role?: 'status' | 'alert' | 'note';
  /** Classes the page puts on the `<app-notice>` element, as a `class` on Angular's host. */
  readonly className?: string;
  readonly children?: ReactNode;
}

/**
 * The app's one notice: Angular's `<app-notice>`, whose comment says why there is one, what its
 * three tones are for, and why the glyph and the role are the caller's to set. Its tone and shape
 * are classes on the `<app-notice>` element, which is what the stylesheet reads.
 */
export function Notice({
  tone = 'info',
  variant = 'boxed',
  icon = null,
  showIcon = true,
  role = 'status',
  className,
  children,
}: NoticeProps) {
  const shownIcon: IconName = icon ?? TONE_ICONS[tone];
  return (
    <app-notice
      className={cx(
        styles['host'],
        className,
        'notice',
        tone === 'info' && 'notice--info',
        tone === 'warning' && 'notice--warning',
        tone === 'error' && 'notice--error',
        variant === 'boxed' && 'notice--boxed',
        variant === 'inline' && 'notice--inline',
      )}
      role={role}
    >
      {showIcon && (
        // 16 in a box, where the icon sits beside a block; 14 on a line, where it sits in text.
        <Icon
          name={shownIcon}
          size={variant === 'boxed' ? 16 : 14}
          className={cx('notice__icon')}
        />
      )}
      <div className={cx('notice__body')}>{children}</div>
    </app-notice>
  );
}
