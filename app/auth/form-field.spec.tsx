import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { showsInvalid, useField, useFormName } from './form-field';

/** A box and what its field holds, as a form draws them. */
function Box({ early }: { readonly early?: string }) {
  const field = useField();
  const invalid = showsInvalid(field, field.value ? [] : [{ kind: 'required', message: 'x' }]);
  return (
    <>
      <input aria-label="Box" defaultValue={early} {...field.input} />
      <output data-touched={field.touched} data-invalid={invalid}>
        {field.value}
      </output>
    </>
  );
}

const output = () => screen.getByRole('status');

describe('useField', () => {
  it('follows the typing, and is touched once the focus leaves', async () => {
    render(<Box />);

    await userEvent.type(screen.getByLabelText('Box'), 'abc');
    expect(output().textContent).toBe('abc');
    expect(output().dataset['touched']).toBe('false');

    await userEvent.tab();
    expect(output().dataset['touched']).toBe('true');
  });

  it('draws as invalid only once touched', async () => {
    render(<Box />);
    expect(output().dataset['invalid']).toBe('false');

    await userEvent.click(screen.getByLabelText('Box'));
    await userEvent.tab();

    expect(output().dataset['invalid']).toBe('true');
  });

  // Typed into the prerendered page before its scripts ran: the checks see what the box shows.
  it('takes text already in the box as the page takes over', () => {
    render(<Box early="typed early" />);

    expect(output().textContent).toBe('typed early');
  });
});

describe('useFormName', () => {
  function Names() {
    return (
      <>
        <span>{useFormName()}</span>
        <span>{useFormName()}</span>
      </>
    );
  }

  it('numbers each form as Signal Forms does, one after the other', () => {
    const { container } = render(<Names />);
    const [first, second] = [...container.querySelectorAll('span')].map((s) => s.textContent ?? '');

    expect(first).toMatch(/^ng\.form\d+$/);
    expect(Number(second.slice('ng.form'.length))).toBe(Number(first.slice('ng.form'.length)) + 1);
  });
});
