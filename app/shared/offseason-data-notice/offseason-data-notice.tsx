import { environment } from '../../../src/environments/environment';
import { moduleClasses } from '../class-names';
import { Icon } from '../icon/icon';
import { Notice } from '../notice/notice';
import styles from './offseason-data-notice.module.css';

const cx = moduleClasses(styles);

/**
 * Off-season heads-up about the cached Yahoo player data: Angular's
 * `<app-offseason-data-notice>`, whose comment says what drifts between seasons and why it gates
 * on its own build flag (`OFFSEASON_ENABLED`) rather than on `yahooSyncDisabled`. It renders
 * nothing but its host unless that flag is on, and is drawn through the shared notice behind
 * `SHARED_NOTICE_ENABLED`, by hand otherwise.
 */
export function OffseasonDataNotice() {
  const show = environment.offseasonEnabled;
  const sharedNotice = environment.sharedNoticeEnabled;

  return (
    <app-offseason-data-notice className={styles['host']}>
      {show &&
        (sharedNotice ? (
          <Notice tone="warning" icon="info" role="note">
            <p className={cx('offseason-notice__title')}>It's the NHL off-season</p>
            <ul className={cx('offseason-notice__list')}>
              <li>Off-season trades and signings aren't reflected yet.</li>
              <li>Most rookies aren't in the player list yet.</li>
            </ul>
          </Notice>
        ) : (
          <aside className={cx('offseason-notice')} role="note">
            <span className={cx('offseason-notice__icon')}>
              <Icon name="info" />
            </span>
            <div className={cx('offseason-notice__body')}>
              <p className={cx('offseason-notice__title')}>It's the NHL off-season</p>
              <ul className={cx('offseason-notice__list')}>
                <li>Off-season trades and signings aren't reflected yet.</li>
                <li>Most rookies aren't in the player list yet.</li>
              </ul>
            </div>
          </aside>
        ))}
    </app-offseason-data-notice>
  );
}
