// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isLinkActive } from './link-active';

// Angular's routerLinkActive with its default options: the link's path is the current one or a
// part of it from the start, compared segment by segment, query and fragment not looked at.
describe('isLinkActive', () => {
  it('marks a link to the page shown', () => {
    expect(isLinkActive('/privacy', '/privacy')).toBe(true);
  });

  it('marks a link to a page the one shown sits under', () => {
    expect(isLinkActive('/projections', '/projections/12')).toBe(true);
    expect(isLinkActive('/draft', '/draft/new/preset/x')).toBe(true);
  });

  it('compares whole segments, not the start of the text', () => {
    expect(isLinkActive('/draft', '/draft-analysis')).toBe(false);
    expect(isLinkActive('/projections/12', '/projections')).toBe(false);
  });

  it('looks at neither the query nor the fragment', () => {
    expect(isLinkActive('/premium?x=1', '/premium')).toBe(true);
    expect(isLinkActive('/profile#username', '/profile')).toBe(true);
  });

  it('reads a trailing slash and an encoded segment as the router does', () => {
    expect(isLinkActive('/terms', '/terms/')).toBe(true);
    expect(isLinkActive('/s/a b', '/s/a%20b')).toBe(true);
  });

  it('reads a link to "/" as active on every page, as the router does without an exact match', () => {
    expect(isLinkActive('/', '/privacy')).toBe(true);
  });
});
