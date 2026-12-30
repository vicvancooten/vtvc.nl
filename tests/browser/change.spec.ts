import { expect, test, type Page } from '@playwright/test';
import { arrived, boxes, movingOnce, next, open, out } from './open-page.ts';
import { name, portrait } from '../profile.ts';

// The browser tests run on the build with made-up values: `pnpm build:made-up`.

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

interface Moment {
  /** How far the record was out of its sleeve. */
  out: number;
  /** What started to move once, and for how many seconds. */
  moving: string[];
  link: string;
  background: string;
}

/**
 * Notes down how things stand at the very moment the Record beside the photo changes: a new cover, a
 * new link, or the record being let out.
 */
async function watch(page: Page) {
  await page.evaluate(() => {
    const moments: Moment[] = [];
    Object.assign(window, { moments });
    new MutationObserver(() => {
      const link = document.querySelector('[data-testid="words"] a')?.getAttribute('href');
      // Without a Record there is nothing to note yet.
      if (!link) return;
      const cover = document.querySelector('[data-testid="cover"]')!.getBoundingClientRect();
      const record = document.querySelector('[data-testid="record"]')!.getBoundingClientRect();
      moments.push({
        out: (record.right - cover.right) / cover.width,
        link,
        moving: document
          .getAnimations()
          .filter((animation) => animation.effect!.getTiming().iterations !== Infinity)
          .map((animation) => {
            const effect = animation.effect as KeyframeEffect;
            const what = effect.target!.closest('[data-testid]')?.getAttribute('data-testid') ?? effect.target!.tagName;
            return `${what} ${Number(effect.getTiming().duration) / 1000}`;
          })
          .sort(),
        background: getComputedStyle(document.body).backgroundColor,
      });
    }).observe(document.querySelector('.aside')!, {
      subtree: true,
      childList: true,
      attributeFilter: ['src', 'href', 'data-record'],
    });
  });
  const moments = () => page.evaluate(() => (window as unknown as { moments: Moment[] }).moments);
  return {
    /** The first moment with the link to this track or album. */
    async change(link: RegExp) {
      await expect.poll(async () => (await moments()).some((moment) => link.test(moment.link))).toBe(true);
      return (await moments()).find((moment) => link.test(moment.link))!;
    },
  };
}

/** The song change: every part of it, with its length in seconds. */
const lively = ['BODY 0.6', 'burst 0.9', 'disc 1.1', 'note-icon 0.6', 'record 0.7', 'sweep 0.75', 'words 0.5'];

const hue = (colour: string) => Number(colour.match(/[\d.]+/g)![2]);
const backgroundColour = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const coverSource = (page: Page) => page.getByTestId('cover').getAttribute('src');

/** Where the things stand that a change must not move. */
async function places(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const found = await boxes({
    words: page.getByRole('heading', { name }),
    links: page.getByRole('link', { name: 'GitHub' }),
    photo: page.getByRole('img', { name: portrait }),
    cover: page.getByTestId('cover'),
    birdLabel: page.getByText('Last bird heard at home'),
    musicLabel: page.getByText(/^(Now playing|Lately)$/),
  });
  const scrolls = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.scrollHeight,
  ]);
  return { ...found, scrolls };
}

test('changes to the next song in one lively move', async ({ page }) => {
  const now = await open(page, 'changing&step=0');
  await arrived(page);
  const before = { places: await places(page), cover: await coverSource(page) };
  const watching = await watch(page);

  now.answer = 'signals=changing&step=1';
  await next(page, now);
  const cut = await watching.change(/made-up-next$/);

  // The cover cut while the record was in its sleeve, and everything set off together from there.
  expect(cut.out).toBeLessThan(0.1);
  expect(cut.moving).toEqual(lively);
  expect(await coverSource(page)).not.toBe(before.cover);

  await arrived(page);
  await expect(page.getByTestId('sweep')).toHaveCount(0);
  expect(hue(await backgroundColour(page))).toBeCloseTo(250, -1);
  expect(await places(page)).toEqual(before.places);
});

for (const situation of ['lately', 'no-record']) {
  test(`treats music starting after ${situation} as a song change`, async ({ page }) => {
    const now = await open(page, situation);
    // With Lately the record peeks out when pointed at, and it has to go in all the same.
    if (situation === 'lately') {
      await page.getByTestId('cover').hover();
      await expect.poll(() => out(page)).toBeGreaterThan(0.1);
    }
    const watching = await watch(page);

    now.answer = 'signals=playing';
    await next(page, now);
    const cut = await watching.change(/track\/made-up$/);

    expect(cut.out).toBeLessThan(0.1);
    expect(cut.moving).toEqual(lively);
    await arrived(page);
  });
}

test('moves calmly to Lately', async ({ page }) => {
  const now = await open(page);
  await arrived(page);
  const before = await places(page);
  const watching = await watch(page);

  now.answer = 'signals=lately';
  await next(page, now);
  const cut = await watching.change(/album/);

  // The record is in when the cover cuts, and then only the colour moves.
  expect(cut.out).toBeLessThan(0.02);
  expect(cut.moving).toEqual(['BODY 0.6']);
  await expect.poll(() => movingOnce(page)).toBe(0);
  expect(hue(await backgroundColour(page))).toBeCloseTo(230, -1);
  expect(await out(page)).toBeLessThanOrEqual(0);
  expect(await places(page)).toEqual(before);
});

