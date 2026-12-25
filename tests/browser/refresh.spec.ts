import { expect, test, type Page } from '@playwright/test';

// The browser tests run on the build with made-up values: `pnpm build:made-up`.

const second = 1000;

/**
 * Opens the page on a clock of our own. Every request for new values is counted, and answered with
 * the made-up situation that `now.answer` names at that moment.
 */
async function open(page: Page, situation = 'playing') {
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
  await page.clock.runFor(1); // The first request is planned for right away.
  await expect.poll(() => now.asked).toBe(1);
  await settle(page);
  return now;
}

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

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
async function settle(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { planned: Set<number> }).planned.size)).toBe(1);
}

/** Lets the time until the next request pass, and waits for what it brings. */
async function next(page: Page, now: { asked: number }, wait = 15 * second) {
  const before = now.asked;
  await page.clock.fastForward(wait);
  await expect.poll(() => now.asked).toBe(before + 1);
  await settle(page);
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

const backgroundColour = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** Where the things stand that new values must not move. */
async function places(page: Page) {
  const boxes: Record<string, number[]> = {};
  for (const [name, element] of Object.entries({
    words: page.getByRole('heading', { name: 'Vic van Cooten' }),
    photo: page.getByRole('img', { name: 'Portrait of Vic van Cooten' }),
    cover: page.getByTestId('cover'),
    birdIcon: page.getByTestId('bird-icon'),
    birdLabel: page.getByText('Last bird heard at home'),
    noteIcon: page.getByTestId('note-icon'),
    musicLabel: page.getByText(/^(Now playing|Lately)$/),
  })) {
    const box = (await element.boundingBox())!;
    boxes[name] = [box.x, box.y].map(Math.round);
  }
  return boxes;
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
  await expect(page).toHaveTitle('Vic van Cooten, Software Lead');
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

test('lets a Signal appear and disappear', async ({ page }) => {
  const now = await open(page, 'empty');
  const inOrder = `
    - img "Portrait of Vic van Cooten"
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
