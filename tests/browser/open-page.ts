/** An open page on a clock of our own, whose requests for new values a test answers. */
import { expect, type Page } from '@playwright/test';

export const second = 1000;

/**
 * Opens the page on a clock of our own. Every request for new values is counted, and answered with
 * the made-up situation that `now.answer` names at that moment.
 */
export async function open(page: Page, situation = 'playing') {
  const now = { answer: `signals=${situation}` as string | 'broken' | 'offline' | 'unreadable', asked: 0 };
  await page.clock.install();
  await page.route(
    (url) => url.pathname === '/signals',
    async (route) => {
      now.asked++;
      if (now.answer === 'offline') return route.abort();
      if (now.answer === 'broken') return route.fulfill({ status: 500, body: '<div data-signals></div>' });
      if (now.answer === 'unreadable') return route.fulfill({ contentType: 'text/html', body: '<p>Sign in to Wi-Fi' });
      const url = new URL(route.request().url());
      url.search = now.answer;
      return route.fulfill({ response: await route.fetch({ url: url.href }) });
    },
  );
  await page.goto(`/?signals=${situation}`);
  await expect.poll(() => now.asked).toBe(1);
  await settle(page);
  return now;
}

/** Waits until the page has dealt with its first answer and has planned its next request. */
export const settle = (page: Page) => page.waitForLoadState('networkidle');

/** Lets the time until the next request pass, and waits for what it brings. */
export async function next(page: Page, now: { asked: number }, wait: number | string = 15 * second) {
  const before = now.asked;
  const request = page.waitForRequest((sent) => new URL(sent.url()).pathname === '/signals');
  await page.clock.fastForward(wait);
  // Until the answer is in the page, or has failed, the next request isn't planned.
  const response = await (await request).response();
  await response?.finished();
  await page.evaluate(() => {});
  expect(now.asked).toBe(before + 1);
}

/** How far the record reaches beyond its sleeve, as a part of the cover's width. */
export async function out(page: Page) {
  const cover = (await page.getByTestId('cover').boundingBox())!;
  const record = (await page.getByTestId('record').boundingBox())!;
  return (record.x + record.width - cover.x - cover.width) / cover.width;
}

/** What moves once, as opposed to what goes on as long as music plays. */
export const movingOnce = (page: Page) =>
  page.evaluate(
    () => document.getAnimations().filter((animation) => animation.effect!.getTiming().iterations !== Infinity).length,
  );

/** Waits until the record has come out, as it does by itself after the first load with music. */
export async function arrived(page: Page) {
  await expect.poll(() => out(page)).toBeGreaterThan(0.25);
  await expect.poll(() => movingOnce(page)).toBe(0);
}
