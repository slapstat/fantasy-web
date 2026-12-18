import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { environment } from '../../src/environments/environment';
import { account, entitlements, features, session } from '../app-services';
import { planOf } from '../account/entitlement-store';
import { moduleClasses } from '../shared/class-names';
import { ConsentBanner } from '../shared/consent-banner/consent-banner';
import { LazyEnvironmentBanner } from '../shared/environment-banner/lazy-environment-banner';
import { Icon } from '../shared/icon/icon';
import { AppLink } from '../shared/link/app-link';
import { useLinkActive } from '../shared/link/link-active';
import { routerHref } from '../shared/link/router-href';
import { Menu, MenuItem, MenuLinkItem } from '../shared/menu/menu';
import { PlayerHeadshot } from '../shared/player-headshot/player-headshot';
import { SiteFooter } from '../shared/site-footer/site-footer';
import { Toast } from '../shared/toast/toast';
import { LazyUnverifiedBanner } from '../shared/unverified-banner/lazy-unverified-banner';
import { useValue } from '../store';
import styles from './shell.module.css';

const cx = moduleClasses(styles);

/**
 * What surrounds every React page: Angular's root component (`src/app/app.html`), element for
 * element. The staging banner, the header with its menus, the nudge to verify an address, the
 * page, the footer, the toasts and the cookie question. The `<app-root>` element is kept: the
 * e2e suites wait for it, and it is the column the page fills.
 */
export default function Shell() {
  // Angular's root component brings the account and its plan up from the first paint, rather
  // than from the first page that happens to ask; each follows the session from then on.
  useEffect(() => {
    account.follow();
    entitlements.follow();
  }, []);

  return (
    <app-root className={styles['host']}>
      <LazyEnvironmentBanner
        environmentName={environment.environmentName}
        version={environment.version}
      />
      <Header />
      <LazyUnverifiedBanner />
      <main className={cx('app-main')}>
        <router-outlet />
        <Outlet />
      </main>
      <SiteFooter />
      <Toast />
      <ConsentBanner />
    </app-root>
  );
}

/** The page's path, as the header reads it to mark the section it is in. */
function usePath(): string {
  return useLocation().pathname;
}

