import { expect, test } from '@playwright/test';

for (const [width, height] of [
  [1280, 640],
  [1440, 742],
  [1920, 960],
] as const) {
  test(`fits a ${width}×${height} laptop without a scroll bar`, async ({ page }) => {
    // signals.spec.ts does the same for every other situation.
    await page.setViewportSize({ width, height });
    await page.goto('/');

    const size = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
    ]);
    expect(size).toEqual([width, height]);
  });
}

test('shows the text first and then the photo on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/');

  const links = await page.getByRole('link', { name: 'GitHub' }).boundingBox();
  const photo = await page.getByRole('img', { name: 'Portrait of Vic van Cooten' }).boundingBox();
  expect(photo!.y).toBeGreaterThan(links!.y + links!.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

for (const [colorScheme, background, text] of [
  // The spec's lightness, with the hue and chroma of CV green (#2c5a48).
  ['light', 0.92, 0.27],
  ['dark', 0.19, 0.91],
] as const) {
  test(`is ${colorScheme} when the system is`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    // With no music playing, the page is CV green.
    await page.goto('/?signals=empty');

    const colours = await page.evaluate(() => {
      const { backgroundColor, color } = getComputedStyle(document.body);
      return [backgroundColor, color].map((value) => {
        const [lightness, , hue] = value.match(/[\d.]+/g)!.map(Number);
        return { lightness, hue };
      });
    });
    expect(colours[0]!.lightness).toBeCloseTo(background, 2);
    expect(colours[1]!.lightness).toBeCloseTo(text, 2);
    for (const { hue } of colours) expect(hue).toBeCloseTo(165, -1);
  });
}

test('links to LinkedIn and GitHub', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', /^https:\/\/www\.linkedin\.com\/in\//);
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/vicvancooten');
});

test('loads its photo and font from the site itself, and nothing from elsewhere', async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) elsewhere.push(request.url());
  });
  await page.goto('/');

  const photo = page.getByRole('img', { name: 'Portrait of Vic van Cooten' });
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((font) => font.status === 'loaded').length;
  });
  expect(fonts).toBeGreaterThan(0);
  expect(elsewhere).toEqual([]);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the text and how to reach Vic', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Vic van Cooten' })).toBeVisible();
    await expect(page.getByText('Software Lead at Valona Intelligence, Utrecht')).toBeVisible();
    await expect(page.getByText('Email me: hi [at] vtvc.nl')).toBeVisible();
  });
});
