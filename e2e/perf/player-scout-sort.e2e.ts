import { expect, test } from '../support/mock.ts';

/**
 * Player Scout's list, the measure of wave 7 (docs/REACT-MIGRATION.md, "Baselines"): from a press
 * of a column's sort to the re-sorted list painted, on the mock's 514-player pool. The whole pool
 * is sorted before a page of 25 is drawn, so the press pays for the sort, not for the rows. Taken
 * as `whos-hot-sort.e2e.ts` takes the leaderboard's: the mark is set as the click is dispatched,
 * the second once the first row has changed and the frame after it has been drawn
 * (`requestAnimationFrame`, then a task).
 *
 * Reported, not asserted: a number taken on one machine is no threshold for another. Run it on
 * the build before a change and after, on the same machine (`npm run e2e:perf`).
 */
const RUNS = 40;
const WARM_UP = 5;

// A league remembered, so the page reads its players (`localStorageFor`), on the real clock.
test.use({ signedInAs: 'user', league: true, fixedClock: false });

test("a column's sort re-sorts and paints the scout list", async ({ page }, testInfo) => {
  await page.goto('/player-scout');
  // Everyone in the league, so the sort runs over the whole pool.
  await page.getByLabel('Whose players to show').selectOption('all');
  const rows = page.locator('app-scout-table table tbody tr');
  await expect(rows.nth(20)).toBeVisible();
  await page.waitForLoadState('networkidle');

  const timings: number[] = [];
  for (let run = 0; run < WARM_UP + RUNS; run++) {
    // Games left, then the name: the two orders put different players on top.
    const column = run % 2 === 0 ? 'GP' : 'Player';
    const duration = await page.evaluate(async (label) => {
      const table = document.querySelector('app-scout-table table');
      const sorts = table?.querySelectorAll<HTMLButtonElement>('thead th button.sort');
      const body = table?.querySelector('tbody');
      const button = [...(sorts ?? [])].find((sort) => sort.textContent?.trim() === label);
      if (!button || !body) {
        throw new Error(`No "${label}" sort or no table on the page`);
      }
      const firstRow = () => body.querySelector('tr')?.textContent ?? '';
      const before = firstRow();
      performance.clearMarks();
      performance.clearMeasures();
      const painted = new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (firstRow() !== before) {
            observer.disconnect();
            requestAnimationFrame(() => setTimeout(resolve, 0));
          }
        });
        observer.observe(body, { subtree: true, childList: true, characterData: true });
      });
      performance.mark('sort-press');
      button.click();
      await painted;
      performance.mark('list-painted');
      return performance.measure('sort-to-paint', 'sort-press', 'list-painted').duration;
    }, column);
    if (run >= WARM_UP) {
      timings.push(duration);
    }
  }

  const sorted = [...timings].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
  const result = {
    runs: RUNS,
    medianMs: Math.round(at(0.5) * 10) / 10,
    p95Ms: Math.round(at(0.95) * 10) / 10,
    minMs: Math.round(sorted[0] * 10) / 10,
    maxMs: Math.round(sorted[sorted.length - 1] * 10) / 10,
  };
  console.log(`sort press to painted scout list: ${JSON.stringify(result)}`);
  await testInfo.attach('player-scout-sort.json', {
    body: JSON.stringify({ ...result, timings }, null, 2),
    contentType: 'application/json',
  });
  expect(timings).toHaveLength(RUNS);
});
