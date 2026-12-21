import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import { expect, test } from '../support/mock.ts';

/**
 * Draft Mode's available players, the measure of wave 11b (docs/REACT-MIGRATION.md, "Baselines"):
 * from a press of a position chip to the list drawn again and painted, on the mock's draft under
 * way (the 1,000-skater pool less its 96 picks) with every row shown and their stats on, so the
 * press pays for every row. D and All in turn: the two put different players on top. Taken as
 * `whos-hot-sort.e2e.ts` takes the leaderboard's: the mark is set as the click is dispatched, the
 * second once the first row has changed and the frame after it has been drawn
 * (`requestAnimationFrame`, then a task).
 *
 * Reported, not asserted: a number taken on one machine is no threshold for another. Run it on
 * the build before a change and after, on the same machine (`npm run e2e:perf`).
 */
const RUNS = 40;
const WARM_UP = 5;

test.use({ signedInAs: 'user', league: true, fixedClock: false });

test("a position chip filters and paints Draft Mode's available players", async ({
  page,
}, testInfo) => {
  await page.goto(`/drafts/${PROJECTION_IDS.draft}`);
  const rows = page.locator('.available-list .available-row');
  await expect(rows.nth(20)).toBeVisible();
  await page.locator('.page-size-select').selectOption({ label: 'All' });
  await page.getByLabel('Show stats').check();
  await expect(rows.nth(400)).toBeAttached();
  await page.waitForLoadState('networkidle');

  const timings: number[] = [];
  for (let run = 0; run < WARM_UP + RUNS; run++) {
    const chip = run % 2 === 0 ? 'D' : 'All';
    const duration = await page.evaluate(async (label) => {
      const chips = document.querySelectorAll<HTMLButtonElement>('.filter-chips button');
      const list = document.querySelector('.available-list');
      const button = [...chips].find((candidate) => candidate.textContent?.trim() === label);
      if (!button || !list) {
        throw new Error(`No "${label}" chip or no list on the page`);
      }
      const firstRow = () => list.querySelector('.available-row .row-name')?.textContent ?? '';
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
        observer.observe(list, { subtree: true, childList: true, characterData: true });
      });
      performance.mark('chip-press');
      button.click();
      await painted;
      performance.mark('list-painted');
      return performance.measure('chip-to-paint', 'chip-press', 'list-painted').duration;
    }, chip);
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
  console.log(`position chip press to painted available list: ${JSON.stringify(result)}`);
  await testInfo.attach('draft-available-filter.json', {
    body: JSON.stringify({ ...result, timings }, null, 2),
    contentType: 'application/json',
  });
  expect(timings).toHaveLength(RUNS);
});
