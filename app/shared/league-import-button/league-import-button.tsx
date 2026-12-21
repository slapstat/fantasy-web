import type { EspnSync } from '../../../src/app/api/models/espn-sync';
import type { YahooSync } from '../../../src/app/api/models/yahoo-sync';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { Tooltip } from '../tooltip/tooltip';
import { YahooMark } from '../yahoo-mark/yahoo-mark';
import styles from './league-import-button.module.css';

const cx = moduleClasses(styles);

export interface LeagueImportButtonProps {
  /** At most one of the two is set — a set of settings came from one league. */
  readonly yahooSync?: YahooSync | null;
  readonly espnSync?: EspnSync | null;
  readonly onPressed?: () => void;
  /**
   * An attribute set on the host, empty, as a page using Angular's puts one on it to choose the
   * slot it is projected into (Who's Hot's `table-toolbar-actions`).
   */
  readonly hostAttribute?: string;
}

/**
 * The one button that says where a set of league settings came from: Angular's
 * `<app-league-import-button>`, whose comment says why every surface holding league settings
 * draws it. With no league yet it is the call to import one; once there is one it reports it, in
 * the same place, with the same dialog behind it.
 */
export function LeagueImportButton({
  yahooSync = null,
  espnSync = null,
  onPressed,
  hostAttribute,
}: LeagueImportButtonProps) {
  const leagueName = yahooSync?.leagueName ?? espnSync?.leagueName ?? null;
  const provider = providerOf(yahooSync, espnSync);
  return (
    <app-league-import-button
      className={styles['host']}
      {...(hostAttribute ? { [hostAttribute]: '' } : {})}
    >
      {leagueName ? (
        <Tooltip text={'Imported from ' + leagueName + ' · click to re-sync, change or disconnect'}>
          <button
            type="button"
            className={cx('btn btn-secondary btn-sm synced-league')}
            onClick={() => onPressed?.()}
          >
            <span className="sync-dot" aria-hidden="true"></span>
            {provider === 'espn' && (
              <img className={cx('synced-mark synced-mark--espn')} src="/espn-logo.png" alt="" />
            )}
            {provider === 'yahoo' && <YahooMark />}
            <span className={cx('synced-label')}>Synced with {leagueName}</span>
          </button>
        </Tooltip>
      ) : null}
      {/* Nothing between the two branches, as Angular's `@if`/`@else` draws either one before the
          same anchor: a Tab from a button just swapped out then starts before its replacement,
          whichever way the swap went. */}
      {leagueName ? null : (
        <button
          type="button"
          className={cx('btn btn-primary btn-sm import-league')}
          onClick={() => onPressed?.()}
        >
          <Icon name="import" />
          Import league
        </button>
      )}
    </app-league-import-button>
  );
}

/** Which platform that league is on, so the button can wear its mark. */
function providerOf(
  yahooSync: YahooSync | null,
  espnSync: EspnSync | null,
): 'yahoo' | 'espn' | null {
  if (yahooSync) {
    return 'yahoo';
  }
  return espnSync ? 'espn' : null;
}
