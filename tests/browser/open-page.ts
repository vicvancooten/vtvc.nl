/** An open page on a clock of our own, whose requests for new values a test answers. */
import { expect, type Locator, type Page } from '@playwright/test';

export const second = 1000;

/**
 * Opens the page on a clock of our own. Every request for new values is counted, and answered with
 * the made-up situation that `now.answer` names at that moment.
 */
export async function open(page: Page, situation = 'playing') {
  const now = { answer: `signals=${situation}` as string | 'broken' | 'offline' | 'unreadable', asked: 0 };
  // The clock stands still, however slow the machine is: time passes only when a test says so.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(second);
  await watchPlans(page);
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
  // The first request is planned for right away, and half a second later the record comes out.
  await page.clock.runFor(500);
  await expect.poll(() => now.asked).toBe(1);
  await settle(page);
  return now;
}

/**
 * Keeps count, on top of the clock, of the requests that the page has planned and not yet sent. They
 * are its only timers that hand nothing to what they call.
 */
const watchPlans = (page: Page) =>
  page.addInitScript(() => {
    const planned = new Set<number>();
    const { setTimeout, clearTimeout } = window;
    window.setTimeout = ((run: () => void, wait?: number, ...given: unknown[]) => {
      if (given.length) return setTimeout(run, wait, ...given);
      const id = setTimeout(() => {
        planned.delete(id);
        run();
      }, wait);
      planned.add(id);
      return id;
    }) as typeof window.setTimeout;
    window.clearTimeout = ((id: number) => {
      planned.delete(id);
      clearTimeout(id);
    }) as typeof window.clearTimeout;
    Object.assign(window, { planned });
  });

/** Waits until the page has dealt with the answer and has planned its next request. */
export async function settle(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { planned: Set<number> }).planned.size)).toBe(1);
}

/** Lets the time until the next request pass, and waits for what it brings. */
export async function next(page: Page, now: { asked: number }, wait = 15 * second) {
  const before = now.asked;
  await page.clock.fastForward(wait);
  await expect.poll(() => now.asked).toBe(before + 1);
  await settle(page);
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

/** Where each of these things stands and how large it is, for those that are on the page. */
export async function boxes(things: Record<string, Locator>) {
  const found: Record<string, number[]> = {};
  for (const [name, thing] of Object.entries(things)) {
    if (!(await thing.count())) continue;
    // To whole pixels: text of another height can move a centred icon by a fraction of one.
    const box = (await thing.boundingBox())!;
    found[name] = [box.x, box.y, box.width, box.height].map(Math.round);
  }
  return found;
}
