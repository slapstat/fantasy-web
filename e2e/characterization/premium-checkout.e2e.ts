import { FIXED_NOW } from '../mock-bff/clock.ts';
import type { Persona } from '../mock-bff/personas.ts';
import { expect, MOCK_URL, requestsOf, test } from '../support/mock.ts';

/**
 * Back from Stripe's checkout on `/premium?checkout=success`. The page re-reads the plan every
 * 2 s until it says Premium, and gives up after 30 s (`CONFIRMATION_POLL_MS`,
 * `CONFIRMATION_TIMEOUT_MS`). The clock is installed, not fixed, so the test moves it on.
 */
test.use({ signedInAs: 'user', fixedClock: false });

async function entitlementReads(who: Persona | null): Promise<number> {
  return (await requestsOf(who!)).filter((r) => r.path === '/api/v1/billing/entitlements').length;
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: FIXED_NOW });
});

test('the plan is read again every 2 s until the webhook has made the account Premium', async ({
  page,
  who,
}) => {
  await page.goto('/premium?checkout=success');
  await expect(
    page.getByText('Your payment went through. Confirmation usually takes'),
  ).toBeVisible();
  // Read twice on arrival: once as the session starts (EntitlementService), once by the page.
  // The notice shows without waiting for either read, so the count is waited for, not read once.
  const first = 2;
  await expect.poll(() => entitlementReads(who)).toBe(first);

  await page.clock.runFor(2_000);
  await expect.poll(() => entitlementReads(who)).toBe(first + 1);
  await page.clock.runFor(2_000);
  await expect.poll(() => entitlementReads(who)).toBe(first + 2);

  // The webhook lands: the next read says Premium and the wait ends.
  await fetch(`${MOCK_URL}/__mock/premium?sub=${encodeURIComponent(who!.sub)}`, { method: 'POST' });
  await page.clock.runFor(2_000);
  await expect(page.getByRole('heading', { name: 'Welcome to Premium' })).toBeVisible();
  const settled = await entitlementReads(who);
  await page.clock.runFor(10_000);
  expect(await entitlementReads(who)).toBe(settled);
  // The query stays in the address.
  await expect(page).toHaveURL('/premium?checkout=success');
});

test('after 30 s without Premium the page stops reading and says so', async ({ page, who }) => {
  await page.goto('/premium?checkout=success');
  await expect(
    page.getByText('Your payment went through. Confirmation usually takes'),
  ).toBeVisible();
  // The two reads on arrival, waited for as above.
  const first = 2;
  await expect.poll(() => entitlementReads(who)).toBe(first);

  await page.clock.runFor(30_000);
  await expect(page.getByText("but confirmation hasn't arrived yet")).toBeVisible();
  const reads = await entitlementReads(who);
  // One read per 2 s inside the 30 s, at 2 s to 28 s: the one due at 30 s loses to the give-up,
  // whose timer was set first.
  expect(reads - first).toBe(14);

  await page.clock.runFor(10_000);
  expect(await entitlementReads(who)).toBe(reads);

  // "Check again" reads once more, by hand.
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect.poll(() => entitlementReads(who)).toBe(reads + 1);
});
