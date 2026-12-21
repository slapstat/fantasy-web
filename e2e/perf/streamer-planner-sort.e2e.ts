import { expect, test } from '../support/mock.ts';

/**
 * The Streamer Planner's free agents, the measure of wave 8 (docs/REACT-MIGRATION.md,
 * "Baselines"): from a press of a column's sort to the re-sorted page of the list painted, on the
 * mock's pool of about 650 free agents, ranked over the rest of the week and sorted whole before
 * the page on screen is cut from it. Taken as `whos-hot-sort.e2e.ts` takes Who's Hot's: the mark
 * is set as the click is dispatched, the second once the first row has changed and the frame
 * after it has been drawn (`requestAnimationFrame`, then a task).
 *
 * Reported, not asserted: a number taken on one machine is no threshold for another. Run it on
 * the build before a change and after, on the same machine (`npm run e2e:perf`).
 */
const RUNS = 40;
const WARM_UP = 5;

// A league remembered, so the free agents are drawn (`localStorageFor`), on the real clock, as a
// reader's.
test.use({ signedInAs: 'user', league: true, fixedClock: false });

test("a column's sort re-sorts and paints the free agents", async ({ page }, testInfo) => {
  await page.goto('/streamer-planner');
  const rows = page.locator('app-free-agents-table table tbody tr');
  await expect(rows.nth(20)).toBeVisible();
  await page.waitForLoadState('networkidle');

  const timings: number[] = [];
  for (let run = 0; run < WARM_UP + RUNS; run++) {
    // Ice time, then the name: the two orders put different players on top.
    const column = run % 2 === 0 ? 'TOI' : 'Player';
    const duration = await page.evaluate(async (label) => {
      const table = document.querySelector('app-free-agents-table table');
      const sorts = table?.querySelectorAll<HTMLButtonElement>('thead th button.sort');
      const body = table?.querySelector('tbody');
      const button = [...(sorts ?? [])].find((sort) => sort.textContent?.trim() === label);
      if (!button || !body) {
        throw new Error('No sortable column or table on the page');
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
      performance.mark('table-painted');
      return performance.measure('sort-to-paint', 'sort-press', 'table-painted').duration;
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
  console.log(`sort press to painted free agents: ${JSON.stringify(result)}`);
  await testInfo.attach('streamer-planner-sort.json', {
    body: JSON.stringify({ ...result, timings }, null, 2),
    contentType: 'application/json',
  });
  expect(timings).toHaveLength(RUNS);
});
