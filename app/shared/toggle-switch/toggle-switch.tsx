import { moduleClasses } from '../class-names';
import styles from './toggle-switch.module.css';

const cx = moduleClasses(styles);

export interface ToggleSwitchProps {
  readonly on?: boolean;
  readonly ariaLabel?: string;
  readonly disabled?: boolean;
  readonly onToggled?: () => void;
}

/**
 * An on/off switch: Angular's `<app-toggle-switch>`. It says which way it is set and asks to be
 * flipped (`onToggled`); the page holds the setting.
 */
export function ToggleSwitch({
  on = false,
  ariaLabel = '',
  disabled = false,
  onToggled,
}: ToggleSwitchProps) {
  return (
    <app-toggle-switch className={styles['host']}>
      <button
        type="button"
        className={cx('toggle-switch', on && 'on')}
        role="switch"
        aria-checked={on}
        disabled={disabled}
        aria-label={ariaLabel || undefined}
        onClick={() => onToggled?.()}
      >
        <span className={cx('toggle-thumb')}></span>
      </button>
    </app-toggle-switch>
  );
}
