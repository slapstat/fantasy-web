import { replace } from 'react-router';
import { moduleClasses } from '../../shared/class-names';
import { AppLink } from '../../shared/link/app-link';
import { leaveForAngular } from '../../coexistence/leave-for-angular';
import type { Route } from './+types/not-found';
import styles from './not-found.module.css';

const cx = moduleClasses(styles);

const DOCUMENT = '/index.html';

/**
 * Every address no other route matches. A page given back to Angular in route-owners.json is one
 * React's router still knows, or lands here: `leaveForAngular` hands it to the browser for nginx
 * to send there, and lets everything else through to the page below. A page asked for by its
 * document's name (`/index.html`) is that page, as Angular's `Location` reads the address.
 */
export function clientLoader({ request }: Route.ClientLoaderArgs) {
  const { pathname, search } = new URL(request.url);
  if (pathname.endsWith(DOCUMENT) && search === '') {
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw replace(pathname.slice(0, -DOCUMENT.length) || '/');
  }
  return leaveForAngular(request);
}

/** The page for an address that is not there: Angular's `NotFoundComponent`. */
export default function NotFound() {
  return (
    <app-not-found>
      <div className={cx('not-found')}>
        <h1 className={cx('not-found__title')}>Page not found</h1>
        <AppLink className={cx('not-found__home')} to="/">
          Go to the home page
        </AppLink>
      </div>
    </app-not-found>
  );
}
