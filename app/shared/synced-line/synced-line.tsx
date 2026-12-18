import { moduleClasses } from '../class-names';
import styles from './synced-line.module.css';

const cx = moduleClasses(styles);

export interface SyncedLineProps {
  /** Null where the platform gave the league no name: the line then says only that it is synced. */
  readonly leagueName?: string | null;
  readonly syncedAt?: string | null;
  /** The link is the host's to drop, so the line carries the way out. */
  readonly disconnectable?: boolean;
  readonly onDisconnected?: () => void;
}

/**
 * The one statement of the league the settings are held to: Angular's `<app-synced-line>`, whose
 * comment says why every synced line is this one and why the text and the button are grid columns.
 */
export function SyncedLine({
  leagueName = null,
  syncedAt = null,
  disconnectable = false,
  onDisconnected,
}: SyncedLineProps) {
  const syncedAtText = syncedAt ? syncedAtTime(syncedAt) : null;
  return (
    <app-synced-line className={styles['host']}>
      <div className={cx('synced-line')} role="status">
        <span className={cx('synced-line-text')}>
          <span className={cx('sync-dot')} aria-hidden="true"></span>{' '}
          {leagueName ? (
            <>
              Synced with <strong>{leagueName}</strong>
            </>
          ) : (
            'Synced'
          )}
          {syncedAtText !== null && (
            <span className={cx('synced-line-time')}> · {syncedAtText}</span>
          )}
        </span>
        {disconnectable && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onDisconnected}>
            Disconnect
          </button>
        )}
      </div>
    </app-synced-line>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Angular's `date: 'MMM d, y, h:mm a'` in `en-US` and the reader's time zone, with the no-break
 * space Angular's format puts before AM/PM (a phone-width column otherwise leaves "PM" on a line
 * alone): "Aug 14, 2026, 5:12 PM". Read as Angular's DatePipe reads a string: a date alone is
 * that day where the reader is, a number of milliseconds is a time. A string that is no date,
 * over which Angular's pipe throws, leaves the time out.
 */
function syncedAtTime(value: string): string | null {
  const text = value.trim();
  const date = dateOf(text);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return (
    `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}, ` +
    `${hours % 12 || 12}:${minutes}\u00a0${hours < 12 ? 'AM' : 'PM'}`
  );
}

/** A string as Angular's `toDate` reads it. */
function dateOf(text: string): Date {
  const day = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(text);
  if (day) {
    return new Date(Number(day[1]), Number(day[2] ?? 1) - 1, Number(day[3] ?? 1));
  }
  const numeric = Number.parseFloat(text);
  return Number.isNaN(Number(text) - numeric) ? new Date(text) : new Date(numeric);
}
