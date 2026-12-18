import { PASSWORD_REQUIREMENTS } from '../../../src/app/auth/password-policy';
import { moduleClasses } from '../../shared/class-names';
import { Icon } from '../../shared/icon/icon';
import styles from './password-requirements.module.css';

const cx = moduleClasses(styles);

/**
 * The password rules under a new password, each ticked as it is met: Angular's
 * `<app-password-requirements>`. The count is announced politely as it changes, and each rule
 * says "(done)" or "(not yet)" to a screen reader, since the tick alone is a picture.
 */
export function PasswordRequirements({ password }: { readonly password: string }) {
  const requirements = PASSWORD_REQUIREMENTS.map((requirement) => ({
    key: requirement.key,
    label: requirement.label,
    met: requirement.isMet(password),
  }));
  const metCount = requirements.filter((requirement) => requirement.met).length;
  return (
    <app-password-requirements>
      <div className={cx('password-policy')}>
        <p id="password-policy-heading" className={cx('password-policy-heading')}>
          Password requirements:
        </p>
        <ul className={cx('password-policy-list')} aria-labelledby="password-policy-heading">
          {requirements.map((requirement) => (
            <li
              key={requirement.key}
              className={cx('password-policy-item', requirement.met && 'met')}
            >
              <span className={cx('password-policy-icon')} aria-hidden="true">
                <Icon name={requirement.met ? 'check' : 'circle'} size={14} />
              </span>
              <span>{requirement.label}</span>
              <span className={cx('sr-only')}>{requirement.met ? '(done)' : '(not yet)'}</span>
            </li>
          ))}
        </ul>
        <p className={cx('sr-only')} role="status" aria-live="polite">
          {`${metCount} of ${requirements.length} requirements met`}
        </p>
      </div>
    </app-password-requirements>
  );
}
