import { render as renderElement } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PasswordRequirements } from './password-requirements';

// Ported from src/app/auth/password-requirements/password-requirements.spec.ts; the last scenario
// is new.

describe('PasswordRequirements', () => {
  const render = (password: string) => renderElement(<PasswordRequirements password={password} />);

  const metItems = (container: HTMLElement) =>
    [...container.querySelectorAll('.password-policy-item')].filter((item) =>
      item.classList.contains('met'),
    );

  it('marks every requirement met for a compliant password', () => {
    const { container } = render('Password1');

    expect(container.querySelectorAll('.password-policy-item')).toHaveLength(4);
    expect(metItems(container)).toHaveLength(4);
  });

  it('marks only the satisfied requirements for a weak password', () => {
    // "password" satisfies length and lowercase, but not uppercase or a number.
    const { container } = render('password');

    expect(metItems(container)).toHaveLength(2);
  });

  it('marks nothing met for an empty password', () => {
    const { container } = render('');

    expect(metItems(container)).toHaveLength(0);
  });

  it('announces the number of met requirements for screen readers', () => {
    const { container } = render('Password1');

    expect(container.textContent).toContain('4 of 4 requirements met');
  });

  it('says of each rule whether it is met, and ticks it', () => {
    const { container } = render('password');
    const items = [...container.querySelectorAll('.password-policy-item')];

    expect(items.map((item) => item.querySelector('.sr-only')?.textContent)).toEqual([
      '(done)',
      '(not yet)',
      '(done)',
      '(not yet)',
    ]);
    expect(
      items.map((item) => item.querySelector('svg')?.classList.contains('lucide-check')),
    ).toEqual([true, false, true, false]);
  });
});
