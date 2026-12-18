import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../http/http-error';
import { WithQueryClient } from '../../../testing/with-query-client';
import type { AdminCalls, AdminPremiumCustomerResponse } from '../admin-calls';
import { AdminPremium } from './admin-premium';

// Angular's admin-premium.spec.ts, case for case.

const PAYING: AdminPremiumCustomerResponse = {
  userId: 'user-paying',
  email: 'payer@example.com',
  source: 'subscription',
  cancelAtPeriodEnd: false,
  provider: 'stripe',
  subscriptionStatus: 'active',
  currentPeriodEnd: '2026-10-01T00:00:00Z',
  premiumUntil: '2026-10-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
};

const GIVEN: AdminPremiumCustomerResponse = {
  userId: 'user-friend',
  email: 'friend@example.com',
  source: 'grant',
  cancelAtPeriodEnd: false,
  grantExpiresAt: '2026-11-09T00:00:00Z',
  premiumUntil: '2026-11-09T00:00:00Z',
  grantedBy: 'admin@example.com',
  grantReason: 'a friend',
  createdAt: '2026-02-01T00:00:00Z',
};

describe('AdminPremium', () => {
  const premiumCustomers = vi.fn<AdminCalls['premiumCustomers']>();
  const grantPremium = vi.fn<AdminCalls['grantPremium']>();
  const revokePremiumGrants = vi.fn<AdminCalls['revokePremiumGrants']>();
  const calls = { premiumCustomers, grantPremium, revokePremiumGrants } as unknown as AdminCalls;

  beforeEach(() => {
    premiumCustomers.mockReset().mockResolvedValue([PAYING, GIVEN]);
    grantPremium.mockReset().mockResolvedValue({
      userId: 'user-friend',
      email: 'friend@example.com',
      expiresAt: '2026-11-09T00:00:00Z',
      grantedBy: 'admin@example.com',
    });
    revokePremiumGrants.mockReset().mockResolvedValue(undefined);
  });

  /** The page as it opens, once the list has been read. */
  const renderLoaded = async () => {
    const view = render(
      <WithQueryClient>
        <AdminPremium calls={calls} />
      </WithQueryClient>,
    );
    await screen.findByRole('button', { name: 'Refresh' });
    await vi.waitFor(() => expect(screen.queryByText('Loading')).toBeNull());
    return view;
  };

  /** The Email field, which has no `for`: the label wraps it. */
  const emailField = () => screen.getByRole('textbox', { name: 'Email' });

  it('lists both kinds of member and says which is which', async () => {
    const { container } = await renderLoaded();
    const text = container.textContent;

    expect(text).toContain('payer@example.com');
    expect(text).toContain('Paid');
    expect(text).toContain('friend@example.com');
    expect(text).toContain('Given');
    expect(text).toContain('a friend');
  });

  it('says so plainly when nobody has Premium', async () => {
    premiumCustomers.mockResolvedValue([]);

    const { container } = await renderLoaded();

    expect(container.textContent).toContain('Nobody has Premium yet.');
  });

  it("names the failure rather than saying something went wrong when the list won't load", async () => {
    premiumCustomers.mockRejectedValue(new Error('down'));

    const { container } = await renderLoaded();

    expect(container.textContent).toContain("Couldn't load Premium members.");
  });

  /**
   * Only a given membership can be ended here. A paying member's row must not offer it: there is
   * nothing to take back, and pressing it would say nothing happened.
   */
  it('offers an end button only for a membership that was given', async () => {
    const { container } = await renderLoaded();

    expect(container.querySelectorAll('.premium-actions .btn')).toHaveLength(1);
  });

  it('ends a given membership', async () => {
    await renderLoaded();

    await userEvent.click(screen.getByRole('button', { name: 'End' }));

    expect(revokePremiumGrants).toHaveBeenCalledWith('user-friend');
  });

  it('sends the months asked for and confirms the date it runs to', async () => {
    const { container } = await renderLoaded();

    await userEvent.type(emailField(), 'friend@example.com');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Months' }), '2');
    await userEvent.type(screen.getByRole('textbox', { name: 'Note' }), 'a friend');
    await userEvent.click(screen.getByRole('button', { name: 'Give Premium' }));

    expect(grantPremium).toHaveBeenCalledWith({
      email: 'friend@example.com',
      months: 2,
      reason: 'a friend',
    });
    expect(container.textContent).toContain('friend@example.com has Premium until');
  });

  it('says an unknown email is unknown rather than blaming the request', async () => {
    grantPremium.mockRejectedValue(new HttpError(404, '/api/v1/admin/premium/grants', null));
    const { container } = await renderLoaded();

    await userEvent.type(emailField(), 'stranger@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Give Premium' }));

    expect(container.textContent).toContain('No account with that email.');
  });
});
