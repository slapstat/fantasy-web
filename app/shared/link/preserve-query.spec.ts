import { describe, expect, it } from 'vitest';
import { withQueryOf } from './preserve-query';

describe('withQueryOf', () => {
  it('is the path alone for a page without a query', () => {
    expect(withQueryOf('/register', '')).toBe('/register');
    expect(withQueryOf('/register', '?')).toBe('/register');
  });

  it('carries a return URL across as Angular writes it', () => {
    expect(
      withQueryOf('/register', '?returnUrl=%2Fs%2Fabc%3Faction%3Dcopy&reason=shared-board'),
    ).toBe('/register?returnUrl=%2Fs%2Fabc%3Faction%3Dcopy&reason=shared-board');
  });

  // Angular's parser reads a plus as a space, and its serializer writes a space as %20.
  it('writes a space as %20, whether it came as a plus or as %20', () => {
    expect(withQueryOf('/login', '?x=a+b&y=a%20b')).toBe('/login?x=a%20b&y=a%20b');
  });

  it('keeps the characters Angular leaves unencoded in a query', () => {
    expect(withQueryOf('/login', '?at=a%40b&c=1%3A2%2C3%3B4%245')).toBe(
      '/login?at=a@b&c=1:2,3;4$5',
    );
  });

  it('keeps every value of a repeated key, gathered where the key first came', () => {
    expect(withQueryOf('/login', '?a=1&b=2&a=3')).toBe('/login?a=1&a=3&b=2');
  });

  it('gives a key without a value an empty one', () => {
    expect(withQueryOf('/login', '?flag')).toBe('/login?flag=');
  });

  // Each expected link is what Angular's `queryParamsHandling="preserve"` writes on the same query.
  it("keeps a key named after a method of Object's as any other key", () => {
    expect(withQueryOf('/forgot-password', '?constructor=x')).toBe(
      '/forgot-password?constructor=x',
    );
    expect(withQueryOf('/login', '?toString=1&hasOwnProperty=2')).toBe(
      '/login?toString=1&hasOwnProperty=2',
    );
    expect(withQueryOf('/login', '?a=1&constructor=x&a=2&constructor=y')).toBe(
      '/login?a=1&a=2&constructor=x&constructor=y',
    );
  });

  it('drops a key named __proto__, as Angular does', () => {
    expect(withQueryOf('/login', '?__proto__=x')).toBe('/login');
    expect(withQueryOf('/login', '?__proto__=x&a=1')).toBe('/login?a=1');
  });

  it('stops at an empty key, dropping the rest of the query', () => {
    expect(withQueryOf('/login', '?=x')).toBe('/login');
    expect(withQueryOf('/login', '?a=1&=x&b=2')).toBe('/login?a=1');
    expect(withQueryOf('/login', '?a?b=1')).toBe('/login?a=');
  });
});
