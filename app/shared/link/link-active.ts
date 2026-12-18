import { useLocation } from 'react-router';

/** A path's segments as Angular's router compares them: decoded, without matrix parameters. */
function segmentsOf(path: string): string[] {
  return path
    .split(/[?#]/)[0]
    .split('/')
    .filter((segment) => segment !== '')
    .map((segment) => {
      const bare = segment.split(';')[0];
      try {
        return decodeURIComponent(bare);
      } catch {
        return bare;
      }
    });
}

/**
 * Whether a link to `link` marks itself as the current page on `current`, as Angular's
 * `routerLinkActive` decides by default: the link's path is the current path or a part of it
 * from the start (`/projections` is active on `/projections/12`), and its query and fragment are
 * not looked at.
 */
export function isLinkActive(link: string, current: string): boolean {
  const linkSegments = segmentsOf(link);
  const currentSegments = segmentsOf(current);
  return (
    linkSegments.length <= currentSegments.length &&
    linkSegments.every((segment, index) => segment === currentSegments[index])
  );
}

/** `routerLinkActive` for a link to `link`, on the page being shown. */
export function useLinkActive(link: string): boolean {
  return isLinkActive(link, useLocation().pathname);
}
