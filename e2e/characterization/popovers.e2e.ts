import type { Locator, Page } from '@playwright/test';
import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import { expect, test } from '../support/mock.ts';

/**
 * Enter in a popover's value field (a number or a text box, not a search box) closes the popover
 * and puts the focus back on its trigger, in both apps' popovers (Angular's `[appPopover]`,
 * React's `Popover`). In a real browser the Enter's keydown is followed by its keypress, which
 * goes to whatever has the focus by then, and a focused button answers an Enter keypress with a
 * click. Until the popover took that Enter for itself, the close handed the focus to the trigger
 * inside the keydown, the keypress clicked it, and the menu opened again. The unit specs dispatch
 * the keydown alone, so only a browser shows it.
 *
 * The keys go in one at a time with a gap between them, as a reader types: typed with no delay,
 * Angular's editor can drop one.
 */
test.use({ signedInAs: 'user', league: true, fixedClock: false });

const TYPING = { delay: 50 };

/** Replaces the field's text by `text`, typed into it, then presses Enter. */
async function typeThenEnter(page: Page, field: Locator, text: string): Promise<void> {
  await field.focus();
  await field.press('Control+A');
  await page.keyboard.type(text, TYPING);
  await page.keyboard.press('Enter');
}

/** The popover is shut, its trigger has the focus and says so, and it stays that way. */
async function closedOnto(page: Page, trigger: Locator): Promise<void> {
  await expect(page.locator('.app-popover-panel')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  // Nothing opens it again behind the Enter: the reopening came a few milliseconds after it.
  await page.waitForTimeout(300);
  await expect(page.locator('.app-popover-panel')).toHaveCount(0);
}

test.describe('the projection editor', () => {
  test('Enter in League setup sets the size, closes the menu and leaves its button focused', async ({
    page,
  }) => {
    await page.goto(`/projections/${PROJECTION_IDS.category}`);
    const trigger = page.getByRole('button', { name: 'League setup' });
    await trigger.click();
    const menu = page.getByRole('dialog', { name: 'League setup' });
    const size = menu.getByRole('spinbutton', { name: 'League size' });
    await expect(size).toBeVisible();

    await typeThenEnter(page, size, '14');

    await closedOnto(page, trigger);
    await trigger.click();
    await expect(size).toHaveValue('14');
  });

  test("Enter in a column's Decimals sets them, closes the menu and leaves its button focused", async ({
    page,
  }) => {
    await page.goto(`/projections/${PROJECTION_IDS.own}`);
    const trigger = page.getByRole('button', { name: 'Column settings for GP' });
    await trigger.click();
    const decimals = page
      .getByRole('dialog', { name: 'Column settings for GP' })
      .getByRole('spinbutton', { name: 'Decimals' });
    await expect(decimals).toBeVisible();

    await typeThenEnter(page, decimals, '2');

    await closedOnto(page, trigger);
    await trigger.click();
    await expect(decimals).toHaveValue('2');
  });
});

test("Enter in Player Scout's own depth holds the list to it, closes the menu and leaves its button focused", async ({
  page,
}) => {
  await page.goto('/player-scout');
  await expect(page.locator('app-scout-table table tbody tr').first()).toBeVisible();
  // The rank cut-off sits with the comparison, which is off until a day is picked.
  await page.locator('.compare-btn').click();
  await page.getByRole('button', { name: 'Preseason' }).click();
  const trigger = page.locator('app-rank-floor .floor-btn');
  await trigger.click();
  const own = page
    .getByRole('dialog', { name: 'Rank cut-off' })
    .getByRole('spinbutton', { name: 'Own depth' });
  await expect(own).toBeVisible();

  await typeThenEnter(page, own, '30');

  await closedOnto(page, trigger);
  await expect(trigger).toHaveText('Top 30');
});
