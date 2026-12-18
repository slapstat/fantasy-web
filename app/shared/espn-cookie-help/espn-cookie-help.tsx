import { useState } from 'react';
import { moduleClasses } from '../class-names';
import styles from './espn-cookie-help.module.css';

const cx = moduleClasses(styles);

/**
 * Where to find the espn_s2 and SWID cookies, behind a link that opens it: Angular's
 * `<app-espn-cookie-help>`, shared by every form that asks for them, so the steps are written once.
 */
export function EspnCookieHelp() {
  const [open, setOpen] = useState(false);
  return (
    <app-espn-cookie-help className={styles['host']}>
      <button
        type="button"
        className={cx('espn-help-toggle')}
        onClick={() => setOpen((shown) => !shown)}
      >
        {open ? 'Hide' : 'How do I find these?'}
      </button>
      {open && (
        <ol className={cx('espn-help')}>
          <li>
            Sign in at{' '}
            <a href="https://fantasy.espn.com" target="_blank" rel="noopener noreferrer">
              fantasy.espn.com
            </a>{' '}
            in your browser.
          </li>
          <li>
            Open your browser developer tools (F12), then go to Application (or Storage) → Cookies →
            fantasy.espn.com.
          </li>
          <li>
            Copy the <code>espn_s2</code> and <code>SWID</code> values, including SWID&apos;s
            braces, and paste them above.
          </li>
        </ol>
      )}
    </app-espn-cookie-help>
  );
}
