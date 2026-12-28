import { Check, Circle } from 'lucide-react';
import { PASSWORD_REQUIREMENTS } from '../../../src/app/auth/password-policy';

/**
 * The password rules under a new password, each ticked as it is met. The count is announced
 * politely as it changes, and each rule says "(done)" or "(not yet)" to a screen reader, since the
 * tick alone is a picture.
 */
export function PasswordRequirements({ password }: { readonly password: string }) {
  const requirements = PASSWORD_REQUIREMENTS.map((requirement) => ({
    key: requirement.key,
    label: requirement.label,
    met: requirement.isMet(password),
  }));
  const metCount = requirements.filter((requirement) => requirement.met).length;
  return (
    <div className="flex flex-col gap-1 text-xs text-muted-foreground">
      <p id="password-policy-heading" className="font-semibold">
        Password requirements:
      </p>
      <ul className="flex flex-col gap-1" aria-labelledby="password-policy-heading">
        {requirements.map(({ key, label, met }) => (
          <li
            key={key}
            className={met ? 'flex items-center gap-2 text-success' : 'flex items-center gap-2'}
          >
            {met ? (
              <Check aria-hidden="true" className="size-3.5 shrink-0" />
            ) : (
              <Circle aria-hidden="true" className="size-3.5 shrink-0" />
            )}
            <span>{label}</span>
            <span className="sr-only">{met ? '(done)' : '(not yet)'}</span>
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status" aria-live="polite">
        {`${metCount} of ${requirements.length} requirements met`}
      </p>
    </div>
  );
}
