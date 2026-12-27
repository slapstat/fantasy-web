import type { AnchorHTMLAttributes, MouseEvent, Ref } from 'react';
import { Link, useNavigate } from 'react-router';
import { isReactPage } from '../../../src/app/shared/route-owners';
import { beforeLeavingForAngular } from '../../coexistence/before-leaving';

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
 *
 * While a page on screen has work to finish before the tab leaves (the editor's waiting save,
 * `coexistence/before-leaving.ts`), a press on a link to Angular's page goes through the router
 * instead, to the catch-all (`routes/not-found/not-found.tsx`), which waits for that work and then loads the
 * page: Angular's `routerLink` to a page React serves waits the same way. A press that opens
 * another tab or window, or a download, is still the browser's.
 */
export function AppLink({ to, ...props }: AppLinkProps) {
  const navigate = useNavigate();
  const path = to.split(/[?#]/)[0];
  const onAngularClick = (event: MouseEvent<HTMLAnchorElement>) => {
    props.onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey ||
      (props.target !== undefined && props.target !== '_self') ||
      props.download !== undefined ||
      !beforeLeavingForAngular.hasWork()
    ) {
      return;
    }
    event.preventDefault();
    void navigate(to);
  };
  // `discover="none"`: React Router knows every route from the start (`routeDiscovery` is
  // "initial" without a server), so the attribute it would add to mark a link for discovery is
  // left off, and the link is Angular's `<a href>` exactly.
  return isReactPage(path) ? (
    <Link to={to} discover="none" {...props} />
  ) : (
    <a href={to} {...props} onClick={onAngularClick} />
  );
}
