import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { MockBuilder, MockRender } from 'ng-mocks';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../services/auth.service';
import { AuthFormComponent } from './auth-form/auth-form';
import {
  confirmPasswordErrors,
  emailErrors,
  type FieldError,
  passwordErrors,
} from './auth-validation';
import { ForgotPasswordComponent } from './forgot-password/forgot-password';
import { ResetPasswordComponent } from './reset-password/reset-password';

/**
 * React's account forms validate with auth-validation.ts; Angular's with Signal Forms. Each value
 * here goes into the Angular components' own forms, and the plain functions have to answer the
 * same errors, kind, message and order alike.
 */
const EMAILS = [
  '',
  'nope',
  'a@b',
  'manager@example.com',
  'first.last+tag@sub.example.co.uk',
  ' manager@example.com',
  'a..b@example.com',
  'ä@example.com',
  `${'a'.repeat(65)}@example.com`,
  `x@${'y'.repeat(64)}.com`,
  `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`,
  `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(62)}`,
];

const PASSWORDS = [
  '',
  'short',
  'weakpass',
  'Password1',
  `P${'a'.repeat(70)}1`,
  `P${'a'.repeat(71)}1`,
  'a'.repeat(73),
];

const PAIRS: [confirmation: string, password: string][] = [
  ['', ''],
  ['', 'Password1'],
  ['Password1', 'Password1'],
  ['Different1', 'Password1'],
  ['password1', 'Password1'],
];

const plain = (errors: readonly { kind: string; message?: string }[]): FieldError[] =>
  errors.map(({ kind, message }) => ({ kind, message: message ?? '' }));

function renderAuthForm(enforcePasswordPolicy: boolean) {
  return MockRender(AuthFormComponent, {
    title: 'Create account',
    submitLabel: 'Create account',
    loadingLabel: 'Creating account',
    footerText: 'Already have an account?',
    footerLinkLabel: 'Sign in',
    footerLinkRoute: '/login',
    enforcePasswordPolicy,
    requireConfirmPassword: true,
    isLoading: false,
  }).point.componentInstance.authForm;
}

describe('the account forms validate as Signal Forms does', () => {
  describe('in the sign-in and sign-up form', () => {
    beforeEach(() => MockBuilder(AuthFormComponent));

    it.each(EMAILS)('the email %j', (value) => {
      const form = renderAuthForm(false);
      form.email().value.set(value);

      expect(emailErrors(value)).toEqual(plain(form.email().errors()));
    });

    it.each(PASSWORDS.flatMap((value) => [true, false].map((policy) => [value, policy] as const)))(
      'the password %j, with the policy enforced: %s',
      (value, policy) => {
        const form = renderAuthForm(policy);
        form.password().value.set(value);

        expect(passwordErrors(value, policy)).toEqual(plain(form.password().errors()));
      },
    );

    it.each(PAIRS)('the confirmation %j of %j', (confirmation, password) => {
      const form = renderAuthForm(true);
      form.password().value.set(password);
      form.confirmPassword().value.set(confirmation);

      expect(confirmPasswordErrors(confirmation, password)).toEqual(
        plain(form.confirmPassword().errors()),
      );
    });
  });

  describe('in the forgotten-password form', () => {
    beforeEach(() =>
      MockBuilder(ForgotPasswordComponent).provide({ provide: AuthService, useValue: {} }),
    );

    it.each(EMAILS)('the email %j', (value) => {
      const form = MockRender(ForgotPasswordComponent).point.componentInstance.forgotForm;
      form.email().value.set(value);

      expect(emailErrors(value)).toEqual(plain(form.email().errors()));
    });
  });

  describe('in the reset-password form', () => {
    beforeEach(() =>
      MockBuilder(ResetPasswordComponent)
        .provide({ provide: AuthService, useValue: {} })
        .provide({
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ token: 'reset-token' }) } },
        }),
    );

    const resetForm = () => MockRender(ResetPasswordComponent).point.componentInstance.resetForm;

    it.each(PASSWORDS)('the password %j', (value) => {
      const form = resetForm();
      form.password().value.set(value);

      expect(passwordErrors(value, true)).toEqual(plain(form.password().errors()));
    });

    it.each(PAIRS)('the confirmation %j of %j', (confirmation, password) => {
      const form = resetForm();
      form.password().value.set(password);
      form.confirmPassword().value.set(confirmation);

      expect(confirmPasswordErrors(confirmation, password)).toEqual(
        plain(form.confirmPassword().errors()),
      );
    });
  });
});
