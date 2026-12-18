import { type ChangeEvent, useCallback, useState } from 'react';
import type { FieldError } from '../../src/app/auth/auth-validation';

/**
 * A field of one of the account forms, which use no form library: its value, and whether it has
 * been touched. Signal Forms' rule for when an error shows is kept: a field is touched when the
 * focus leaves it, and every field is touched when the form is sent, valid or not. Its errors
 * show from then on, and change as it is typed into.
 *
 * The box itself is left uncontrolled (`{...field.input}`: no `value` prop). A controlled input
 * has React copy every keystroke into its `value` attribute, a typed password included, where
 * Signal Forms only ever sets the property; here the value is read from each change instead.
 */
export interface Field {
  readonly value: string;
  readonly touched: boolean;
  /** Marks it touched: on blur, and on every field when the form is sent. */
  readonly touch: () => void;
  /** What the `<input>` takes: the change and blur that keep the two above. */
  readonly input: {
    readonly ref: (input: HTMLInputElement | null) => void;
    readonly onChange: (event: ChangeEvent<HTMLInputElement>) => void;
    readonly onBlur: () => void;
  };
}

export function useField(): Field {
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const touch = useCallback(() => setTouched(true), []);
  // Text already in the box as the page takes over (typed into the prerendered page before its
  // scripts ran) is the field's value, rather than a value it shows and the checks never see.
  const ref = useCallback((input: HTMLInputElement | null) => {
    if (input?.value) {
      setValue(input.value);
    }
  }, []);
  const onChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => setValue(event.target.value),
    [],
  );
  return { value, touched, touch, input: { ref, onChange, onBlur: touch } };
}

/** Whether the field draws as invalid: a broken rule, the hidden ones included, once touched. */
export function showsInvalid(field: Field, errors: readonly FieldError[]): boolean {
  return field.touched && errors.length > 0;
}

let nextFormId = 0;

/**
 * The `name` Signal Forms gives each field of a form (`ng.form0.email`): Angular's app id, the
 * form's number in this document, counted from 0 as forms are made, then the field's key. A
 * password manager reads a field's name, so React's forms keep Angular's, counted the same way.
 * (Strict mode, in development only, makes each form twice and so counts from 1.)
 */
export function useFormName(): string {
  const [name] = useState(() => `ng.form${nextFormId++}`);
  return name;
}
