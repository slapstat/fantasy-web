import { PASSWORD_MAX_LENGTH, unmetPasswordRequirements } from './password-policy';

/**
 * The account forms' field rules as plain functions, for React's forms (app/auth/), which use no
 * form library: each answers the errors Angular's Signal Forms schema gives the same value, in the
 * same order, with the same kinds and messages (`auth-form.ts`, `forgot-password.ts`,
 * `reset-password.ts`). `auth-validation.spec.ts` holds the two together on the components
 * themselves. Free of any framework, so both apps can read it.
 */

/** One broken rule: Signal Forms' `kind`, and the sentence the field shows for it. */
export interface FieldError {
  readonly kind: string;
  readonly message: string;
}

/** The longest address the forms take, as the BFF's `@Size` caps it. */
export const EMAIL_MAX_LENGTH = 254;

/** A run of the characters the part of an address before the `@` may hold. */
const LOCAL_ATOM = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+";
/** One label of a domain: letters, digits and inner hyphens, 63 at most. */
const DOMAIN_LABEL = '[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?';

/**
 * Signal Forms' `email()` pattern, Angular's `EMAIL_REGEXP` (the WHATWG one with the RFC's
 * length limits: 254 in all, 64 before the `@`), put together from its two parts.
 */
const EMAIL_PATTERN = new RegExp(
  `^(?=.{1,254}$)(?=.{1,64}@)${LOCAL_ATOM}(?:\\.${LOCAL_ATOM})*@${DOMAIN_LABEL}(?:\\.${DOMAIN_LABEL})*$`,
);

/** `required`, `email` and `maxLength(254)`: the last two say nothing of an empty field. */
export function emailErrors(email: string): FieldError[] {
  if (email === '') {
    return [{ kind: 'required', message: 'Email is required.' }];
  }
  const errors: FieldError[] = [];
  if (!EMAIL_PATTERN.test(email)) {
    errors.push({ kind: 'email', message: 'Enter a valid email address.' });
  }
  if (email.length > EMAIL_MAX_LENGTH) {
    errors.push({ kind: 'maxLength', message: 'Email is too long.' });
  }
  return errors;
}

/**
 * `required`, `maxLength(72)` and, where the form enforces the policy, `weakPassword`, which the
 * forms count as an error but never print: the checklist under the field says it instead.
 */
export function passwordErrors(password: string, enforcePolicy: boolean): FieldError[] {
  const errors: FieldError[] = [];
  if (password === '') {
    errors.push({ kind: 'required', message: 'Password is required.' });
  } else if (password.length > PASSWORD_MAX_LENGTH) {
    errors.push({ kind: 'maxLength', message: 'Password must be at most 72 characters.' });
  }
  if (enforcePolicy && unmetPasswordRequirements(password).length > 0) {
    errors.push({ kind: 'weakPassword', message: 'Password does not meet the requirements.' });
  }
  return errors;
}

/** The second password, which has to be there and to match the first. */
export function confirmPasswordErrors(confirmation: string, password: string): FieldError[] {
  if (confirmation.length === 0) {
    return [{ kind: 'required', message: 'Please confirm your password.' }];
  }
  if (confirmation !== password) {
    return [{ kind: 'passwordMismatch', message: 'Passwords do not match.' }];
  }
  return [];
}

/** The errors a field prints: all of them but the one the checklist shows. */
export function shownErrors(errors: readonly FieldError[]): FieldError[] {
  return errors.filter((error) => error.kind !== 'weakPassword');
}
