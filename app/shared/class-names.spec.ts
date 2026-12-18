// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { moduleClasses } from './class-names';

describe('moduleClasses', () => {
  const cx = moduleClasses({ 'nav-menu': '_nav-menu_x1', active: '_active_x1' });

  it("adds the module's scoped name beside each name it defines", () => {
    expect(cx('nav-menu')).toBe('nav-menu _nav-menu_x1');
  });

  it('passes a global class through as it is', () => {
    expect(cx('btn btn-primary')).toBe('btn btn-primary');
  });

  it('leaves out a condition that is false', () => {
    expect(cx('nav-menu', false, null, undefined, '', 'active')).toBe(
      'nav-menu _nav-menu_x1 active _active_x1',
    );
  });

  it('writes a name once, as the test runner leaves names unscoped', () => {
    expect(moduleClasses({ toast: 'toast' })('toast', 'toast')).toBe('toast');
  });
});
