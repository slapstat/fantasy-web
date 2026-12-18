import { useRef } from 'react';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { Tooltip, type TooltipHandle, type TooltipText } from '../tooltip/tooltip';
import styles from './help-tip.module.css';

const cx = moduleClasses(styles);

export interface HelpTipProps {
  readonly text: TooltipText;
  /** Names what the tip explains: the trigger itself is an icon with nothing to read. */
  readonly label: string;
}

/**
 * A small info icon that explains the control it sits next to: Angular's `<app-help-tip>`, whose
 * comment says why. The trigger is a real `<button>` so the keyboard can reach it, and its click
 * toggles the tooltip for touch, which has no hover.
 */
export function HelpTip({ text, label }: HelpTipProps) {
  const tip = useRef<TooltipHandle>(null);
  return (
    <app-help-tip className={styles['host']}>
      <Tooltip text={text} dismissOnClick={false} handle={tip}>
        <button
          type="button"
          className={cx('help-trigger')}
          aria-label={label}
          onClick={() => tip.current?.toggle()}
        >
          <Icon name="info" size={14} />
        </button>
      </Tooltip>
    </app-help-tip>
  );
}
