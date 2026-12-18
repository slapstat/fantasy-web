import type { AnchorHTMLAttributes, Ref } from 'react';
import { Link } from 'react-router';
import { isReactRoute } from '../../../src/app/shared/route-owners';

export interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  /** The address as `routerHref` writes it: a path of this site, with a query and a fragment. */
  readonly to: string;
  readonly ref?: Ref<HTMLAnchorElement>;
}

/**
 * A link to a page of this site, Angular's `routerLink` while two apps serve the pages: a page
 * React owns is a client navigation, as a `routerLink` to an Angular page was in Angular; a page
 * Angular owns is a plain link, a page load of its own for nginx to hand to Angular
 * (`route-owners.json`). Both render the same `<a href>`.
 */
export function AppLink({ to, ...props }: AppLinkProps) {
  const path = to.split(/[?#]/)[0];
  // `discover="none"`: React Router knows every route from the start (`routeDiscovery` is
  // "initial" without a server), so the attribute it would add to mark a link for discovery is
  // left off, and the link is Angular's `<a href>` exactly.
  return isReactRoute(path) ? (
    <Link to={to} discover="none" {...props} />
  ) : (
    <a href={to} {...props} />
  );
}
