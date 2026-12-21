import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  carryHandBack,
  HAND_BACK_LIFETIME_MS,
} from '../../src/app/services/yahoo-connect-return-storage';
import { claimHandBack, resetReturnForTests, returnedTo } from './connect-return';

// Angular's yahoo-connect-return.service.spec.ts, "the page handed back", for the page React
// serves: Angular's landing page hands the page back and carries it over the page load
// (`carryHandBack`), and React's page asks `returnedTo`.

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
