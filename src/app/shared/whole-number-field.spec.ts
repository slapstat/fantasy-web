import { describe, expect, it } from 'vitest';
import { settleWholeField, typedWhole } from './whole-number-field';

const LEAGUE_SIZE = { min: 2, max: 30 };

describe('whole-number-field', () => {
  describe('typedWhole', () => {
    it('sets a whole number in range as it is typed', () => {
      expect(typedWhole('14', LEAGUE_SIZE)).toEqual(14);
      expect(typedWhole('2', LEAGUE_SIZE)).toEqual(2);
      expect(typedWhole('30', LEAGUE_SIZE)).toEqual(30);
    });

    it('sets nothing for a number past either end, which may be the start of one in range', () => {
      // The "1" of 14, and the "3" of 30 over a minimum of 4.
      expect(typedWhole('1', LEAGUE_SIZE)).toBeNull();
      expect(typedWhole('3', { min: 4, max: 30 })).toBeNull();
      expect(typedWhole('31', LEAGUE_SIZE)).toBeNull();
      expect(typedWhole('-1', { min: 0, max: 50 })).toBeNull();
    });

    it('sets nothing for a fraction, or for text that is no number yet', () => {
      expect(typedWhole('12.5', LEAGUE_SIZE)).toBeNull();
      expect(typedWhole('', LEAGUE_SIZE)).toBeNull();
      expect(typedWhole('-', { min: 0, max: 50 })).toBeNull();
    });

    it('sets 0 in a box that starts at 0', () => {
      expect(typedWhole('0', { min: 0, max: 3 })).toEqual(0);
    });
  });

  describe('settleWholeField', () => {
    function box(text: string): HTMLInputElement {
      const field = document.createElement('input');
      field.value = text;
      return field;
    }

    it('rounds a number left in the box and holds it to the range, in the box as well', () => {
      const below = box('1');
      expect(settleWholeField(below, LEAGUE_SIZE, 12)).toEqual(2);
      expect(below.value).toEqual('2');

      const above = box('45');
      expect(settleWholeField(above, LEAGUE_SIZE, 12)).toEqual(30);
      expect(above.value).toEqual('30');

      const fraction = box('12.5');
      expect(settleWholeField(fraction, LEAGUE_SIZE, 12)).toEqual(13);
      expect(fraction.value).toEqual('13');
    });

    it('settles a "-0" in a box from 0 on 0', () => {
      const field = box('-0');
      expect(Object.is(settleWholeField(field, { min: 0, max: 84 }, 5), 0)).toBe(true);
      expect(field.value).toEqual('0');
    });

    it('sets nothing for text that is no number, and shows what the box holds again', () => {
      const field = box('');
      expect(settleWholeField(field, LEAGUE_SIZE, 12)).toBeNull();
      expect(field.value).toEqual('12');
    });
  });
});