function Header() {
  const path = usePath();
  const { loggedIn, admin } = useValue(session.snapshot);
  const flags = useValue(features.snapshot).flags;
  const plan = planOf(useValue(entitlements.snapshot));
  const profile = useValue(account.snapshot);

  if (path === '/') {
    return null;
  }

  // The Draft menu covers the draft-source picker and the projections behind it, so it stays
  // highlighted anywhere under either: a trigger button gets no routerLinkActive. The power
  // rankings are read all season, so they are a header link of their own, not part of it.
  const isDraftSection = path.startsWith('/draft') || path.startsWith('/projections');
  // Everything behind the avatar: the profile. Premium is in the menu too, but it is also a
  // header link with its own highlight, so marking the avatar for it would light up two places.
  const isAccountSection = path === '/profile';
  // What the avatar falls back to when there is no picture: the first letter of the username, or
  // of the email while the account has not picked one.
  const email = account.email();
  const displayName = profile.username ?? email ?? '';
  // Whether the header offers the Premium page. Only where it could be acted on: a subscriber's
  // header says nothing about Premium, and their plan lives in the account menu. A signed-out
  // visitor is offered it too, since they have no entitlement to load and every other route to
  // the price sits behind a session or on the landing page.
  const showsPremiumLink = !loggedIn || plan === 'free';
  const navMenu = <NavMenuItems flags={flags} showsPremiumLink={showsPremiumLink} admin={admin} />;

  return (
    <header className={cx('app-header')}>
      <div className={cx('app-header-inner')}>
        <AppLink to="/" className={cx('app-logo')} aria-label="SlapStat home">
          <img src="/slapstat-logo.png" alt="SlapStat" />
        </AppLink>
        <nav className={cx('app-nav')}>
          {loggedIn ? (
            <>
              <Menu
                className={cx('nav-menu')}
                trigger={
                  <button type="button" className={cx('nav-burger')} aria-label="Menu">
                    <Icon name="menu" size={20} />
                  </button>
                }
              >
                {navMenu}
              </Menu>
              <NavLink to="/home">Home</NavLink>
              <Menu
                className={cx('nav-menu')}
                trigger={
                  <button type="button" className={cx('nav-trigger', isDraftSection && 'active')}>
                    Draft <Icon name="chevron-down" size={14} />
                  </button>
                }
              >
                {navMenu}
              </Menu>
              <NavLink to="/team-power-rankings">Power Rankings</NavLink>
              {environment.whosHotEnabled && <NavLink to="/whos-hot">Who's Hot</NavLink>}
              <NavLink to="/streamer-planner">Streamer Planner</NavLink>
              {flags.playerScout && <NavLink to="/player-scout">Player Scout</NavLink>}
              {flags.startBench && <NavLink to="/start-bench">Start/Bench</NavLink>}
              {flags.roleChanges && <NavLink to="/role-changes">Role Changes</NavLink>}
              {/* The one link in the header that sells something, and only to an account that has
                  not bought it. It used to be an "Account" link to the subscription page, beside an
                  avatar that also opened an account menu: two doors marked the same, one of them
                  leading to a page that told a free account it had no subscription. */}
              {showsPremiumLink && (
                <NavLink to="/premium" className="nav-premium">
                  Premium
                </NavLink>
              )}
              {admin && <NavLink to="/admin">Admin</NavLink>}
              <Menu
                className={cx('nav-menu account-menu')}
                trigger={
                  <button
                    type="button"
                    className={cx('nav-avatar', isAccountSection && 'active')}
                    aria-label="Account menu"
                  >
                    <PlayerHeadshot src={profile.avatarUrl ?? undefined} name={displayName} />
                  </button>
                }
              >
                <AccountMenuItems username={profile.username} email={email} plan={plan} />
              </Menu>
            </>
          ) : (
            <>
              {showsPremiumLink && (
                <NavLink to="/premium" className="nav-premium">
                  Premium
                </NavLink>
              )}
              <NavLink to="/login">Sign In</NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

/** A header link, `active` on its page and the pages under it (`routerLinkActive`). */
function NavLink({
  to,
  className,
  children,
}: {
  readonly to: string;
  readonly className?: string;
  readonly children: string;
}) {
  const active = useLinkActive(to);
  return (
    <AppLink to={to} className={cx(className, active && 'active') || undefined}>
      {children}
    </AppLink>
  );
}

/** An item of the header's menus, `active` and the current page on its page and those under it. */
function NavMenuLink({
  to,
  className,
  children,
}: {
  readonly to: string;
  readonly className: string;
  readonly children: string;
}) {
  const active = useLinkActive(to);
  return (
    <MenuLinkItem
      to={to}
      className={cx(className, active && 'active')}
      aria-current={active ? 'page' : undefined}
    >
      {children}
    </MenuLinkItem>
  );
}

/**
 * The nav, folded: what the burger opens where the header's links no longer fit, and what the
 * Draft trigger opens at any width, where only the items without `--collapsed` show.
 */
function NavMenuItems({
  flags,
  showsPremiumLink,
  admin,
}: {
  readonly flags: {
    draftAnalysis: boolean;
    playerScout: boolean;
    startBench: boolean;
    roleChanges: boolean;
  };
  readonly showsPremiumLink: boolean;
  readonly admin: boolean;
}) {
  return (
    <>
      <NavMenuLink to="/home" className="nav-menu-item nav-menu-item--collapsed">
        Home
      </NavMenuLink>
      <NavMenuLink to="/draft" className="nav-menu-item">
        Draft Mode
      </NavMenuLink>
      <NavMenuLink to="/team-power-rankings" className="nav-menu-item nav-menu-item--collapsed">
        Power Rankings
      </NavMenuLink>
      {flags.draftAnalysis && (
        <NavMenuLink to="/draft-analysis" className="nav-menu-item">
          Draft Analysis
        </NavMenuLink>
      )}
      <NavMenuLink to="/projections" className="nav-menu-item">
        My Projections
      </NavMenuLink>
      {environment.whosHotEnabled && (
        <NavMenuLink to="/whos-hot" className="nav-menu-item nav-menu-item--collapsed">
          Who's Hot
        </NavMenuLink>
      )}
      <NavMenuLink to="/streamer-planner" className="nav-menu-item nav-menu-item--collapsed">
        Streamer Planner
      </NavMenuLink>
      {flags.playerScout && (
        <NavMenuLink to="/player-scout" className="nav-menu-item nav-menu-item--collapsed">
          Player Scout
        </NavMenuLink>
      )}
      {flags.startBench && (
        <NavMenuLink to="/start-bench" className="nav-menu-item nav-menu-item--collapsed">
          Start/Bench
        </NavMenuLink>
      )}
      {flags.roleChanges && (
        <NavMenuLink to="/role-changes" className="nav-menu-item nav-menu-item--collapsed">
          Role Changes
        </NavMenuLink>
      )}
      {showsPremiumLink && (
        <NavMenuLink
          to="/premium"
          className="nav-menu-item nav-menu-item--collapsed nav-menu-item--premium"
        >
          Premium
        </NavMenuLink>
      )}
      {admin && (
        <NavMenuLink to="/admin" className="nav-menu-item nav-menu-item--collapsed">
          Admin
        </NavMenuLink>
      )}
    </>
  );
}

/** Who is signed in, their plan, and what the account offers. */
function AccountMenuItems({
  username,
  email,
  plan,
}: {
  readonly username: string | null;
  readonly email: string | null;
  readonly plan: 'premium' | 'free' | null;
}) {
  return (
    <>
      <div className={cx('account-menu-identity')}>
        {username ? (
          <span className={cx('account-menu-name')}>{username}</span>
        ) : (
          // Saying there is no name yet leaves the reader to find where one is set, so the line
          // that says it is also the way there: it lands on the field itself.
          <MenuLinkItem
            to={routerHref('/profile', { fragment: 'username' })}
            className={cx('account-menu-name account-menu-name--unset')}
          >
            Set a Username
          </MenuLinkItem>
        )}
        <span className={cx('account-menu-email')}>{email}</span>
        {/* The plan, under who holds it, and nothing until it is known. */}
        {plan === 'premium' && (
          <span className={cx('premium-badge account-menu-plan')}>Premium</span>
        )}
        {plan === 'free' && (
          <span className={cx('account-menu-plan account-menu-plan--free')}>Free plan</span>
        )}
      </div>
      <NavMenuLink to="/profile" className="nav-menu-item">
        Profile
      </NavMenuLink>
      {/* One Premium item, to the one page: it sells to an account that has not bought Premium
          and manages the subscription of one that has, so there is nothing here to choose
          between, and nothing to get wrong while the plan is still loading. */}
      <NavMenuLink to="/premium" className="nav-menu-item">
        Premium
      </NavMenuLink>
      <MenuItem
        className={cx('nav-menu-item nav-menu-item--signout')}
        onClick={() => session.logout()}
      >
        Sign Out
      </MenuItem>
    </>
  );
}
