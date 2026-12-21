import { PROJECTION_IDS } from '../mock-bff/fixtures/projections.ts';
import { expect, test } from '../support/mock.ts';

/**
 * The table's baseline for wave 10a (docs/REACT-MIGRATION.md, "Baselines"): from a stat-weight
 * change in the projection editor to the re-sorted table painted, on the 1000-skater and
 * 100-goalie fixture. Measured in the page with `performance.mark` and `performance.measure`:
 * the mark is set as the weight's input event is dispatched, the second once the first row has
 * changed and the frame after it has been drawn (`requestAnimationFrame`, then a task).
 *
 * The second test measures an edit the same way: from a number typed into the top row's first
 * scoring cell to that row's total changed and painted, the row held in place by its focus as a
 * reader's typing holds it.
 *
 * Reported, not asserted: a number taken on one machine is no threshold for another. Run it on
 * the build before a change and after, on the same machine (`npm run e2e:perf`).
 */
const RUNS = 40;
const WARM_UP = 5;

// On the real clock, as a reader's: with the date fixed the editor's autosave debounce
// reschedules itself forever (RxJS reads Date.now), which is work a reader's page never does.
test.use({ signedInAs: 'user', fixedClock: false });

test('a stat-weight change re-sorts and paints the table', async ({ page }, testInfo) => {
  await page.goto(`/projections/${PROJECTION_IDS.own}`);
  const hits = page.getByRole('textbox', { name: 'Points per Hits' });
  await expect(hits).toHaveValue('0.33');
  await page.waitForLoadState('networkidle');

  const timings: number[] = [];
  for (let run = 0; run < WARM_UP + RUNS; run++) {
    // Hits worth 8 puts the hitters on top; worth 0.33 again puts the scorers back.
    const weight = run % 2 === 0 ? '8' : '0.33';
    const duration = await page.evaluate(async (value) => {
      const input = document.querySelector<HTMLInputElement>('input[aria-label="Points per Hits"]');
      const body = document.querySelector('table tbody');
      if (!input || !body) {
        throw new Error('No weight field or table on the page');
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
      input.value = value;
      performance.mark('weight-change');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await painted;
      performance.mark('table-painted');
      return performance.measure('weight-to-paint', 'weight-change', 'table-painted').duration;
    }, weight);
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
  console.log(`weight change to painted table: ${JSON.stringify(result)}`);
  await testInfo.attach('table-sort.json', {
    body: JSON.stringify({ ...result, timings }, null, 2),
    contentType: 'application/json',
  });
  expect(timings).toHaveLength(RUNS);
});

test('a stat typed into a cell rescores and paints its row', async ({ page }, testInfo) => {
  await page.goto(`/projections/${PROJECTION_IDS.own}`);
  await expect(page.getByRole('textbox', { name: 'Points per Hits' })).toHaveValue('0.33');
  await page.waitForLoadState('networkidle');
  // Focused once, outside the timing: the row then keeps its place while its total changes.
  const original = await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>(
      'table tbody tr td:not([class]) app-stat-input input',
    );
    if (!input) {
      throw new Error('No scoring cell on the page');
    }
    input.focus();
    return input.value;
  });

  const timings: number[] = [];
  for (let run = 0; run < WARM_UP + RUNS; run++) {
    // Ten more, then the number it started at: the total moves both ways, the order stays.
    const value = run % 2 === 0 ? String(Number(original) + 10) : original;
    const duration = await page.evaluate(async (typed) => {
      const input = document.activeElement;
      const row = input?.closest('tr');
      const total = row?.querySelector('td.fan-pts-cell');
      if (!(input instanceof HTMLInputElement) || !total) {
        throw new Error('The scoring cell lost its focus');
      }
      const before = total.textContent;
      performance.clearMarks();
      performance.clearMeasures();
      const painted = new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (total.textContent !== before) {
            observer.disconnect();
            requestAnimationFrame(() => setTimeout(resolve, 0));
          }
        });
        observer.observe(total, { subtree: true, childList: true, characterData: true });
      });
      input.value = typed;
      performance.mark('stat-edit');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await painted;
      performance.mark('row-painted');
      return performance.measure('edit-to-paint', 'stat-edit', 'row-painted').duration;
    }, value);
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
  console.log(`stat edit to painted row: ${JSON.stringify(result)}`);
  await testInfo.attach('table-edit.json', {
    body: JSON.stringify({ ...result, timings }, null, 2),
    contentType: 'application/json',
  });
  expect(timings).toHaveLength(RUNS);
});
