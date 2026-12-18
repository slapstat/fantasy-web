import { useLocation } from 'react-router';
import { feedbackPage } from '../../../src/app/services/feedback-page';
import { session } from '../../app-services';
import { useValue } from '../../store';
import { moduleClasses } from '../class-names';
import { AppLink } from '../link/app-link';
import { routerHref } from '../link/router-href';
import styles from './site-footer.module.css';

const cx = moduleClasses(styles);

/** The footer of every page but the landing page's own: Angular's `<app-site-footer>`. */
function Footer() {
  const { loggedIn } = useValue(session.snapshot);
  // The page the reader is on, so a bug report can say where it happened.
  const page = feedbackPage(useLocation().pathname);
  const from = page === '/feedback' ? undefined : page;
  return (
    <footer className={cx('site-footer')}>
      <div className={cx('site-footer-inner')}>
        <img src="/slapstat-logo.png" alt="SlapStat" className={cx('site-footer-logo')} />
        <span className={cx('site-footer-copy')}>
          © 2026 SlapStat · Top-Shelf Tools for Fantasy Hockey Managers.
        </span>
        <span className={cx('site-footer-links')}>
          <a href="mailto:info@slapstat.com">info@slapstat.com</a>
          <AppLink to="/privacy">Privacy</AppLink>
          <AppLink to="/terms">Terms</AppLink>
          {loggedIn && (
            <AppLink to={routerHref('/feedback', { query: { from } })}>Send Feedback</AppLink>
          )}
          {!loggedIn && (
            <>
              <AppLink to="/login">Sign In</AppLink>
              <AppLink to="/register">Get Started</AppLink>
            </>
          )}
        </span>
      </div>
    </footer>
  );
}

/** Angular's `<app-site-footer>` element, with the footer in it. */
export function SiteFooter() {
  return (
    <app-site-footer>
      <Footer />
    </app-site-footer>
  );
}
