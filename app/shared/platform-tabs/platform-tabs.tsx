import type { Platform } from '../../../src/app/shared/platform-tabs/platform';
import { moduleClasses } from '../class-names';
import { YahooMark } from '../yahoo-mark/yahoo-mark';
import styles from './platform-tabs.module.css';

export type { Platform };

const cx = moduleClasses(styles);

export interface PlatformTabsProps {
  /** The platforms to offer, in order. */
  readonly platforms: readonly Platform[];
  /** What the tabs are a choice of, for a screen reader. */
  readonly label: string;
  /** The platform chosen, or `none` while nothing is. */
  readonly selected?: Platform | 'none';
  /**
   * On a phone, the marks alone: the names leave the layout but stay each tab's accessible name.
   * For a line that must also hold the league beside the tabs.
   */
  readonly compact?: boolean;
  /** A tab clicked; a host that sets `selected` from it opens it at once (`[(selected)]`). */
  readonly onSelectedChange?: (platform: Platform) => void;
}

/**
 * The Yahoo / ESPN switch every screen that reads a league from a platform puts above it:
 * Angular's `<app-platform-tabs>`, whose comment says why it is one component. Which platforms
 * are on offer, and what choosing one opens, stay the screen's.
 */
export function PlatformTabs({
  platforms,
  label,
  selected = 'none',
  compact = false,
  onSelectedChange,
}: PlatformTabsProps) {
  return (
    <app-platform-tabs className={cx(styles['host'], compact && 'platform-tabs--compact')}>
      <div className={cx('provider-picker')} role="tablist" aria-label={label}>
        {platforms.map((platform) => (
          <button
            key={platform}
            type="button"
            role="tab"
            className={cx('provider-tab', selected === platform && 'provider-tab--active')}
            aria-selected={selected === platform}
            onClick={() => onSelectedChange?.(platform)}
          >
            {platform === 'yahoo' ? (
              <>
                <YahooMark />
                <span className={cx('provider-name')}>Yahoo</span>
              </>
            ) : (
              <>
                <img
                  className={cx('provider-mark', 'provider-mark--espn')}
                  src="/espn-logo.png"
                  alt=""
                  aria-hidden="true"
                />
                <span className={cx('provider-name')}>ESPN</span>
              </>
            )}
          </button>
        ))}
      </div>
    </app-platform-tabs>
  );
}
