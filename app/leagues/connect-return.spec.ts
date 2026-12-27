import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  carryHandBack,
  HAND_BACK_LIFETIME_MS,
} from '../../src/app/services/yahoo-connect-return-storage';
import {
  claimHandBack,
  forgetReturn,
  rememberReturn,
  resetReturnForTests,
  returnedTo,
  takeReturn,
} from './connect-return';

// Angular's yahoo-connect-return.service.spec.ts, case for case: the page a connect started from,
// which the landing page's guard takes, and then "the page handed back", which asks `returnedTo`.
// The second half is staged as Angular's landing page would hand it over, carried over a page load
// (`carryHandBack`).

describe('the page a connect started from', () => {
  beforeEach(() => resetReturnForTests());

  afterEach(() => {
    forgetReturn();
    sessionStorage.clear();
  });

  it('is handed back, path and query, once', () => {
    rememberReturn('/draft/new/standard?source=model');

    expect(takeReturn()).toBe('/draft/new/standard?source=model');
    expect(takeReturn()).toBeNull();
  });

  it('is nothing when no connect was started', () => {
    expect(takeReturn()).toBeNull();
  });

  /** The stored value becomes a navigation, so nothing that could leave the site survives. */
  it.each([
    ['a protocol-relative host', '//evil.example/projections'],
    ['a backslash browsers read as a slash', '/\\evil.example'],
    ['an absolute URL', 'https://evil.example/'],
    ['a scheme', 'javascript:alert(1)'],
    ['a relative path', 'projections'],
    ['a control character', '/\t/evil.example'],
    ['an oversized path', '/' + 'a'.repeat(2048)],
  ])('refuses %s', (_label, path) => {
    rememberReturn(path);

    expect(takeReturn()).toBeNull();
  });

  it('refuses a stored value it did not write itself', () => {
    sessionStorage.setItem('slapstat.yahoo-connect-return', '//evil.example');

    expect(takeReturn()).toBeNull();
  });

  it('does not let a refused path fall back to an older remembered one', () => {
    rememberReturn('/whos-hot');
    rememberReturn('//evil.example');

    expect(takeReturn()).toBeNull();
  });

  it('is gone once forgotten', () => {
    rememberReturn('/whos-hot');
    forgetReturn();

    expect(takeReturn()).toBeNull();
  });

  it('is told, once, that it is the one returned to', () => {
    rememberReturn('/whos-hot');
    takeReturn();

    expect(returnedTo('/home')).toBe(false);
    expect(returnedTo('/whos-hot')).toBe(true);
    expect(returnedTo('/whos-hot')).toBe(false);
  });
});

describe('the page handed back over the page load', () => {
  beforeEach(() => resetReturnForTests());

  afterEach(() => sessionStorage.clear());

  it('is told once that it is the one returned to', () => {
    carryHandBack('/whos-hot');

    expect(returnedTo('/whos-hot')).toBe(true);
    expect(returnedTo('/whos-hot')).toBe(false);
  });

  it('is not confused with another page, which leaves the hand-back for its own page', () => {
    carryHandBack('/whos-hot');

    expect(returnedTo('/home')).toBe(false);
    expect(returnedTo('/whos-hot')).toBe(true);
  });

  it('is never a page nothing was handed back for', () => {
    expect(returnedTo('/whos-hot')).toBe(false);
  });

  it('is not a refused path', () => {
    carryHandBack('//evil.example');

    expect(returnedTo('//evil.example')).toBe(false);
  });

  it('is read once: a reload of the page does not reopen anything', () => {
    carryHandBack('/whos-hot');
    expect(returnedTo('/whos-hot')).toBe(true);

    resetReturnForTests();

    expect(returnedTo('/whos-hot')).toBe(false);
  });

  it('is dropped when carried by a load that never finished', () => {
    carryHandBack('/whos-hot', Date.now() - HAND_BACK_LIFETIME_MS - 1);

    expect(returnedTo('/whos-hot')).toBe(false);
  });

  it('is held from the start of the page load, however long the page takes to ask', () => {
    carryHandBack('/whos-hot', Date.now() - HAND_BACK_LIFETIME_MS + 1_000);
    claimHandBack();
    sessionStorage.clear();

    expect(returnedTo('/whos-hot')).toBe(true);
  });
});
