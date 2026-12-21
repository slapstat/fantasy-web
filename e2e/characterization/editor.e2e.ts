import type { Page } from '@playwright/test';
import type { UpdateProjectionRequest } from '../../src/app/api/models/update-projection-request';
import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import type { Persona } from '../mock-bff/personas.ts';
import { expect, requestsOf, test } from '../support/mock.ts';

/**
 * The projection editor's autosave and its undo history, as they behave today. An edit is saved
 * 1.2 s after the typing stops (`AUTOSAVE_DEBOUNCE_MS`), and a save still waiting when the page is
 * left in the app is sent on the way out (`ngOnDestroy`); left for a page the other app serves,
 * it is sent and answered before the page load. The board is the reader's own points
 * board with no league, so its weights and its stats can both be typed into.
 */
const BOARD = PROJECTION_IDS.own;

// On the real clock: RxJS's debounceTime reads Date.now, so with the date fixed the debounce
// reschedules itself forever and no save is ever sent.
test.use({ signedInAs: 'user', fixedClock: false });

/** How far the held clock moves for the page to draw what one action changed. */
const STEP_MS = 100;

/**
 * Stops the page's clock: from here its timers run only as far as `page.clock.runFor` moves them.
 * The tests that say an edit was NOT saved hold it, so their edits sit inside one autosave
 * debounce however slowly a busy machine gets through the steps. On the real clock a step that
 * took longer than 1.2 s let the debounce run out and saved the board half-way through, and a
 * reload slower than that was still on the old page when its save went out.
 *
 * Needs `page.clock.install()` before the page is opened. The pause lands a second ahead of the
 * page's clock, which never lags the machine's by that much (a pause in the past is refused);
 * a timer due on the way fires once, and no edit has armed one yet.
 */
async function holdClock(page: Page): Promise<void> {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
}

async function openBoard(page: Page): Promise<void> {
  await page.goto(`/projections/${BOARD}`);
  // The heading's accessible name is its rename button's label, not the board's name.
  await expect(page.getByRole('button', { name: 'Rename projection' })).toHaveText('My rankings');
  await expect(goalsWeight(page)).toHaveValue('4.5');
}

const goalsWeight = (page: Page) => page.getByRole('textbox', { name: 'Points per Goals' });

/** The saves of the board, oldest first, as the BFF received them. */
async function saves(who: Persona | null): Promise<UpdateProjectionRequest[]> {
  return (await requestsOf(who!))
    .filter(
      (request) => request.method === 'PUT' && request.path === `/api/v1/projections/${BOARD}`,
    )
    .map((request) => request.body as UpdateProjectionRequest);
}

test('an edit is saved once the typing stops', async ({ page, who }) => {
  await openBoard(page);
  await goalsWeight(page).fill('7');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const sent = await saves(who);
  expect(sent).toHaveLength(1);
  expect(sent[0].data.settings.statWeights['goals']).toBe(7);
});

test('an edit followed at once by in-app navigation is still saved', async ({ page, who }) => {
  await openBoard(page);
  await goalsWeight(page).fill('7');
  await page.getByRole('link', { name: 'My Projections' }).click();
  await expect(page).toHaveURL('/projections');
  await expect.poll(async () => (await saves(who)).length).toBe(1);
  expect((await saves(who))[0].data.settings.statWeights['goals']).toBe(7);
});

test('an edit followed at once by a link to a page the other app serves is still saved', async ({
  page,
  who,
}) => {
  await openBoard(page);
  await goalsWeight(page).fill('7');
  // The logo goes to `/`, the landing page, which sends a signed-in reader on to /home: a page
  // load to the landing page's app, which waits for the save on its way out, and on to the home
  // page's.
  await page.getByRole('link', { name: 'SlapStat home' }).click();
  await expect(page).toHaveURL('/home');
  expect(await saves(who)).toHaveLength(1);
  expect((await saves(who))[0].data.settings.statWeights['goals']).toBe(7);
});

test('an edit followed at once by a full reload is lost', async ({ page, who }) => {
  await page.clock.install();
  await openBoard(page);
  await holdClock(page);
  await goalsWeight(page).fill('7');
  // Drawn, with its save waiting on the debounce.
  await page.clock.runFor(STEP_MS);
  // Inside the 1.2 s, held: closing or reloading the tab never reaches the destroy hook.
  await page.reload({ waitUntil: 'commit' });
  // The new page starts on the held clock too; it runs on its own from here.
  await page.clock.resume();
  await expect(goalsWeight(page)).toHaveValue('4.5');
  // Long past the debounce of the page that was reloaded away.
  await page.waitForTimeout(2_000);
  expect(await saves(who)).toEqual([]);
});

test('Ctrl+Z and Ctrl+Shift+Z or Ctrl+Y undo and redo a stat edit', async ({ page, who }) => {
  await page.clock.install();
  await openBoard(page);
  // The top row's Goals (after GP): 99 keeps it on top, so the row stays put through it all.
  const goals = page.locator('tbody tr').first().locator('input.stat-input').nth(1);
  const before = await goals.inputValue();
  // Every step below lands well inside the debounce of the one before.
  await holdClock(page);
  const step = () => page.clock.runFor(STEP_MS);

  await goals.fill('99');
  await step();
  await expect(goals).toHaveValue('99');
  await goals.press('Control+z');
  await step();
  await expect(goals).toHaveValue(before);
  await goals.press('Control+Shift+z');
  await step();
  await expect(goals).toHaveValue('99');
  await goals.press('Control+z');
  await step();
  await expect(goals).toHaveValue(before);
  await goals.press('Control+y');
  await step();
  await expect(goals).toHaveValue('99');

  // The toolbar's buttons are the same history.
  await page.getByRole('button', { name: 'Undo last change' }).click();
  await step();
  await expect(goals).toHaveValue(before);
  await expect(page.getByRole('button', { name: 'Undo last change' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Redo change' })).toBeEnabled();

  // Back where it began: the save compares with the board as last saved and sends nothing.
  // Long past the debounce, then time for a save on its way to land.
  await page.clock.runFor(2_000);
  await page.waitForTimeout(1_000);
  expect(await saves(who)).toEqual([]);
});

test('Ctrl+Z in the search field is left to the browser', async ({ page }) => {
  await openBoard(page);
  const goals = page.locator('tbody tr').first().locator('input.stat-input').nth(1);
  const before = await goals.inputValue();
  await goals.fill('99');
  await goals.blur();
  const search = page.getByLabel('Search player');
  await search.fill('zz');
  await search.press('Control+z');
  // The stat edit stays; only the field's own text history moved.
  await expect(goals).toHaveValue('99');
  expect(before).not.toBe('99');
});
