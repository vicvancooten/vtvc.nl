import { expect, test, type Page } from '@playwright/test';
import { arrived, next, open } from './open-page.ts';

// The colour of the browser's own bars, which should be the page's background.

test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

/** The theme colour that counts now and the page's background, both as red, green and blue. */
const colours = (page: Page) =>
  page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d')!;
    const pixel = (colour: string) => {
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data.join();
    };
    const [meta, ...others] = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].filter(
      (one) => matchMedia(one.media).matches,
    );
    if (!meta || others.length) throw new Error('One theme colour has to count');
    return { theme: pixel(meta.content), background: pixel(getComputedStyle(document.body).backgroundColor) };
  });

async function expectMatch(page: Page, message: string) {
  await expect
    .poll(async () => {
      const { theme, background } = await colours(page);
      return theme === background || `theme ${theme}, background ${background}`;
    }, message)
    .toBe(true);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has the page's background as theme colour, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const address of ['/', '/?signals=lately', '/?signals=colourless', '/?signals=empty', '/?hue=100', '/?hue=30&strength=0.4', '/no-such-page', '/connect']) {
      await page.goto(address);
      await expectMatch(page, address);
    }
  });

  test(`keeps the theme colour with the music, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const now = await open(page, 'changing&step=0');
    await arrived(page);

    // A new song with its sweep, one with the same cover, Lately, and music again.
    for (const step of [1, 2, 3, 0]) {
      now.answer = `signals=changing&step=${step}`;
      await next(page, now);
      await expect(page.getByTestId('sweep')).toHaveCount(0);
      await expectMatch(page, `step ${step}`);
    }
  });
}

test('keeps the old theme colour until the next one has swept over the page', async ({ page }) => {
  const now = await open(page, 'changing&step=0');
  await arrived(page);
  const before = (await colours(page)).theme;

  // Noted down at the moment the sweep turns up.
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('.wash')) return;
      observer.disconnect();
      const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
      Object.assign(window, { during: metas.map((meta) => meta.content) });
    }).observe(document.body, { childList: true });
  });
  const contents = () => page.locator('meta[name="theme-color"]').evaluateAll((all) => all.map((meta) => meta.getAttribute('content')));
  const started = await contents();

  now.answer = 'signals=changing&step=1';
  await next(page, now);
  await expect.poll(() => page.evaluate(() => (window as unknown as { during?: string[] }).during)).toEqual(started);
  await expect(page.getByTestId('sweep')).toHaveCount(0);
  await expectMatch(page, 'after the sweep');
  expect((await colours(page)).theme).not.toBe(before);
});

test('follows a switch between light and dark in an open page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const now = await open(page, 'changing&step=0');
  now.answer = 'signals=changing&step=1';
  await next(page, now);
  await expect(page.getByTestId('sweep')).toHaveCount(0);

  await page.emulateMedia({ colorScheme: 'dark' });
  await expectMatch(page, 'dark');
});

test('keeps the theme colour with a background that is fading', async ({ page }) => {
  const now = await open(page);
  await arrived(page);
  const before = (await colours(page)).theme;

  // The fade stops halfway, so that there is time to look.
  await page.evaluate(() => {
    const animate = document.body.animate.bind(document.body);
    document.body.animate = (...given) => {
      const fade = animate(...given);
      fade.pause();
      fade.currentTime = 300;
      return fade;
    };
  });
  const fading = () => page.evaluate(() => document.body.getAnimations().length);

  now.answer = 'signals=lately';
  await next(page, now);
  await expect.poll(fading).toBe(1);
  await page.clock.runFor(50);
  await expectMatch(page, 'halfway');
  const halfway = (await colours(page)).theme;
  expect(halfway).not.toBe(before);

  await page.evaluate(() => document.body.getAnimations().forEach((fade) => fade.finish()));
  await page.clock.runFor(50);
  await expectMatch(page, 'faded');
  expect((await colours(page)).theme).not.toBe(halfway);
});
