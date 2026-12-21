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

  // Angular gathers the query into an object and asks `Object.hasOwn` whether a key came before,
  // so a key named after a method every object has is a key like any other.
  it("keeps a key named after a method of Object's as any other key", () => {
    expect(routerUrl(at('/home?constructor=x'), '')).toBe('/home?constructor=x');
    expect(routerUrl(at('/home?toString=1'), '')).toBe('/home?toString=1');
    expect(routerUrl(at('/home?hasOwnProperty=1'), '#f')).toBe('/home?hasOwnProperty=1#f');
    expect(routerUrl(at('/home?valueOf=1&isPrototypeOf=2&__defineGetter__=3'), '')).toBe(
      '/home?valueOf=1&isPrototypeOf=2&__defineGetter__=3',
    );
  });

  it('gathers the values of a repeated key named after a method of Object', () => {
    expect(routerUrl(at('/home?constructor=x&constructor=y'), '')).toBe(
      '/home?constructor=x&constructor=y',
    );
    expect(routerUrl(at('/home?a=1&constructor=x&a=2'), '')).toBe('/home?a=1&a=2&constructor=x');
  });

  // Angular's object takes a key named `__proto__` through the prototype setter, which ignores a
  // string, so the key never reaches the URL it writes.
  it('drops a key named __proto__, as Angular does', () => {
    expect(routerUrl(at('/home?__proto__=x'), '#f')).toBe('/home#f');
    expect(routerUrl(at('/home?__proto__'), '')).toBe('/home');
    expect(routerUrl(at('/home?a=1&__proto__=x&__proto__=y&b=2'), '')).toBe('/home?a=1&b=2');
    expect(routerUrl(at('/home?%5F%5Fproto%5F%5F=x'), '')).toBe('/home');
  });

  it("orders keys that read as integers first, as Angular's object does", () => {
    expect(routerUrl(at('/home?2=x&b=1&1=y&b=3'), '')).toBe('/home?1=y&2=x&b=1&b=3');
    expect(routerUrl(at('/home?b=1&01=c&1=d&-1=e'), '')).toBe('/home?1=d&b=1&01=c&-1=e');
  });

  it('skips an empty part between ampersands', () => {
    expect(routerUrl(at('/home?&a=1'), '')).toBe('/home?a=1');
    expect(routerUrl(at('/home?a&&b'), '')).toBe('/home?a=&b=');
    expect(routerUrl(at('/home?a=1&'), '')).toBe('/home?a=1');
  });

  // Angular's parser reads a key up to the first `=`, `?`, `&` or `#`, and stops where it finds no
  // key: what follows, the fragment included, is not in the URL it writes.
  it('stops at an empty key, dropping the rest of the query and the fragment', () => {
    expect(routerUrl(at('/home?=x'), '')).toBe('/home');
    expect(routerUrl(at('/home?='), '#frag')).toBe('/home');
    expect(routerUrl(at('/home?a=1&=x&b=2'), '#frag')).toBe('/home?a=1');
    expect(routerUrl(at('/home?a=1&=&b=2'), '')).toBe('/home?a=1');
  });

  it('ends a key at a question mark and stops there, though a value may hold one', () => {
    expect(routerUrl(at('/home?a?b=1'), '#frag')).toBe('/home?a=');
    expect(routerUrl(at('/home?a=1?b=2'), '')).toBe('/home?a=1%3Fb%3D2');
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
