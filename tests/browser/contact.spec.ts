import { expect, test, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { address, name, spelled } from '../profile.ts';

// Committing the CV file publishes it, which puts its button first on the page.
const published = existsSync(new URL('../../content/cv.yaml', import.meta.url));

const emailLink = (page: Page) => page.getByRole('link', { name: 'Email me' });
const copyButton = (page: Page) => page.getByRole('button', { name: 'Copy email address' });

/** Where every action and paragraph is on the page, however far it is scrolled, to see that nothing moved. */
const layout = (page: Page) =>
  page.locator('h1, p, a, button, img').evaluateAll((elements) =>
    // What has no box, such as a hidden button, is nowhere, scrolled or not.
    elements.filter((element) => element.getClientRects().length).map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      // A click scrolls to a button that is out of view, which moves nothing on the page.
      return [x + scrollX, y + scrollY, width, height];
    }),
  );

test('opens an email to Vic from "Email me"', async ({ page }) => {
  await page.goto('/');

  await expect(emailLink(page)).toHaveAttribute('href', `mailto:${address}`);
});

test('sends the address to the browser only in two halves', async ({ page }) => {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    if (/html|javascript/.test(response.headers()['content-type'] ?? '')) bodies.push(response.text());
  });
  await page.goto('/', { waitUntil: 'networkidle' });

  expect((await Promise.all(bodies)).join()).not.toContain(address);
});

test('copies the address and says so, without moving anything', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const before = await layout(page);

  await copyButton(page).click();

  await expect(page.getByRole('status')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
  expect(await layout(page)).toEqual(before);
  await expect(page.getByRole('status')).toHaveText('');
});

test('shows the address, ready to copy, when the browser refuses', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('refused'));
  });
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const before = await layout(page);

  await copyButton(page).click();

  await expect(page.getByRole('status')).toHaveText(address);
  expect(await page.evaluate(() => getSelection()?.toString())).toBe(address);
  expect(await layout(page)).toEqual(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('status')).toHaveText('');
});

test('reaches every action with the keyboard, in order, each with a ring in the icon colour', async ({ page }) => {
  await page.goto('/');
  const icon = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--icon)';
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  });

  for (const action of [
    ...(published ? [page.getByRole('link', { name: 'Read my CV' })] : []),
    emailLink(page),
    copyButton(page),
    page.getByRole('link', { name: 'LinkedIn' }),
    page.getByRole('link', { name: 'GitHub' }),
    page.getByRole('button', { name: 'Make the bird chirp' }),
    page.getByRole('link', { name: 'Robin' }),
    page.getByRole('button', { name: "Show the artist's picture" }),
    page.getByRole('link', { name: 'Marbelune Drizzle' }),
  ]) {
    await page.keyboard.press('Tab');
    await expect(action).toBeFocused();
    await expect(action).toHaveCSS('outline-style', 'solid');
    await expect(action).toHaveCSS('outline-color', icon);
  }
});

test('draws the underline in from the left and nudges the arrow', async ({ page }) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: 'GitHub' });
  const arrow = () => link.evaluate((element) => getComputedStyle(element, '::after').translate);

  await expect(link).toHaveCSS('background-size', '0px 2px');
  await expect(link).toHaveCSS('background-position', '0px 100%');
  await link.hover();

  await expect(link).toHaveCSS('background-size', '100% 2px');
  await expect.poll(arrow).toBe('2px -3px');
});

test('draws the same underline under the track title', async ({ page }) => {
  await page.goto('/');
  const title = page.getByRole('link', { name: 'Marbelune Drizzle' });

  await expect(title).toHaveCSS('background-size', '0px 2px');
  await title.hover();

  await expect(title).toHaveCSS('background-size', '100% 2px');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } });

  test('keeps the arrows still and shrinks what is pressed', async ({ page }) => {
    await page.goto('/');
    const link = page.getByRole('link', { name: 'GitHub' });

    await link.hover();
    expect(await link.evaluate((element) => getComputedStyle(element, '::after').translate)).toBe('none');
    await page.mouse.down();
    await expect(link).toHaveCSS('scale', '0.96');
  });
});

test('does it all instantly with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const link = page.getByRole('link', { name: 'GitHub' });

  await expect(link).toHaveCSS('transition-duration', '0s');
  expect(await link.evaluate((element) => getComputedStyle(element, '::after').transitionDuration)).toBe('0s');
  await copyButton(page).click();
  await expect(page.getByRole('status')).not.toHaveText('');
  await expect(page.getByRole('status')).toHaveCSS('animation-name', 'none');
});

for (const address of ['/?signals=playing', '/?signals=lately', '/connect?connect=signed-in']) {
  test(`opens every link to elsewhere, and the CV, in a new tab: ${address}`, async ({ page }) => {
    await page.goto(address);

    const links = await page.locator('a[href]').evaluateAll((all) =>
      (all as HTMLAnchorElement[])
        .filter((a) => a.protocol !== 'mailto:')
        .map((a) => ({
          href: a.getAttribute('href')!,
          away: a.origin !== location.origin || a.pathname.endsWith('.pdf'),
          newTab: a.target === '_blank',
        })),
    );
    expect(links.filter((link) => link.away).length).toBeGreaterThan(0);
    expect(links.filter((link) => link.away !== link.newTab)).toEqual([]);
  });
}

test('shows the arrow over text, not the text selector, and still lets it be selected', async ({ page }) => {
  await page.goto('/');

  for (const text of [page.getByRole('heading', { name }), page.locator('.intro p').first()]) {
    await expect(text).toHaveCSS('cursor', 'default');
    await expect(text).toHaveCSS('user-select', 'auto');
  }
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveCSS('cursor', 'pointer');
});

test('selects text in the page colour', async ({ page }) => {
  await page.goto('/');

  const [selection, icon] = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--icon)';
    return [
      getComputedStyle(document.querySelector('h1')!, '::selection').backgroundColor,
      getComputedStyle(probe).color,
    ];
  });
  expect(selection).toBe(icon);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('spells the address out and offers no copy button', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByText(spelled)).toBeVisible();
    await expect(copyButton(page)).toBeHidden();
    await expect(emailLink(page)).toBeHidden();
  });
});
