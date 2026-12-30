import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { name } from '../profile.ts';

test('serves a share image of 1200 by 630 in CV green', async ({ request }) => {
  const response = await request.get('/share.jpg');

  expect(response.headers()['content-type']).toBe('image/jpeg');
  const image = await response.body();
  const { width, height } = await sharp(image).metadata();
  expect([width, height]).toEqual([1200, 630]);
  // Cut out first: sharp's stats are about the picture it was given.
  const cutOut = await sharp(image).extract({ left: 0, top: 0, width: 8, height: 8 }).toBuffer();
  const corner = await sharp(cutOut).stats();
  // #2c5a48, give or take what JPEG makes of it.
  [0x2c, 0x5a, 0x48].forEach((value, channel) => {
    expect(Math.abs(corner.channels[channel]!.mean - value)).toBeLessThan(4);
  });
});

/** Shows an icon large and says what colour its rounded square is, left of the V. */
async function colourOfIcon(page: Page, address: string) {
  await page.setViewportSize({ width: 320, height: 320 });
  await page.goto(address);
  const spot = await page.screenshot({ clip: { x: 20, y: 160, width: 4, height: 4 } });
  const [red, green, blue] = (await sharp(spot).stats()).channels.map((channel) => Math.round(channel.mean));
  return [red, green, blue];
}

for (const [colorScheme, colour] of [
  ['light', [0x2c, 0x5a, 0x48]],
  ['dark', [0x9f, 0xd0, 0xb9]],
] as const) {
  test(`has a ${colorScheme === 'light' ? 'green' : 'pale green'} icon on ${colorScheme} tabs`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const address = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute('href');

    expect(await colourOfIcon(page, address!)).toEqual(colour);
  });
}

test("has a green icon for a browser that can't switch", async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="icon"][sizes="32x32"]')).toHaveAttribute('href', '/favicon.ico');

  // An .ico holding one PNG: the picture starts after the 22 bytes that describe it.
  const icon = (await (await request.get('/favicon.ico')).body()).subarray(22);
  const [red, green, blue] = await sharp(icon).extract({ left: 2, top: 16, width: 1, height: 1 }).raw().toBuffer();
  expect([red, green, blue]).toEqual([0x2c, 0x5a, 0x48]);
});

// Whether a browser then offers to install it can't be asked of the headless one the tests use.
test('gives a browser what it needs to install the site as an app', async ({ page, request }) => {
  await page.goto('/');
  const browser = await page.context().newCDPSession(page);

  const { url, errors } = await browser.send('Page.getAppManifest');
  expect(new URL(url).pathname).toBe('/manifest.webmanifest');
  expect(errors).toEqual([]);
  const manifest = await (await request.get(url)).json();
  expect(manifest).toMatchObject({ name, start_url: '/', display: 'standalone' });
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const [address, size] of [
    ...manifest.icons.map((icon: { src: string; sizes: string }) => [icon.src, Number.parseInt(icon.sizes, 10)]),
    [apple, 180],
  ]) {
    const picture = await sharp(await (await request.get(address)).body()).metadata();
    expect([picture.width, picture.height], address).toEqual([size, size]);
  }
});

test('leads a visitor who followed a wrong link home', async ({ page }) => {
  const response = await page.goto('/nothing-here');

  expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading')).toHaveText("This page doesn't exist.");
  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
});
