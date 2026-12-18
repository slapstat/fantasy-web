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

  it("adds each module's scoped name, for a component styled by several", () => {
    const shared = moduleClasses(
      { 'form-group': '_form-group_a1', 'auth-card': '_auth-card_a1' },
      { 'form-group': '_form-group_f1', 'feedback-card': '_feedback-card_f1' },
    );

    expect(shared('form-group')).toBe('form-group _form-group_a1 _form-group_f1');
    expect(shared('auth-card feedback-card')).toBe(
      'auth-card _auth-card_a1 feedback-card _feedback-card_f1',
    );
  });
});
