import { expect, test, type Locator } from '@playwright/test';
import { city, employer, links, name, portrait, role, spelled } from '../profile.ts';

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

test('puts everything in one column on a phone: photo, words, record, music and then the bird', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  // With the record out of its sleeve at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');

  const column = [
    page.getByRole('img', { name: portrait }),
    page.getByRole('heading', { name }),
    page.getByRole('link', { name: 'GitHub' }),
    page.getByTestId('cover'),
    page.getByRole('link', { name: 'Marbelune Drizzle' }),
    page.getByRole('button', { name: 'Make the bird chirp' }),
  ];
  let below = 0;
  for (const part of column) {
    const box = (await part.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(below);
    below = box.y + box.height;
  }

  const middle = async (part: Locator) => {
    const box = (await part.boundingBox())!;
    return box.x + box.width / 2;
  };
  for (const part of [column[0]!, column[1]!, column[4]!, column[5]!]) expect(await middle(part)).toBeCloseTo(195, 0);
  // The cover and the record beside it sit in the middle together.
  const cover = (await page.getByTestId('cover').boundingBox())!;
  const record = (await page.getByTestId('record').boundingBox())!;
  expect((cover.x + record.x + record.width) / 2).toBeCloseTo(195, -1);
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

  await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', links.linkedin);
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', links.github);
});

test('loads its photo and font from the site itself, and nothing from elsewhere', async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) elsewhere.push(request.url());
  });
  await page.goto('/');

  const photo = page.getByRole('img', { name: portrait });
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

    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.getByText(`${role} at ${employer}, ${city}`)).toBeVisible();
    await expect(page.getByText(spelled)).toBeVisible();
  });
});
