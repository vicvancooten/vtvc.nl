/** The Connect page of previews and local development, which shows made-up values. */
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name });

/** Every request that leaves the site, which a preview must never make. */
function watchElsewhere(page: Page, baseURL: string) {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== new URL(baseURL).origin) elsewhere.push(request.url());
  });
  return elsewhere;
}

test('shows every step with made-up values, without ever starting a real login', async ({ page, baseURL }) => {
  const elsewhere = watchElsewhere(page, baseURL!);

  await page.goto('/connect');
  await expect(button(page, 'Disconnect')).toHaveCount(0);
  await button(page, 'Connect Spotify').click();

  await expect(page.getByRole('link', { name: 'Marbelune Drizzle · The Quillopods' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Teatime on Orvathe · Fennick Mollusco' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: /^Add a reminder for \d/ }).click();
  expect((await download).suggestedFilename()).toBe('spotify-login.ics');

  await button(page, 'Disconnect').click();
  await expect(page.getByRole('status')).toHaveText('Disconnected. The login and all Spotify data are deleted.');
  await expect(button(page, 'Connect Spotify')).toBeVisible();
  expect(elsewhere).toEqual([]);
});

for (const [result, said] of [
  ['refused', "That Spotify account isn't the one for this site. Nothing changed."],
  ['failed', "Signing in didn't work, and nothing changed. Try again."],
] as const) {
  test(`can show a sign-in that was ${result}`, async ({ page }) => {
    await page.goto(`/connect?result=${result}`);

    await expect(page.getByRole('status')).toHaveText(said);
  });
}

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/connect?connect=signed-in');

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
