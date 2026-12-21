import type { Page } from '@playwright/test';
import type { FeaturesResponse } from '../../src/app/api/models/features-response';
import { expect, test } from '../support/mock.ts';

/**
 * Player Scout and the old FA Scout address, as Angular serves them (wave 7 of the move to React,
 * docs/REACT-MIGRATION.md): who is let in, where the old address goes, and what the BFF's two
 * Player Scout switches add to the page, with each switch off as production has it. The mock's
 * GET /features has every switch on; a test turns one off by answering for it.
 */
test.use({ signedInAs: 'user', league: true, fixedClock: false });

// A page sent home reads the features again as Angular starts: a read still out when the test
// ends is let go rather than failing the run.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/** The BFF's runtime switches as the mock answers them, with `off` turned off. */
async function switchOff(page: Page, off: keyof FeaturesResponse): Promise<void> {
  await page.route(/\/api\/v1\/features$/, async (route) => {
    const response = await route.fetch();
    const flags = (await response.json()) as FeaturesResponse;
    await route.fulfill({ response, json: { ...flags, [off]: false } });
  });
}

/**
 * The league's bench two spots shorter, so the user's team (two short of the mock league's
 * roster) has no spot open: only a full roster asks which player a pickup costs.
 */
async function fillTheRoster(page: Page): Promise<void> {
  await page.route(/\/api\/v1\/yahoo\/leagues\/[^/]+\/projection-settings$/, async (route) => {
    const response = await route.fetch();
    const settings = (await response.json()) as { rosterSlots: Record<string, number> };
    const slots = settings.rosterSlots;
    await route.fulfill({
      response,
      json: { ...settings, rosterSlots: { ...slots, bn: slots['bn'] - 2 } },
    });
  });
}

/** The list drawn: the page has read the league's players and the user's team. */
async function listDrawn(page: Page): Promise<void> {
  await expect(page.locator('app-scout-table table tbody tr').first()).toBeVisible();
}

/** A drop picked from the unfolded roster, its first player with a spot to free. */
async function pickADrop(page: Page): Promise<void> {
  await page.locator('.roster-toggle').click();
  await page.locator('.roster-table input[type=radio]').first().check();
  await expect(page.locator('app-drop-chip')).toBeVisible();
}

test.describe('the old FA Scout address', () => {
  test('opens Player Scout in its place, keeping the query and the fragment', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.goto('/fa-scout?tag=x&from=a%20b#top');

    await expect(page).toHaveURL('/player-scout?tag=x&from=a%20b#top');
    await listDrawn(page);
    // The old address is not left behind it: back goes to the page before.
    await page.goBack();
    await expect(page).toHaveURL('/home');
  });
});

test.describe('who is let in', () => {
  test.describe('signed out', () => {
    test.use({ signedInAs: null, league: false });

    test('a visitor is sent to sign in, and back here after', async ({ page }) => {
      await page.goto('/player-scout?tag=x');

      await expect(page).toHaveURL('/login?returnUrl=%2Fplayer-scout%3Ftag%3Dx');
    });

    test('the old address sends a visitor to sign in for Player Scout', async ({ page }) => {
      await page.goto('/fa-scout');

      await expect(page).toHaveURL('/login?returnUrl=%2Fplayer-scout');
    });
  });

  test('a signed-in reader is turned away home where the BFF does not serve the page', async ({
    page,
  }) => {
    await switchOff(page, 'playerScout');

    await page.goto('/player-scout');

    await expect(page).toHaveURL('/home');
    await expect(page.locator('app-player-scout')).toHaveCount(0);
  });
});

test.describe('the switches the BFF answers', () => {
  test('ranks position-adjusted on the press where the BFF offers it', async ({ page }) => {
    await page.goto('/player-scout');
    await listDrawn(page);

    const toggle = page.getByRole('button', { name: 'Position-adjusted' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('app-scout-table th.adjusted-col')).toHaveCount(1);
  });

  test('offers no position-adjusted ranking where the BFF does not', async ({ page }) => {
    await switchOff(page, 'playerScoutPositionAdjusted');

    await page.goto('/player-scout');
    await listDrawn(page);

    await expect(page.getByRole('button', { name: 'Position-adjusted' })).toHaveCount(0);
    await expect(page.locator('app-scout-table th.adjusted-col')).toHaveCount(0);
  });

  test("prices another team's player as a trade for the drop where the BFF offers it", async ({
    page,
  }) => {
    await fillTheRoster(page);
    await page.goto('/player-scout');
    await listDrawn(page);
    await page.getByLabel('Whose players to show').selectOption('all');

    await pickADrop(page);

    await expect(page.locator('app-drop-chip')).toContainText('Swapping out');
    // What the other team would gain, beside each of its players (in the cells drawn for both
    // widths, one of them hidden, so counted rather than looked at).
    await expect
      .poll(() =>
        page
          .locator('app-scout-table')
          .getByText(/^Them /)
          .count(),
      )
      .toBeGreaterThan(0);
  });

  test('prices no trade where the BFF does not offer it', async ({ page }) => {
    await switchOff(page, 'playerScoutTrades');
    await fillTheRoster(page);

    await page.goto('/player-scout');
    await listDrawn(page);
    await page.getByLabel('Whose players to show').selectOption('all');

    await pickADrop(page);

    await expect(page.locator('app-drop-chip')).toContainText('Dropping');
    await expect(page.locator('app-drop-chip')).not.toContainText('Swapping out');
    await expect(page.locator('app-scout-table').getByText(/^Them /)).toHaveCount(0);
  });
});
