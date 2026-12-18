import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { HttpError } from '../../../http/http-error';
import { moduleClasses } from '../../../shared/class-names';
import { LoadingIndicator } from '../../../shared/loading-indicator/loading-indicator';
import { longDate } from '../../../shared/long-date';
import { adminCalls, type AdminCalls, type AdminPremiumCustomerResponse } from '../admin-calls';
import styles from './admin-premium.module.css';

const cx = moduleClasses(styles);

/** How long a grant can run, in the lengths worth offering. */
const MONTH_OPTIONS = [1, 2, 3, 6, 12] as const;

/**
 * Read afresh each time the page opens, and forgotten when it closes: Angular's component loaded
 * the list in `ngOnInit` and showed nothing it had read before.
 */
const CUSTOMERS_KEY = ['admin', 'premium-customers'] as const;

function givesPremium(customer: AdminPremiumCustomerResponse): boolean {
  return customer.source === 'grant' || customer.source === 'both';
}

function sourceLabel(customer: AdminPremiumCustomerResponse): string {
  switch (customer.source) {
    case 'grant':
      return 'Given';
    case 'both':
      return 'Paid and given';
    default:
      return 'Paid';
  }
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(new Date(value));
}

/**
 * Premium seen from the admin side, who has it and giving it to someone without a payment:
 * Angular's `<app-admin-premium>`.
 *
 * A given membership is stored apart from any subscription, so ending one here never touches
 * what a paying member is billed.
 */
export function AdminPremium({ calls = adminCalls }: { readonly calls?: AdminCalls }) {
  const list = useQuery({
    queryKey: CUSTOMERS_KEY,
    queryFn: () => calls.premiumCustomers(),
    gcTime: 0,
  });
  // As Angular's: the last list read stays through a failed reload (React Query keeps its data),
  // and a failure is not shown while a reload is under way (Angular cleared it as one started).
  const customers = list.data ?? [];
  const loading = list.isFetching;
  const loadError = list.isError && !list.isFetching ? "Couldn't load Premium members." : null;
  const loadCustomers = () => void list.refetch();

  const [email, setEmail] = useState('');
  const [months, setMonths] = useState<number>(2);
  const [reason, setReason] = useState('');
  const [granting, setGranting] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [grantMessage, setGrantMessage] = useState<string | null>(null);

  const [revokingUserId, setRevokingUserId] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  async function grant() {
    const address = email.trim();
    if (!address) {
      return;
    }
    const note = reason.trim();
    setGranting(true);
    setGrantError(null);
    setGrantMessage(null);
    try {
      const given = await calls.grantPremium({
        email: address,
        months,
        reason: note || undefined,
      });
      setGranting(false);
      setEmail('');
      setReason('');
      setGrantMessage(`${given.email} has Premium until ${formatDate(given.expiresAt)}.`);
      loadCustomers();
    } catch (error) {
      setGranting(false);
      setGrantError(
        error instanceof HttpError && error.status === 404
          ? 'No account with that email.'
          : "Couldn't give Premium. Nothing was changed.",
      );
    }
  }

  async function revoke(customer: AdminPremiumCustomerResponse) {
    setRevokingUserId(customer.userId);
    setRevokeError(null);
    setGrantMessage(null);
    try {
      await calls.revokePremiumGrants(customer.userId);
      setRevokingUserId(null);
      loadCustomers();
    } catch {
      setRevokingUserId(null);
      setRevokeError(`Couldn't end the Premium given to ${customer.email}.`);
    }
  }

  return (
    <app-admin-premium className={styles['host']}>
      <article className={cx('admin-card')}>
        <h2>Premium members</h2>
        <p className={cx('admin-card-desc')}>
          Paying subscribers, and accounts you have given Premium to.
        </p>

        {loadError && (
          <p className={cx('admin-error')} role="alert">
            {loadError}
          </p>
        )}
        {revokeError && (
          <p className={cx('admin-error')} role="alert">
            {revokeError}
          </p>
        )}

        {loading && customers.length === 0 && (
          <p className={cx('admin-card-desc')}>
            <LoadingIndicator variant="inline" label="Loading" />
          </p>
        )}
        {!loading && customers.length === 0 && (
          <p className={cx('admin-card-desc')}>Nobody has Premium yet.</p>
        )}
        {customers.length > 0 && (
          <div className={cx('premium-table-wrap')}>
            <table className={cx('premium-table')}>
              <thead>
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Source</th>
                  <th scope="col">Until</th>
                  <th scope="col">Note</th>
                  <th scope="col">
                    <span className={cx('sr-only')}>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.userId}>
                    <td>
                      <span className={cx('premium-email')}>{customer.email}</span>
                      {customer.username && (
                        <span className={cx('premium-username')}>{customer.username}</span>
                      )}
                    </td>
                    <td>
                      <span
                        className={cx(
                          'premium-source',
                          givesPremium(customer) && 'premium-source--given',
                        )}
                      >
                        {sourceLabel(customer)}
                      </span>
                    </td>
                    <td>{customer.premiumUntil ? longDate(customer.premiumUntil) : '–'}</td>
                    <td className={cx('premium-note')}>{customer.grantReason ?? ''}</td>
                    <td className={cx('premium-actions')}>
                      {givesPremium(customer) && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={revokingUserId === customer.userId}
                          onClick={() => void revoke(customer)}
                        >
                          {revokingUserId === customer.userId ? (
                            <LoadingIndicator variant="inline" label="Ending" />
                          ) : (
                            'End'
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className={cx('admin-actions')}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading}
            onClick={loadCustomers}
          >
            Refresh
          </button>
        </div>
      </article>

      <article className={cx('admin-card')}>
        <h2>Give Premium</h2>
        <p className={cx('admin-card-desc')}>
          Free Premium for an existing account. Nothing is billed; a paid subscription is untouched.
        </p>

        {grantError && (
          <p className={cx('admin-error')} role="alert">
            {grantError}
          </p>
        )}
        {grantMessage && (
          <p className={cx('admin-success')} role="status">
            {grantMessage}
          </p>
        )}

        <div className={cx('grant-form')}>
          <label className={cx('grant-field')}>
            <span className={cx('grant-label')}>Email</span>
            <input
              type="email"
              autoComplete="off"
              maxLength={255}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label className={cx('grant-field', 'grant-field--months')}>
            <span className={cx('grant-label')}>Months</span>
            <select value={months} onChange={(event) => setMonths(Number(event.target.value))}>
              {MONTH_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className={cx('grant-field')}>
            <span className={cx('grant-label')}>Note</span>
            <input
              type="text"
              autoComplete="off"
              maxLength={255}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
        </div>

        <div className={cx('admin-actions')}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={granting || !email.trim()}
            onClick={() => void grant()}
          >
            {granting ? <LoadingIndicator variant="inline" label="Giving" /> : 'Give Premium'}
          </button>
        </div>
      </article>
    </app-admin-premium>
  );
}
