import type { Page } from '@playwright/test';
import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import { expect, test } from '../support/mock.ts';

/**
 * Escape and the app's hand-built dialogs, one by one: most close on it, two do not, and one
 * opened over another takes the first press for itself. Pinned as they are, quirks included
 * (docs/REACT-MIGRATION.md, "Quirks kept for parity"); a Base UI dialog in the port would close
 * on Escape by default, which here would be a change.
 *
 * Not covered: the draft's two league-follow dialogs (the settings' "sync warning" and "replace
 * your picks with the Yahoo draft?"), which open only on a board following a Yahoo draft that
 * the mock's league does not offer.
 */
test.use({ signedInAs: 'user', league: true });

const { own, league, draft } = PROJECTION_IDS;

/** Every dialog on screen, by its heading, in the order they are drawn. */
function openDialogs(page: Page) {
  return page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').locator('h2');
}

test.describe('the projection editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/projections/${own}`);
    // The heading's accessible name is its rename button's label, not the board's name.
    await expect(page.getByRole('button', { name: 'Rename projection' })).toHaveText('My rankings');
  });

  test('Escape leaves the share dialog open; its Close button closes it', async ({ page }) => {
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(openDialogs(page)).toHaveText(['Share this projection']);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(openDialogs(page)).toHaveText(['Share this projection']);
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(openDialogs(page)).toHaveCount(0);
  });

  test('Escape closes the league import dialog', async ({ page }) => {
    await page.getByRole('button', { name: 'Import league' }).click();
    await expect(openDialogs(page)).toHaveText(['Import league settings']);
    await page.keyboard.press('Escape');
    await expect(openDialogs(page)).toHaveCount(0);
  });

  test('Escape leaves the full-season question open; Cancel closes it', async ({ page }) => {
    await page.getByRole('button', { name: 'Column settings for GP' }).click();
    await page.getByRole('button', { name: 'Set a full 84-game season' }).click();
    await expect(openDialogs(page)).toHaveText(['Set to 84 games?']);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(openDialogs(page)).toHaveText(['Set to 84 games?']);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(openDialogs(page)).toHaveCount(0);
  });
});

test('on a synced board, Escape closes the platform switch first, then the league dialog', async ({
  page,
}) => {
  await page.goto(`/projections/${league}`);
  await page.getByRole('button', { name: 'Synced with Lakeside Keepers' }).click();
  await expect(openDialogs(page)).toHaveText(['Import league settings']);
  await page.getByRole('tab', { name: 'ESPN' }).click();
  await expect(openDialogs(page)).toHaveText([
    'Import league settings',
    'Disconnect your Yahoo league?',
  ]);
  await page.keyboard.press('Escape');
  await expect(openDialogs(page)).toHaveText(['Import league settings']);
  // Still synced: the switch was not made.
  await expect(page.getByRole('tab', { name: 'Yahoo' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(openDialogs(page)).toHaveCount(0);
});

test('Escape closes the spreadsheet import', async ({ page }) => {
  await page.goto('/projections/new');
  await page.getByText('Your projection').click();
  await page.getByRole('button', { name: 'Import a spreadsheet' }).click();
  await expect(openDialogs(page)).toHaveText(['Import from a spreadsheet']);
  await page.keyboard.press('Escape');
  await expect(openDialogs(page)).toHaveCount(0);
});

test('Escape closes the picture crop', async ({ page }) => {
  await page.goto('/profile');
  // A one-pixel PNG, made here.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: png });
  await expect(openDialogs(page)).toHaveText(['Position your picture']);
  await page.keyboard.press('Escape');
  await expect(openDialogs(page)).toHaveCount(0);
});

test.describe('a draft under way', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/drafts/${draft}`);
    await expect(page.getByRole('button', { name: 'Finish draft' })).toBeVisible();
  });

  test('Escape closes the settings', async ({ page }) => {
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(openDialogs(page)).toHaveText(['Draft Settings']);
    await page.keyboard.press('Escape');
    await expect(openDialogs(page)).toHaveCount(0);
  });

  test('Escape closes "Finish the draft?" and leaves the draft open', async ({ page }) => {
    await page.getByRole('button', { name: 'Finish draft' }).click();
    await expect(openDialogs(page)).toHaveText(['Finish the draft?']);
    await page.keyboard.press('Escape');
    await expect(openDialogs(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Finish draft' })).toBeVisible();
  });

  test('removing the last pick asks nothing; an earlier one asks, and Escape keeps it', async ({
    page,
  }) => {
    // The panel lists the latest pick first: #96, #95, #94, #93.
    const removes = page.getByRole('button', { name: 'Remove pick' });
    await expect(removes).toHaveCount(96);
    await removes.nth(3).click();
    await expect(openDialogs(page)).toHaveText(['Remove pick #93?']);
    await page.keyboard.press('Escape');
    await expect(openDialogs(page)).toHaveCount(0);
    await expect(removes).toHaveCount(96);

    await removes.first().click();
    await expect(openDialogs(page)).toHaveCount(0);
    await expect(removes).toHaveCount(95);
  });
});
