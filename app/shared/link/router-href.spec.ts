// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { routerHref, routerLinkPath, routerUrl } from './router-href';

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

// Each expected URL is what Angular's router hands a guard as `state.url` for the same address
// (DefaultUrlSerializer after Location's normalisation).
describe('routerUrl', () => {
  const at = (address: string) => new URL(address, 'http://localhost');

  it('is the path alone without a query or a fragment, its trailing slash dropped', () => {
    expect(routerUrl(at('/feedback'), '')).toBe('/feedback');
    expect(routerUrl(at('/feedback/'), '')).toBe('/feedback');
  });

  it('writes the query again as Angular does, so a space is %20 however it came', () => {
    expect(routerUrl(at('/projections?view=x&y=a%20b'), '#frag')).toBe(
      '/projections?view=x&y=a%20b#frag',
    );
    expect(routerUrl(at('/x?q=a+b&from=%2Fdrafts%2F1'), '')).toBe('/x?q=a%20b&from=%2Fdrafts%2F1');
    expect(routerUrl(at('/x?v=a@b:c$d,e;f'), '')).toBe('/x?v=a@b:c$d,e;f');
  });

  it("orders the keys as Angular's parameter object does", () => {
    expect(routerUrl(at('/x?a=1&b=2&a=3'), '')).toBe('/x?a=1&a=3&b=2');
    expect(routerUrl(at('/x?b=1&2=x'), '')).toBe('/x?2=x&b=1');
    expect(routerUrl(at('/x?flag'), '')).toBe('/x?flag=');
  });

  it('writes the fragment as encodeURI would, once decoded', () => {
    expect(routerUrl(at('/x'), '#a%20b')).toBe('/x#a%20b');
    expect(routerUrl(at('/x'), '#a b')).toBe('/x#a%20b');
  });
});

// Each expected href is what Angular's `[routerLink]="path"` writes for the same string.
describe('routerLinkPath', () => {
  it('keeps a plain path as it is', () => {
    expect(routerLinkPath('/draft')).toBe('/draft');
    expect(routerLinkPath('/')).toBe('/');
  });

  it('drops empty segments, so a path cannot name another host', () => {
    expect(routerLinkPath('//elsewhere.example')).toBe('/elsewhere.example');
    expect(routerLinkPath('/projections/')).toBe('/projections');
  });

  it('encodes each segment as Angular does', () => {
    expect(routerLinkPath('/a%20b')).toBe('/a%2520b');
    expect(routerLinkPath('/a/../b')).toBe('/a/b');
  });
});
