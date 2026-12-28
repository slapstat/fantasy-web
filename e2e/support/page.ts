import { expect, type Page } from '@playwright/test';

/**
 * Waits until the page holds still: nothing in flight, no loading indicator left, and the page's
 * text the same across two reads. A page that draws its table in two passes, or swaps a skeleton
 * for its content, is read only once it has stopped.
 */
const WAITING = [
  'app-loading-indicator:visible',
  // A page on the design system draws skeletons in a named status. The design-system page shows
  // skeletons of its own for good, outside one.
  '[role="status"]:has([data-slot="skeleton"]):visible',
].join(', ');

export async function settled(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('app-root')).toBeAttached();
  await expect(page.locator(WAITING)).toHaveCount(0, { timeout: 20_000 });
  // Never equal to a first read, so a page that has drawn nothing yet is not taken as settled.
  let previous: string | undefined;
  await expect
    .poll(
      async () => {
        const now = await page.locator('body').innerText();
        const same = now === previous;
        previous = now;
        return same;
      },
      { intervals: [250, 400, 400, 800], timeout: 15_000 },
    )
    .toBe(true);
  // Web fonts are refused, so this resolves at once; it is here for a run that allows them.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
