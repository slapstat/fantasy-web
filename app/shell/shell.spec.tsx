import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../src/environments/environment';
import type { EntitlementSnapshot } from '../account/entitlement-store';
import { account, entitlements, features, session } from '../app-services';
import { NO_FEATURES } from '../features/features';
import { SIGNED_OUT } from '../session/session-store';
import { loadMenus } from '../shared/menu/menu';
import { renderAt } from '../testing/render-at';
import { signIn } from '../testing/session';
import Shell from './shell';

const FREE: EntitlementSnapshot = {
  premium: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  source: 'none',
  premiumUntil: null,
  loadState: 'loaded',
};

describe('Shell', () => {
  let logout: ReturnType<typeof vi.fn>;

  /** What each spec starts from: an admin signed in on a free plan, every BFF switch off. */
  beforeEach(() => {
    signIn({ admin: true });
    logout = vi.spyOn(session, 'logout').mockImplementation(() => undefined);
    // The stores' own loads are theirs to test; here they hold what each spec puts in them.
    vi.spyOn(account, 'follow').mockImplementation(() => undefined);
    vi.spyOn(entitlements, 'follow').mockImplementation(() => undefined);
    account.snapshot.set({ account: null, username: 'alex', avatarUrl: null });
    vi.spyOn(account, 'email').mockReturnValue('alex@example.com');
    entitlements.snapshot.set(FREE);
    features.snapshot.set({ settled: true, flags: NO_FEATURES });
  });

  afterEach(() => {
    account.snapshot.set({ account: null, username: null, avatarUrl: null });
    entitlements.snapshot.set({ ...FREE, loadState: 'idle' });
    features.snapshot.set({ settled: false, flags: NO_FEATURES });
  });

  const setFlags = (flags: Partial<typeof NO_FEATURES>) =>
    features.snapshot.set({ settled: true, flags: { ...NO_FEATURES, ...flags } });

  const render = (path = '/projections') => renderAt(<Shell />, path);

  // The menus' code arrives once a menu is drawn; the specs open them once it has.
  beforeEach(async () => {
    await loadMenus();
  });

  const openMenu = async (trigger: string) => {
    const button = document.querySelector<HTMLButtonElement>(trigger);
    if (!button) {
      throw new Error(`No ${trigger} to open`);
    }
    await userEvent.click(button);
    await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
    return [...document.querySelectorAll<HTMLElement>('[role="menu"] .nav-menu-item')];
  };
  const labels = (items: readonly HTMLElement[]) => items.map((item) => item.textContent.trim());
  const openNavMenu = async () => labels(await openMenu('.nav-burger'));
  const openAccountMenu = () => openMenu('.nav-avatar');
  const headerLinks = () =>
    [...document.querySelectorAll<HTMLElement>('.app-nav a')].map((link) =>
      link.textContent.trim(),
    );

  /**
   * The header's links do not fit beside the logo on a phone, so a menu button stands in for
   * them there. Nothing may be dropped on the way in: what the header can show at a width that
   * fits, the menu has to carry at one that doesn't.
   */
  it('carries every header link into the menu the burger opens', async () => {
    render();

    expect(await openNavMenu()).toEqual([
      'Home',
      'Draft Mode',
      'Power Rankings',
      'My Projections',
      "Who's Hot",
      'Streamer Planner',
      'Premium',
      'Admin',
    ]);
  });

  /**
   * The page it opens is the one way into a league drafted somewhere else, and a line on the
   * draft picker was the whole of how anyone reached it, which nobody looking for it in the
   * menu would ever find.
   */
  it('offers the power rankings', async () => {
    render();

    expect(await openNavMenu()).toContain('Power Rankings');
  });

  /**
   * The page reads a league all season, not just after its draft, so it sits in the header
   * beside the in-season tools; the menu carries it only where the header links collapse.
   */
  it('links the power rankings from the header rather than the Draft menu', async () => {
    render();

    const item = (await openMenu('.nav-burger')).find(
      (menuItem) => menuItem.textContent.trim() === 'Power Rankings',
    );

    expect(headerLinks()).toContain('Power Rankings');
    expect(item?.classList).toContain('nav-menu-item--collapsed');
  });

  /** Role Changes is a BFF switch: linked in the header and the burger only where it is on. */
  it('links Role Changes only where the environment serves it', async () => {
    render();

    expect(await openNavMenu()).not.toContain('Role Changes');
  });

  it('offers Role Changes where the environment serves it', async () => {
    setFlags({ roleChanges: true });
    const { container } = render();

    expect(container.textContent).toContain('Role Changes');
    expect(await openNavMenu()).toContain('Role Changes');
  });

  it('offers Draft Analysis where the environment serves it', async () => {
    setFlags({ draftAnalysis: true });
    render();

    expect(await openNavMenu()).toContain('Draft Analysis');
  });

  it('offers Player Scout from the header and the burger where the BFF serves it', async () => {
    setFlags({ playerScout: true });
    render();

    expect(headerLinks()).toContain('Player Scout');
    expect(await openNavMenu()).toContain('Player Scout');
  });

  it('offers Start/Bench from the header and the burger where the BFF serves it', async () => {
    setFlags({ startBench: true });
    render();

    expect(headerLinks()).toContain('Start/Bench');
    expect(await openNavMenu()).toContain('Start/Bench');
  });

  it.each(['Draft Analysis', 'Player Scout', 'Start/Bench'])(
    'drops %s where the BFF does not serve it',
    async (label) => {
      render();

      expect(await openNavMenu()).not.toContain(label);
    },
  );

  it('leaves out the links the header itself leaves out', async () => {
    signIn({ admin: false });
    render();

    const items = await openNavMenu();

    expect(items).not.toContain('Admin');
    expect(items).toContain("Who's Hot");
  });

  /**
   * The page is a build-flag feature, and a link into a page the router will bounce is worse
   * than no link, so the nav has to drop it wherever it appears.
   */
  it("drops the Who's hot link when the page is switched off", async () => {
    const original = environment.whosHotEnabled;
    environment.whosHotEnabled = false;
    try {
      const { container } = render();

      expect(container.textContent).not.toContain("Who's Hot");
      expect(await openNavMenu()).not.toContain("Who's Hot");
    } finally {
      environment.whosHotEnabled = original;
    }
  });

  /**
   * The account lives behind the avatar at the right edge, at every width: the links fold into
   * the burger on a phone, but who you are and how you leave have to stay a tap away.
   */
  it('offers the profile and signing out from the account menu', async () => {
    render();

    expect(labels(await openAccountMenu())).toEqual(['Profile', 'Premium', 'Sign Out']);
  });

  it('says who is signed in at the top of the account menu', async () => {
    render();
    await openAccountMenu();

    const identity = document.querySelector('.account-menu-identity')?.textContent ?? '';

    expect(identity).toContain('alex');
    expect(identity).toContain('alex@example.com');
  });

  /**
   * An account without a name should not just be told it has none: the line that says so is the
   * link to the field that fixes it, so nobody has to go looking for it under Profile.
   */
  it('links to the username field when the account has not picked a name yet', async () => {
    account.snapshot.set({ account: null, username: null, avatarUrl: null });
    render();
    await openAccountMenu();

    const link = document.querySelector('a.account-menu-name');

    expect(link?.textContent.trim()).toEqual('Set a Username');
    expect(link?.getAttribute('href')).toEqual('/profile#username');
  });

  /**
   * The nav has to say what the account has and offer the way to the rest: the plan under the
   * name, one Premium item in the account menu, and a header link to the Premium page for an
   * account that could use it. Each in one place, and never a "Free plan" or an offer to buy said
   * of a subscriber.
   */
  describe('the plan in the nav', () => {
    it('offers a free account the Premium page from the header and the burger', async () => {
      render();

      const link = document.querySelector('.app-nav a.nav-premium');
      expect(link?.textContent.trim()).toEqual('Premium');
      expect(link?.getAttribute('href')).toEqual('/premium');
      expect(await openNavMenu()).toContain('Premium');
    });

    // A signed-out visitor never loads an entitlement, so the plan cannot say whether they
    // would benefit. They are the likeliest buyer, and away from the landing page the header is
    // the only navigation they have, so they are offered the price outright.
    it('offers a signed-out visitor the Premium page from the header', () => {
      session.snapshot.set(SIGNED_OUT);
      entitlements.snapshot.set({ ...FREE, loadState: 'idle' });
      render();

      const link = document.querySelector('.app-nav a.nav-premium');
      expect(link?.textContent.trim()).toEqual('Premium');
      expect(link?.getAttribute('href')).toEqual('/premium');
    });

    it('states the free plan and leads to Premium from the account menu', async () => {
      render();

      const items = await openAccountMenu();
      const subscription = items.find((item) => item.textContent.trim() === 'Premium');
      expect(subscription?.getAttribute('href')).toEqual('/premium');
      expect(document.querySelector('.account-menu-plan')?.textContent.trim()).toEqual('Free plan');
    });

    it('sells nothing to a subscriber, and leads them to their subscription instead', async () => {
      entitlements.snapshot.set({ ...FREE, premium: true, status: 'active' });
      render();

      expect(document.querySelector('.app-nav a.nav-premium')).toBeNull();
      const items = await openAccountMenu();
      expect(labels(items)).toEqual(['Profile', 'Premium', 'Sign Out']);
      expect(
        items.find((item) => item.textContent.trim() === 'Premium')?.getAttribute('href'),
      ).toEqual('/premium');
      expect(document.querySelector('.account-menu-plan')?.textContent.trim()).toEqual('Premium');
    });

    // The entitlement is a live read and says non-premium until it lands. Acting on that early
    // would sell Premium to a subscriber for the length of a request.
    it('says nothing about the plan until the entitlement is known', async () => {
      entitlements.snapshot.set({ ...FREE, loadState: 'loading' });
      render();

      expect(document.querySelector('.app-nav a.nav-premium')).toBeNull();
      expect(labels(await openAccountMenu())).toContain('Premium');
      expect(document.querySelector('.account-menu-plan')).toBeNull();
    });
  });

  it('signs out from the account menu', async () => {
    render();
    const signOut = (await openAccountMenu()).find(
      (item) => item.textContent.trim() === 'Sign Out',
    );

    await userEvent.click(signOut as HTMLElement);

    expect(logout).toHaveBeenCalledOnce();
  });

  it('draws the first letter of the username while there is no picture', () => {
    render();

    const avatar = document.querySelector('.nav-avatar') as HTMLElement;

    expect(avatar.querySelector('img')).toBeNull();
    expect(avatar.textContent.trim()).toEqual('A');
  });

  it('falls back to the email for an account without a username', () => {
    account.snapshot.set({ account: null, username: null, avatarUrl: null });
    vi.mocked(account.email).mockReturnValue('zoe@example.com');
    render();

    expect(document.querySelector('.nav-avatar')?.textContent.trim()).toEqual('Z');
  });

  it('draws the picture once the account has one', () => {
    account.snapshot.set({
      account: null,
      username: 'alex',
      avatarUrl: 'blob:http://localhost/avatar',
    });
    render();

    const image = document.querySelector('.nav-avatar img');

    expect(image?.getAttribute('src')).toEqual('blob:http://localhost/avatar');
  });

  it('offers no menu at all to a signed-out visitor', () => {
    session.snapshot.set(SIGNED_OUT);
    render();

    expect(document.querySelector('.nav-burger')).toBeNull();
    expect(document.querySelector('.nav-avatar')).toBeNull();
  });

  // What the shell adds beyond Angular's spec: the parts a React page now depends on.

  it("brings the account and its plan up as it starts, as Angular's root component does", () => {
    render();

    expect(account.follow).toHaveBeenCalled();
    expect(entitlements.follow).toHaveBeenCalled();
  });

  it('marks the header link of the page shown, and the Draft trigger anywhere under it', () => {
    setFlags({ playerScout: true });
    render('/projections/12');

    expect(document.querySelector('.nav-trigger')?.classList).toContain('active');
    expect(
      [...document.querySelectorAll('.app-nav a.active')].map((link) => link.textContent.trim()),
    ).toEqual([]);
  });

  it('marks the avatar on the profile page, and the current item of a menu as the page', async () => {
    render('/profile');

    expect(document.querySelector('.nav-avatar')?.classList).toContain('active');
    const profile = (await openAccountMenu()).find((item) => item.textContent.trim() === 'Profile');
    expect(profile?.classList).toContain('active');
    expect(profile?.getAttribute('aria-current')).toBe('page');
  });

  it('draws no header on the landing page, as Angular does on its own', () => {
    render('/');

    expect(document.querySelector('.app-header')).toBeNull();
    expect(document.querySelector('.site-footer')).not.toBeNull();
  });
});