test('changes only the text for a new song with the same cover', async ({ page }) => {
  const now = await open(page, 'changing&step=1');
  await arrived(page);
  const before = { cover: await coverSource(page), colour: await backgroundColour(page) };
  const watching = await watch(page);

  now.answer = 'signals=changing&step=2';
  await next(page, now);
  const change = await watching.change(/made-up-after$/);

  expect(change.moving).toEqual([]);
  expect(change.out).toBeGreaterThan(0.25);
  await expect(page.getByText('Sprocket Lullaby', { exact: true })).toBeVisible();
  expect(await coverSource(page)).toBe(before.cover);
  expect(await backgroundColour(page)).toBe(before.colour);
});

test('ends with the latest values when another song starts during a change', async ({ page }) => {
  const now = await open(page, 'changing&step=0');
  await arrived(page);
  const before = { places: await places(page), cover: await coverSource(page), colour: await backgroundColour(page) };

  now.answer = 'signals=changing&step=1';
  await next(page, now);
  await expect(page.getByTestId('sweep')).toHaveCount(1);
  now.answer = 'signals=changing&step=0';
  await next(page, now);

  await expect(page.getByRole('link', { name: 'Marbelune Drizzle' })).toBeVisible();
  await arrived(page);
  await expect(page.getByTestId('sweep')).toHaveCount(0);
  expect(await coverSource(page)).toBe(before.cover);
  await expect.poll(() => backgroundColour(page)).toBe(before.colour);
  expect(await places(page)).toEqual(before.places);
});

test('ends with the latest values when a change arrives as the record first comes out', async ({ page }) => {
  // The first request is answered at once, within the half second the record waits.
  await page.route(
    (url) => url.pathname === '/signals',
    async (route) => {
      const url = new URL(route.request().url());
      url.search = 'signals=lately';
      await route.fulfill({ response: await route.fetch({ url: url.href }) });
    },
  );
  await page.goto('/?signals=playing');

  await expect(page.getByText('Lately', { exact: true })).toBeVisible();
  await expect.poll(() => movingOnce(page)).toBe(0);
  expect(await out(page)).toBeLessThanOrEqual(0);
  expect(hue(await backgroundColour(page))).toBeCloseTo(230, -1);
});

test('slides a later peek after the Record went away before it came out', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  let situation = 'no-record';
  await page.route(
    (url) => url.pathname === '/signals',
    async (route) => {
      const url = new URL(route.request().url());
      url.search = `signals=${situation}`;
      await route.fulfill({ response: await route.fetch({ url: url.href }) });
    },
  );
  await page.goto('/?signals=playing');
  // The first request, well within the half second the record waits.
  await page.clock.runFor(1);
  await expect(page.getByTestId('cover')).toHaveCount(0);

  situation = 'lately';
  await page.clock.runFor(15_000);

  await expect(page.getByText('Lately', { exact: true })).toBeVisible();
  await expect(page.getByTestId('record')).toHaveCSS('transition-duration', '0.8s');
});

test('lets the record out by itself, half a second after the first load', async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/?signals=playing');

  // The text and the colour are there at once, and the record waits in its sleeve.
  await expect(page.getByRole('link', { name: 'Marbelune Drizzle' })).toBeVisible();
  expect(hue(await backgroundColour(page))).toBeCloseTo(355, -1);
  expect(await out(page)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  const watching = await watch(page);

  await page.clock.runFor(499);
  expect(await out(page)).toBeLessThanOrEqual(0);
  await page.clock.runFor(1);
  const letOut = await watching.change(/track/);

  // The flourish of a song change, without the sweep and with the text already there.
  expect(letOut.moving).toEqual(['burst 0.9', 'disc 1.1', 'note-icon 0.6', 'record 0.7']);
  await arrived(page);
});

test('loads the next cover before the change starts', async ({ page }) => {
  const now = await open(page);
  await arrived(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let wanted = false;
  await page.route('**/slow-cover', async (route) => {
    wanted = true;
    await held;
    await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
  });
  await page.route(
    (url) => url.pathname === '/signals',
    async (route) => {
      const url = new URL(route.request().url());
      url.search = 'signals=changing&step=1';
      const body = await (await route.fetch({ url: url.href })).text();
      await route.fulfill({ contentType: 'text/html', body: body.replace(/src="data:[^"]*"/, 'src="/slow-cover"') });
    },
  );

  await page.clock.fastForward('00:15');
  await expect.poll(() => wanted).toBe(true);
  // Time for a change to start, if the page didn't wait.
  await page.clock.fastForward('00:02');
  await expect(page.getByRole('link', { name: 'Marbelune Drizzle' })).toBeVisible();
  expect(await movingOnce(page)).toBe(0);
  expect(await out(page)).toBeGreaterThan(0.25);
  expect(now.asked).toBe(1);

  release();
  await expect(page.getByRole('link', { name: 'Kitestring Vellamy' })).toBeVisible();
  await expect(page.getByTestId('cover')).toHaveAttribute('src', '/slow-cover');
});

test('simply swaps the values with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = await open(page, 'changing&step=0');
  const watching = await watch(page);

  now.answer = 'signals=changing&step=1';
  await next(page, now);
  const change = await watching.change(/made-up-next$/);

  expect(change.moving).toEqual([]);
  expect(change.out).toBeGreaterThan(0.25);
  expect(hue(change.background)).toBeCloseTo(250, -1);
  await expect(page.getByTestId('sweep')).toHaveCount(0);
});
