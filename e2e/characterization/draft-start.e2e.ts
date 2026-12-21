import type { Page } from '@playwright/test';
import type { FeaturesResponse } from '../../src/app/api/models/features-response';
import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import { expect, requestsOf, test } from '../support/mock.ts';

/**
 * The draft picker (`/draft`), as Angular serves it (wave 11a of the move to React,
 * docs/REACT-MIGRATION.md): who is let in, what it opens on, the presets the BFF's switches and
 * the season leave on offer, the AI projection's lock, and the two things a draft's menu does.
 * The mock's GET /features has every switch on and a season under way; a test turns one off by
 * answering for it. The reader's boards are the fixtures': three of their own, one followed, a
 * draft under way against the league board and a finished one against the category board.
 */
test.use({ signedInAs: 'user' });

/** The BFF's runtime switches as the mock answers them, with `off` turned off. */
async function switchOff(page: Page, off: keyof FeaturesResponse): Promise<void> {
  await page.route(/\/api\/v1\/features$/, async (route) => {
    const response = await route.fetch();
    const flags = (await response.json()) as FeaturesResponse;
    await route.fulfill({ response, json: { ...flags, [off]: false } });
  });
}

/** The page drawn: the reader's boards have been read. */
async function open(page: Page, path = '/draft'): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Start a new draft' })).toBeVisible();
}

const segment = (page: Page, name: string) =>
  page.locator('.segmented .kind').filter({ has: page.locator('.kind-name', { hasText: name }) });

const rowNames = (page: Page) => page.locator('.panel .row-name');

test.describe('who is let in', () => {
  test.describe('signed out', () => {
    test.use({ signedInAs: null });

    test('a visitor is sent to sign in, and back here after', async ({ page }) => {
      await page.goto('/draft?start=model');

      await expect(page).toHaveURL('/login?returnUrl=%2Fdraft%3Fstart%3Dmodel');
    });
  });
});

test("leads with the drafts, and opens on the reader's own boards", async ({ page, who }) => {
  await open(page);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Draft Mode');
  await expect(page.locator('.section-title')).toHaveText(['Your drafts', 'Start a new draft']);
  // Unfinished first. The draft still called after its board says nothing more; the renamed one
  // says what it was started from.
  await expect(page.locator('.draft-open').first()).toHaveAttribute(
    'aria-label',
    'Resume draft: Lakeside Keepers board',
  );
  await expect(page.locator('.draft-open').nth(1)).toHaveAttribute(
    'aria-label',
    'View draft: Mock draft',
  );
  await expect(page.locator('.draft-status')).toHaveText(['In progress', 'Complete']);
  await expect(page.locator('.draft-meta').nth(1)).toContainText('From Category test · finished');

  await expect(page.locator('.kind-name')).toHaveText(['Preset', 'Your projection', 'Following']);
  await expect(page.locator('.kind-count')).toHaveText(['3', '3', '1']);
  await expect(segment(page, 'Your projection')).toHaveAttribute('aria-pressed', 'true');
  // Newest first, the first one picked, so Start is one press away.
  await expect(rowNames(page)).toHaveText([
    'Lakeside Keepers board',
    'My rankings',
    'Category test',
  ]);
  await expect(page.getByRole('radio').first()).toBeChecked();
  await expect(page.locator('.create-projection')).toHaveAttribute('href', '/projections/new');

  await page.getByRole('button', { name: 'Start draft' }).click();

  // Start opens Draft Mode on the board picked. That board follows a Yahoo league, so Draft Mode
  // starts the draft from the league at once and moves on to the new draft's address: the board's
  // own address lasts only as long as Draft Mode's first calls to the BFF, too short to be read
  // every time. The draft it ends on is the proof: one, started from that board.
  await expect(page).toHaveURL(/\/drafts\/[^/]+$/);
  const started = (await requestsOf(who!)).filter(
    (request) => request.method === 'POST' && request.path.endsWith('/drafts'),
  );
  expect(started.map((request) => request.path)).toEqual([
    `/api/v1/projections/${PROJECTION_IDS.league}/drafts`,
  ]);
});

