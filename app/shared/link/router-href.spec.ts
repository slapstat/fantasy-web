// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { routerHref } from './router-href';

// Each expected href is what Angular's routerLink writes for the same path, queryParams and
// fragment (DefaultUrlSerializer).
describe('routerHref', () => {
  it('is the path alone without a query or a fragment', () => {
    expect(routerHref('/feedback')).toBe('/feedback');
  });

  it('leaves out a query value that is null or undefined, as Angular does', () => {
    expect(routerHref('/feedback', { query: { from: undefined } })).toBe('/feedback');
    expect(routerHref('/feedback', { query: { from: null, page: 2 } })).toBe('/feedback?page=2');
  });

  it("encodes the query as Angular's serializer does, leaving @ : $ , ; as they are", () => {
    expect(routerHref('/feedback', { query: { from: '/drafts/12', q: 'a b&c=d' } })).toBe(
      '/feedback?from=%2Fdrafts%2F12&q=a%20b%26c%3Dd',
    );
    expect(routerHref('/x', { query: { v: 'a@b:c$d,e;f' } })).toBe('/x?v=a@b:c$d,e;f');
  });

  it('adds the fragment after the query', () => {
    expect(routerHref('/profile', { fragment: 'username' })).toBe('/profile#username');
    expect(routerHref('/terms', { query: { from: 'x' }, fragment: 'refunds' })).toBe(
      '/terms?from=x#refunds',
    );
  });
});
