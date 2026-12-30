import { expect, test, type Page } from '@playwright/test';
import { arrived, boxes } from './open-page.ts';
import { name, portrait } from '../profile.ts';

// The browser tests run on the build with made-up values: `pnpm build:made-up`.

const situations = ['playing', 'lately', 'no-birds', 'no-record', 'no-species-today', 'colourless', 'long', 'empty'];

const laptops = [
  [1280, 640],
  [1440, 742],
  [1920, 960],
] as const;

const birdLabel = (page: Page) => page.getByText('Last bird heard at home');
const spotifyIcon = (page: Page) => page.getByRole('img', { name: 'Spotify' });

test('shows both Signals by default', async ({ page }) => {
  await page.goto('/');

  await expect(birdLabel(page)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Robin' })).toHaveAttribute('href', 'https://birb.vtvc.nl');
  await expect(page.getByText('14 species today')).toBeVisible();
  await expect(page.getByText('Now playing')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Marbelune Drizzle' })).toHaveAttribute(
    'href',
    /^https:\/\/open\.spotify\.com\/track\//,
  );
  await expect(page.getByText('The Quillopods')).toBeVisible();
});

test("puts Spotify's icon under the artist, at least 21px big", async ({ page }) => {
  await page.goto('/');

  const artist = (await page.getByText('The Quillopods').boundingBox())!;
  const icon = (await spotifyIcon(page).boundingBox())!;
  expect(icon.y).toBeGreaterThanOrEqual(artist.y + artist.height);
  expect(icon.width).toBeGreaterThanOrEqual(21);
  expect(icon.height).toBeGreaterThanOrEqual(21);
});

test("prints the site and the album around the record's label", async ({ page }) => {
  const label = page.getByTestId('record').locator('textPath');

  await page.goto('/?signals=playing');
  await expect(label).toHaveText('VTVC.NL · TEAPOT WEATHER ·');

  // With Lately the album is what the Signal is about.
  await page.goto('/?signals=lately');
  await expect(label).toHaveText('VTVC.NL · TEATIME ON ORVATHE ·');

  // A long name is cut off. Without an album's name it is the track's.
  await page.goto('/?signals=long');
  await expect(label).toHaveText('VTVC.NL · MARBLING EVERY TEAS… ·');
  await page.goto('/?signals=colourless');
  await expect(label).toHaveText('VTVC.NL · GRITWHISTLE STATIC ·');
});

test('shows Lately with the album inside its sleeve', async ({ page }) => {
  await page.goto('/?signals=lately');

  await expect(birdLabel(page)).toBeVisible();
  await expect(page.getByText('Lately', { exact: true })).toBeVisible();
  await expect(page.getByText('Now playing')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Teatime on Orvathe' })).toHaveAttribute(
    'href',
    /^https:\/\/open\.spotify\.com\/album\//,
  );
  await expect(page.getByText('Fennick Mollusco')).toBeVisible();

  const cover = (await page.getByTestId('cover').boundingBox())!;
  const disc = (await page.getByTestId('record').boundingBox())!;
  expect(disc.x + disc.width).toBeLessThanOrEqual(cover.x + cover.width);
});

test('has the record out of its sleeve while playing', async ({ page }) => {
  await page.goto('/?signals=playing');
  await arrived(page);

  const cover = (await page.getByTestId('cover').boundingBox())!;
  const disc = (await page.getByTestId('record').boundingBox())!;
  expect(disc.x + disc.width).toBeGreaterThan(cover.x + cover.width * 1.25);
  // The cover is about three quarters of the photo's width.
  const photo = (await page.getByRole('img', { name: portrait }).boundingBox())!;
  expect(cover.width / photo.width).toBeCloseTo(0.74, 1);
  expect(cover.height).toBeCloseTo(cover.width, 0);
});

test('leaves out a Signal that has no value', async ({ page }) => {
  await page.goto('/?signals=no-birds');
  await expect(birdLabel(page)).toHaveCount(0);
  await expect(page.getByText('Now playing')).toBeVisible();

  await page.goto('/?signals=no-record');
  await expect(birdLabel(page)).toBeVisible();
  await expect(page.getByTestId('cover')).toHaveCount(0);
  await expect(page.getByTestId('record')).toHaveCount(0);
  await expect(spotifyIcon(page)).toHaveCount(0);

  await page.goto('/?signals=no-species-today');
  await expect(birdLabel(page)).toBeVisible();
  await expect(page.getByText('species today')).toHaveCount(0);

  await page.goto('/?signals=empty');
  await expect(birdLabel(page)).toHaveCount(0);
  await expect(page.getByTestId('cover')).toHaveCount(0);
  await expect(spotifyIcon(page)).toHaveCount(0);
});

test('shows the default for a situation it does not know', async ({ page }) => {
  await page.goto('/?signals=constructor');

  await expect(page.getByText('Now playing')).toBeVisible();
  await expect(birdLabel(page)).toBeVisible();
});

for (const [width, height] of [...laptops, [390, 760] as const]) {
  test(`moves nothing between situations at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // Places at rest: the icons nod while music plays.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // A first visit may keep the fallback font, which wraps the words differently. The next ones
    // have the font at hand.
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);

    const places = async (situation: string) => {
      await page.goto(`/?signals=${situation}`);
      await page.evaluate(() => document.fonts.ready);
      return boxes({
        name: page.getByRole('heading', { name }),
        links: page.getByRole('link', { name: 'GitHub' }),
        photo: page.getByRole('img', { name: portrait }),
        cover: page.getByTestId('cover'),
        birdIcon: page.getByTestId('bird-icon'),
        ...(width > 820 && { noteIcon: page.getByTestId('note-icon') }),
      });
    };

    const phone = width <= 820;
    const usual = await places('playing');
    // A phone shows no note.
    expect(Object.keys(usual)).toHaveLength(phone ? 5 : 6);
    for (const situation of situations) {
      const here = await places(situation);
      for (const [name, box] of Object.entries(here)) {
        const before = usual[name];
        // In a phone's one column the bird moves up when there is no Record, and the cover takes the
        // middle by itself when no record sticks out beside it.
        if (phone && name === 'birdIcon' && ['no-record', 'empty'].includes(situation)) continue;
        if (phone && name === 'cover') expect(box.slice(1), `${name} in ${situation}`).toEqual(before!.slice(1));
        else expect(box, `${name} in ${situation}`).toEqual(before);
      }

      const [across, down] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.scrollHeight,
      ]);
      expect(across, `width in ${situation}`).toBe(width);
      // A phone scrolls, a laptop doesn't.
      if (width > 820) expect(down, `height in ${situation}`).toBe(height);
    }
  });
}

test('cuts a very long title and artist off after two lines each', async ({ page }) => {
  await page.goto('/?signals=long');

  const link = page.getByRole('link', { name: /Exceedingly Long Made-up Ballad/ });
  for (const text of [link.locator('b'), page.getByText(/Overlong Marmalade Brass Ensemble/)]) {
    const lines = await text.evaluate(
      (element) => element.clientHeight / parseFloat(getComputedStyle(element).lineHeight),
    );
    expect(lines).toBeCloseTo(2, 0);
  }
});

/** The hue the page's background has, in degrees of OKLCH. */
async function backgroundHue(page: Page) {
  const colour = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  return Number(colour.match(/[\d.]+/g)![2]);
}

for (const [situation, hue, name] of [
  ['playing', 355, "the cover's hue"],
  ['lately', 230, "the cover's hue"],
  ['empty', 165, 'CV green'],
  ['no-record', 165, 'CV green'],
] as const) {
  test(`takes ${name} when the situation is ${situation}`, async ({ page }) => {
    await page.goto(`/?signals=${situation}`);

    expect(await backgroundHue(page)).toBeCloseTo(hue, -1);
  });
}

test('tints the page less for a cover with little colour, and keeps the icons in full', async ({ page }) => {
  const chromas = async (address: string) => {
    await page.goto(address);
    return page.evaluate(() => {
      const chroma = (colour: string) => Number(colour.match(/[\d.]+/g)![1]);
      return {
        background: chroma(getComputedStyle(document.body).backgroundColor),
        icon: chroma(getComputedStyle(document.querySelector('[data-testid="bird-icon"]')!).fill),
      };
    });
  };

  const full = await chromas('/?hue=30');
  const little = await chromas('/?hue=30&strength=0.5');

  expect(little.background).toBeCloseTo(full.background / 2, 3);
  expect(little.icon).toBe(full.icon);
});

test('turns grey with a cover that has no clear colour', async ({ page }) => {
  await page.goto('/?signals=colourless');

  const colour = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  // Lightness, chroma and hue: no chroma is grey.
  expect(Number(colour.match(/[\d.]+/g)![1])).toBe(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`is readable in every hue when ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });

    for (let hue = 0; hue < 360; hue += 10) {
      await page.goto(`/?hue=${hue}`);
      const distance = Math.abs((await backgroundHue(page)) - hue) % 360;
      expect(Math.min(distance, 360 - distance), `hue ${hue} is used`).toBeLessThan(1);

      const contrast = await page.evaluate(contrasts);
      expect(contrast.text, `text at hue ${hue}`).toBeGreaterThanOrEqual(7);
      expect(contrast.quiet, `quiet text at hue ${hue}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast.button, `button at hue ${hue}`).toBeGreaterThanOrEqual(7);
      // Icons are shapes, not text, so they need less.
      expect(contrast.icon, `icons at hue ${hue}`).toBeGreaterThanOrEqual(3);
    }
  });
}

/** Runs in the browser: the WCAG contrast of the colours as they really end up on an sRGB screen. */
function contrasts() {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const luminance = (colour: string) => {
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (one: string, other: string) => {
    const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
    return (light! + 0.05) / (dark! + 0.05);
  };
  const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
  const background = style('body').backgroundColor;
  return {
    text: contrast(style('body').color, background),
    quiet: contrast(style('small').color, background),
    button: contrast(style('.button').color, style('.button').backgroundColor),
    icon: contrast(style('[data-testid="bird-icon"]').fill, background),
  };
}

test('tells a screen reader what the pictures show', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('main')).toMatchAriaSnapshot(`
    - img "${portrait}"
    - paragraph:
      - text: Last bird heard at home
      - link "Robin"
      - text: 14 species today
    - text: Now playing
    - link "Marbelune Drizzle"
    - text: The Quillopods
    - img "Spotify"
  `);
  // The cover, the record and the two icons say nothing that the text doesn't.
  await expect(page.getByRole('img')).toHaveCount(2);
});
