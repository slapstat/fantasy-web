import { type InputHTMLAttributes, useLayoutEffect } from 'react';
import { useBoundValue } from '../bound-value';

export interface CookieFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'style'
> {
  /**
   * What the field holds, written into it only when this changes (Angular's `[value]`), so what
   * is typed in between stays as typed.
   */
  readonly value?: string | null;
}

/**
 * A field that takes a pasted cookie (ESPN's `espn_s2` and `SWID`): Angular's
 * `<input appCookieField>`, whose comment says why it is masked text and never a password field.
 * A password manager reads any `type="password"` input as a login form and filled the SlapStat
 * sign-in into the ESPN form; with no password field there is no login for it to find. The dots
 * are `-webkit-text-security`, and the `data-*` attributes are the opt-outs the third-party
 * managers read. Only `app/auth/` may have a password field (`check-password-fields.sh`).
 *
 * The mask is written as Angular's host writes it, as the `style` attribute itself: React's
 * `style` prop sets the property, which a browser without `-webkit-text-security` (jsdom among
 * them) drops, where the attribute keeps it whatever the browser makes of it.
 */
export function CookieField({ value, ...field }: Readonly<CookieFieldProps>) {
  const input = useBoundValue<HTMLInputElement>(value);
  useLayoutEffect(() => {
    input.current?.setAttribute('style', '-webkit-text-security: disc');
  }, [input]);
  return (
    <input
      {...field}
      ref={input}
      type="text"
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck="false"
      data-1p-ignore=""
      data-lpignore="true"
      data-bwignore=""
      data-form-type="other"
    />
  );
}