test('a card opens its draft', async ({ page }) => {
  await open(page);

  await page.getByRole('button', { name: 'View draft: Mock draft' }).click();

  await expect(page).toHaveURL(`/drafts/${PROJECTION_IDS.finishedDraft}`);
});

test('the followed boards carry the follow field', async ({ page }) => {
  await open(page);

  await segment(page, 'Following').click();

  await expect(segment(page, 'Following')).toHaveAttribute('aria-pressed', 'true');
  await expect(rowNames(page)).toHaveText(['Shared rankings']);
  await expect(page.locator('.panel .row-meta')).toContainText('Following puckmock · added');
  await expect(page.getByRole('radio', { name: /Shared rankings/ })).toBeChecked();
  await expect(page.locator('app-share-import')).toBeVisible();
});

test.describe('the presets', () => {
  test('all three while the model is served and a season is under way', async ({ page }) => {
    await open(page);

    await segment(page, 'Preset').click();

    await expect(rowNames(page)).toHaveText([
      "Last Season's Stats",
      'AI Projection',
      'AI Rest of Season',
    ]);
    await expect(page.getByRole('radio', { name: /Last Season's Stats/ })).toBeChecked();
    // Locked for an account without Premium, and still there to pick.
    await expect(page.locator('.row--locked .row-name')).toHaveText([
      'AI Projection',
      'AI Rest of Season',
    ]);
    await expect(page.locator('.row-badge')).toHaveText(['Premium', 'Premium']);
  });

  test('no rest of the season where its own switch is off', async ({ page }) => {
    await switchOff(page, 'restOfSeasonPreset');
    await open(page);

    await segment(page, 'Preset').click();

    await expect(page.locator('.kind-count').first()).toHaveText('2');
    await expect(rowNames(page)).toHaveText(["Last Season's Stats", 'AI Projection']);
  });

  test('no rest of the season between seasons', async ({ page }) => {
    await page.route(/\/api\/v1\/projection-model\/rest-of-season\/status$/, (route) =>
      route.fulfill({ json: { available: false } }),
    );
    await open(page);

    await segment(page, 'Preset').click();

    await expect(rowNames(page)).toHaveText(["Last Season's Stats", 'AI Projection']);
  });

  test('last season alone where the AI projection is not served', async ({ page }) => {
    await switchOff(page, 'aiProjection');
    await open(page);

    await segment(page, 'Preset').click();

    await expect(page.locator('.kind-count').first()).toHaveText('1');
    await expect(rowNames(page)).toHaveText(["Last Season's Stats"]);
  });

  test('a link to the AI projection opens on it, and a free account is sent to Premium', async ({
    page,
  }) => {
    await open(page, '/draft?start=model');

    await expect(segment(page, 'Preset')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('radio', { name: /AI Projection/ })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Start draft' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Unlock with Premium' }).click();

    await expect(page).toHaveURL('/premium');
  });

  test.describe('with Premium', () => {
    test.use({ signedInAs: 'premium' });

    test('the link to the AI projection starts a draft against it', async ({ page }) => {
      await open(page, '/draft?start=model');

      await expect(page.locator('.row--locked')).toHaveCount(0);
      await expect(page.locator('.row-badge')).toHaveText(['Premium', 'Premium']);

      await page.getByRole('button', { name: 'Start draft' }).click();

      await expect(page).toHaveURL('/draft/new/preset/model');
    });
  });
});

test.describe("a draft's menu", () => {
  test('discards a draft after asking, in its card', async ({ page, who }) => {
    await open(page);

    await page.getByRole('button', { name: 'More actions for Mock draft' }).click();
    await expect(page.locator('.draft-menu-panel .menu-item')).toHaveText([
      'Rename',
      'Open the projection',
      'Discard draft',
    ]);
    await page.getByRole('button', { name: 'Discard draft' }).click();

    // The menu goes, and the question takes the focus, not the "Yes" beside it.
    await expect(page.locator('.draft-menu-panel')).toHaveCount(0);
    const question = page.locator('.confirm-text');
    await expect(question).toHaveText('Discard this draft? The picks go, the projection stays.');
    await expect(question).toBeFocused();

    await page.getByRole('button', { name: 'Yes, discard' }).click();

    await expect(page.locator('.draft-name')).toHaveText(['Lakeside Keepers board']);
    const discarded = (await requestsOf(who!)).filter((request) => request.method === 'DELETE');
    expect(discarded.map((request) => request.path)).toEqual([
      `/api/v1/projections/${PROJECTION_IDS.finishedDraft}`,
    ]);
  });

  test('by keyboard, the Enter that picks Discard draft does not answer the question', async ({
    page,
    who,
  }) => {
    await open(page);
    const kebab = page.getByRole('button', { name: 'More actions for Mock draft' });
    await kebab.focus();

    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Rename' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Discard draft' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page.locator('.confirm-text')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Yes, discard' })).toBeFocused();
    expect((await requestsOf(who!)).filter((request) => request.method === 'DELETE')).toEqual([]);
  });

  test('backing out of the question discards nothing', async ({ page, who }) => {
    await open(page);

    await page.getByRole('button', { name: 'More actions for Mock draft' }).click();
    await page.getByRole('button', { name: 'Discard draft' }).click();
    await page.locator('.draft-actions').getByRole('button', { name: 'Cancel' }).click();

    await expect(page.locator('.confirm-text')).toHaveCount(0);
    await expect(page.locator('.draft-name')).toHaveText(['Lakeside Keepers board', 'Mock draft']);
    expect((await requestsOf(who!)).filter((request) => request.method === 'DELETE')).toEqual([]);
  });

  test('renames a draft with the name typed, Enter to save', async ({ page, who }) => {
    await open(page);

    await page.getByRole('button', { name: 'More actions for Mock draft' }).click();
    await page.getByRole('button', { name: 'Rename' }).click();
    const field = page.getByRole('textbox', { name: 'Draft name' });
    await expect(field).toHaveValue('Mock draft');
    await field.fill('Mock #2');
    await field.press('Enter');

    await expect(page.locator('.draft-name')).toHaveText(['Lakeside Keepers board', 'Mock #2']);
    await expect(field).toHaveCount(0);
    const renames = (await requestsOf(who!)).filter((request) => request.method === 'PUT');
    expect(renames).toEqual([
      expect.objectContaining({
        path: `/api/v1/projections/${PROJECTION_IDS.finishedDraft}/name`,
        body: { name: 'Mock #2', derived: false },
      }),
    ]);
  });

  test('Escape leaves the name as it was', async ({ page, who }) => {
    await open(page);

    await page.getByRole('button', { name: 'More actions for Mock draft' }).click();
    await page.getByRole('button', { name: 'Rename' }).click();
    const field = page.getByRole('textbox', { name: 'Draft name' });
    await field.fill('Never saved');
    await field.press('Escape');

    await expect(field).toHaveCount(0);
    await expect(page.locator('.draft-name')).toHaveText(['Lakeside Keepers board', 'Mock draft']);
    expect((await requestsOf(who!)).filter((request) => request.method === 'PUT')).toEqual([]);
  });

  test('an empty name is refused beside the field', async ({ page }) => {
    await open(page);

    await page.getByRole('button', { name: 'More actions for Mock draft' }).click();
    await page.getByRole('button', { name: 'Rename' }).click();
    await page.getByRole('textbox', { name: 'Draft name' }).fill('   ');
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(page.locator('.rename-error')).toHaveText('Name cannot be empty.');
  });
});
