import { expect, test, type Page } from '@playwright/test';
import { boxes, next, open, second, settle } from './open-page.ts';
import { name, portrait, title } from '../profile.ts';

// The browser tests run on the build with made-up values: `pnpm build:made-up`.

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

const backgroundColour = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Where the things stand that new values must not move. */
async function places(page: Page) {
  return boxes({
    words: page.getByRole('heading', { name }),
    photo: page.getByRole('img', { name: portrait }),
    cover: page.getByTestId('cover'),
    birdIcon: page.getByTestId('bird-icon'),
    birdLabel: page.getByText('Last bird heard at home'),
    noteIcon: page.getByTestId('note-icon'),
    musicLabel: page.getByText(/^(Now playing|Lately)$/),
    spotify: page.getByRole('img', { name: 'Spotify' }),
  });
}

test('shows a new song by itself: title, artist, cover, colour and link', async ({ page }) => {
  // Places at rest: the icons nod while music plays.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = await open(page, 'changing&step=0');
  await page.evaluate(() => document.fonts.ready);
  const before = { places: await places(page), colour: await backgroundColour(page) };
  const cover = await page.getByTestId('cover').getAttribute('src');

  now.answer = 'signals=changing&step=1';
  await next(page, now);

  await expect(page.getByRole('link', { name: 'Kitestring Vellamy' })).toHaveAttribute('href', /made-up-next$/);
  await expect(page.getByText('Oddny Brackwater')).toBeVisible();
  await expect(page.getByText('Marbelune Drizzle')).toHaveCount(0);
  expect(await page.getByTestId('cover').getAttribute('src')).not.toBe(cover);
  expect(await backgroundColour(page)).not.toBe(before.colour);
  expect(await places(page)).toEqual(before.places);
  await expect(page).toHaveTitle(title);
  // Nothing is announced: the new values are in no live region, and "Copied" has nothing to say.
  await expect(page.locator('.aside').locator('[aria-live], [role="status"], [role="alert"]')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('');
});

test('moves nothing as the made-up values change', async ({ page }) => {
  // Places at rest: the icons nod while music plays.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = await open(page, 'changing&step=0');
  await page.evaluate(() => document.fonts.ready);
  const before = await places(page);

  for (const [step, text] of [
    [1, 'Kitestring Vellamy'],
    [2, 'Sprocket Lullaby'],
    [3, 'Teatime on Orvathe'],
    [4, 'Blackbird'],
    [0, 'Marbelune Drizzle'],
  ] as const) {
    now.answer = `signals=changing&step=${step}`;
    await next(page, now);
    await expect(page.getByRole('link', { name: text })).toBeVisible();
    expect(await places(page), `step ${step}`).toEqual(before);
  }

  now.answer = 'signals=long';
  await next(page, now);
  await expect(page.getByRole('link', { name: 'Greater White-fronted Goose' })).toBeVisible();
  expect(await places(page), 'very long values').toEqual(before);
});

test('keeps the focus on the bird while the species today come and go', async ({ page }) => {
  const now = await open(page, 'no-species-today');
  const bird = page.getByRole('link', { name: 'Robin' });
  await bird.focus();

  now.answer = 'signals=playing';
  await next(page, now);
  await expect(page.getByText('14 species today')).toBeVisible();
  await expect(bird).toBeFocused();

  now.answer = 'signals=no-species-today';
  await next(page, now);
  await expect(page.getByText('species today')).toHaveCount(0);
  await expect(bird).toBeFocused();
});

test('counts the pace from when a request began, however slow the answer', async ({ page }) => {
  const now = await open(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  let waiting = false;
  await page.route(
    (url) => url.pathname === '/signals',
    async (route) => {
      waiting = true;
      await held;
      await route.fallback();
    },
    { times: 1 },
  );

  await page.clock.fastForward(15 * second);
  await expect.poll(() => waiting).toBe(true);
  await page.clock.fastForward(8 * second);
  answer();
  await expect.poll(() => now.asked).toBe(2);
  await settle(page);

  await next(page, now, 7 * second);
});

test('lets a Signal appear and disappear', async ({ page }) => {
  const now = await open(page, 'empty');
  const inOrder = `
    - img "${portrait}"
    - paragraph:
      - text: Last bird heard at home
      - link "Robin"
      - text: 14 species today
    - text: Now playing
    - link "Marbelune Drizzle"
    - text: The Quillopods
    - img "Spotify"
  `;

  now.answer = 'signals=no-birds';
  await next(page, now);
  await expect(page.getByText('Now playing')).toBeVisible();
  await expect(page.getByTestId('bird-icon')).toHaveCount(0);

  now.answer = 'signals=playing';
  await next(page, now);
  await expect(page.getByRole('main')).toMatchAriaSnapshot(inOrder);

  now.answer = 'signals=empty';
  await next(page, now);
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(1);
  await expect(page.getByTestId('cover')).toHaveCount(0);
  await expect(page.getByTestId('bird-icon')).toHaveCount(0);
});

test('underlines a link that arrived with new values', async ({ page }) => {
  const now = await open(page, 'empty');

  now.answer = 'signals=playing';
  await next(page, now);

  for (const name of ['Robin', 'Marbelune Drizzle']) {
    const link = page.getByRole('link', { name });
    await expect(link).toHaveCSS('background-size', '0px 2px');
    await link.hover();
    await expect(link).toHaveCSS('background-size', '100% 2px');
  }
});

test('keeps what it shows when an answer fails or cannot be read', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  const now = await open(page);
  const before = await page.getByRole('main').innerText();

  for (const answer of ['offline', 'broken', 'unreadable']) {
    now.answer = answer;
    await next(page, now);
    expect(await page.getByRole('main').innerText(), answer).toBe(before);
  }

  // And it goes on asking.
  now.answer = 'signals=lately';
  await next(page, now);
  await expect(page.getByText('Lately', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('keeps the Record as it was when the next cover cannot be loaded', async ({ page }) => {
  const now = await open(page);
  await page.route('**/no-such-cover', (route) => route.abort());
  await page.unroute((url) => url.pathname === '/signals');
  await page.route(
    (url) => url.pathname === '/signals',
    async (route) => {
      now.asked++;
      const url = new URL(route.request().url());
      url.search = 'signals=changing&step=4';
      const body = await (await route.fetch({ url: url.href })).text();
      await route.fulfill({ contentType: 'text/html', body: body.replace(/src="data:[^"]*"/, 'src="/no-such-cover"') });
    },
  );

  await next(page, now);

  await expect(page.getByRole('link', { name: 'Blackbird' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Marbelune Drizzle' })).toBeVisible();
  await expect(page.getByText('Now playing')).toBeVisible();
});

test('starts and stops moving with the music', async ({ page }) => {
  const now = await open(page, 'lately');
  const animations = () =>
    page.evaluate(() =>
      document.getAnimations().flatMap((animation) => {
        const name = (animation as CSSAnimation).animationName ?? '';
        const seconds = Number(animation.effect!.getTiming().duration) / 1000;
        return /bump|nod/.test(name) ? [{ seconds, start: animation.startTime }] : [];
      }),
    );
  expect(await animations()).toEqual([]);

  // A song at 90 BPM starts, and the bird turns up only after that.
  now.answer = 'signals=no-birds';
  await next(page, now);
  now.answer = 'signals=changing&step=1';
  await next(page, now);

  await expect(page.getByTestId('bird-icon')).toBeVisible();
  await expect.poll(async () => (await animations()).map((one) => one.seconds)).toEqual(Array(3).fill(60 / 90));
  expect(new Set((await animations()).map((one) => one.start)).size).toBe(1);

  now.answer = 'signals=lately';
  await next(page, now);
  await expect.poll(animations).toEqual([]);
});

test('keeps focus on a link when its values change', async ({ page }) => {
  const now = await open(page);
  await page.getByRole('link', { name: 'Marbelune Drizzle' }).focus();

  now.answer = 'signals=changing&step=1';
  await next(page, now);

  await expect(page.getByRole('link', { name: 'Kitestring Vellamy' })).toBeFocused();
});

test('asks every 15 seconds, and once a minute after 10 minutes', async ({ page }) => {
  const now = await open(page);

  await page.clock.fastForward(14 * second);
  expect(now.asked).toBe(1);
  await next(page, now, second);
  await next(page, now);

  await page.clock.fastForward('11:00');
  await expect.poll(() => now.asked).toBe(4);
  await settle(page);
  await page.clock.fastForward(59 * second);
  expect(now.asked).toBe(4);
  await next(page, now, second);
});

test('asks nothing while hidden, and again on return when its values are old', async ({ page }) => {
  const now = await open(page);

  // Back soon: the values are still fresh, so the usual pace goes on.
  await setHidden(page, true);
  await page.clock.fastForward(5 * second);
  await setHidden(page, false);
  await settle(page);
  expect(now.asked).toBe(1);
  await next(page, now, 10 * second);

  await setHidden(page, true);
  await page.clock.fastForward('05:00');
  expect(now.asked).toBe(2);
  await setHidden(page, false);
  await page.clock.runFor(1); // Right away.
  await expect.poll(() => now.asked).toBe(3);
});

const focus = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

test('asks again when the window gets the focus and its values are old', async ({ page }) => {
  const now = await open(page);

  // Fresh values: nothing is asked for.
  await page.clock.fastForward(5 * second);
  await focus(page);
  await settle(page);
  expect(now.asked).toBe(1);
  await next(page, now, 10 * second);

  // At the slow pace, with values that are 20 seconds old.
  await page.clock.fastForward('11:00');
  await expect.poll(() => now.asked).toBe(3);
  await settle(page);
  await page.clock.fastForward(20 * second);
  expect(now.asked).toBe(3);
  await focus(page);
  await page.clock.runFor(1); // Right away.
  await expect.poll(() => now.asked).toBe(4);
  await settle(page);

  // And often again from then on.
  await next(page, now);
});

test('gives up on a cover that never arrives, and goes on asking', async ({ page }) => {
  const now = await open(page);
  let wanted = false;
  await page.route('**/endless-cover', () => void (wanted = true));
  await page.route(
    (url) => url.pathname === '/signals',
    async (route) => {
      now.asked++;
      const url = new URL(route.request().url());
      url.search = 'signals=changing&step=4';
      const body = await (await route.fetch({ url: url.href })).text();
      await route.fulfill({ contentType: 'text/html', body: body.replace(/src="data:[^"]*"/, 'src="/endless-cover"') });
    },
  );

  await page.clock.fastForward(15 * second);
  await expect.poll(() => wanted).toBe(true);
  // The bird doesn't wait for the cover.
  await expect(page.getByRole('link', { name: 'Blackbird' })).toBeVisible();

  await page.clock.fastForward(10 * second);
  await settle(page);
  await expect(page.getByRole('link', { name: 'Marbelune Drizzle' })).toBeVisible();
  await page.clock.fastForward(15 * second);
  await expect.poll(() => now.asked).toBe(3);
});
