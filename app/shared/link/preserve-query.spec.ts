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
});
