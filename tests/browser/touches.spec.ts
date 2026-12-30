import { devices, expect, test, type Page } from '@playwright/test';
import { portrait } from '../profile.ts';
import { arrived, next, open, out } from './open-page.ts';

// The browser tests run on the build with made-up values: `pnpm build:made-up`.

const chirpButton = (page: Page) => page.getByRole('button', { name: 'Make the bird chirp' });

/** What is moving or showing by a script or a style right now, by the name of the thing. */
const moving = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .map((animation) => (animation.effect as KeyframeEffect).target!)
      .map((target) => target.getAttribute('data-testid') ?? target.getAttribute('class') ?? target.tagName)
      .sort(),
  );

/** Keeps every animation that starts, however short, so that none slips past the test. */
async function remember(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      seen.push(this.getAttribute('data-testid') ?? this.getAttribute('class') ?? this.tagName);
      return animate.apply(this, args);
    };
  });
}
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen);

/** How often each thing was set in motion. */
async function times(page: Page) {
  const count: Record<string, number> = {};
  for (const name of await seen(page)) count[name] = (count[name] ?? 0) + 1;
  return count;
}

/** How far the record has been turned by hand, in degrees. */
const turned = (page: Page) =>
  page.locator('[data-by-hand]').evaluate((hand) => Number.parseFloat((hand as HTMLElement).style.rotate || '0'));

/** A point on the part of the record that sticks out, and one a bit further round. */
async function onRecord(page: Page) {
  const record = (await page.getByTestId('record').boundingBox())!;
  const centre = { x: record.x + record.width / 2, y: record.y + record.height / 2 };
  const at = (degrees: number) => ({
    x: centre.x + Math.cos((degrees * Math.PI) / 180) * record.width * 0.42,
    y: centre.y + Math.sin((degrees * Math.PI) / 180) * record.height * 0.42,
  });
  return { from: at(-20), to: at(20) };
}

/**
 * Presses at the first point, moves past the others and lets go, 10 ms apart by the events' own
 * times. So a flick or a tap stays one, however busy the machine is.
 */
async function gesture(page: Page, ...points: { x: number; y: number }[]) {
  const mouse = await page.context().newCDPSession(page);
  const start = Date.now() / 1000;
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', step: number) =>
    mouse.send('Input.dispatchMouseEvent', {
      type,
      ...points[Math.min(step, points.length - 1)]!,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      timestamp: start + step / 100,
    });
  await send('mousePressed', 0);
  for (let step = 1; step < points.length; step++) await send('mouseMoved', step);
  await send('mouseReleased', points.length);
  await mouse.detach();
}

/** Drags the record round by 40 degrees and lets go while still moving. */
async function spin(page: Page) {
  // Wait until the record is out of its sleeve.
  await arrived(page);
  const { from, to } = await onRecord(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

test('chirps without a sound when the bird is clicked', async ({ page }) => {
  await remember(page);
  await page.goto('/?signals=lately');

  await chirpButton(page).click();

  // Each half of the beak opens twice, and so the three strokes shoot out twice.
  expect(await times(page)).toMatchObject({ 'beak up': 2, 'beak down': 2, chirps: 2 });
  await expect(page.getByTestId('chirps').locator('path')).toHaveCount(3);
  await expect(page.locator('audio, video')).toHaveCount(0);
});

test('hops when the mouse reaches the bird', async ({ page }) => {
  await remember(page);
  await page.goto('/?signals=lately');

  await chirpButton(page).hover();

  expect(await seen(page)).toEqual(['bird-icon']);
});

test('can be reached and used with the keyboard', async ({ page }) => {
  await remember(page);
  await page.goto('/?signals=lately');

  for (let presses = 0; presses < 20; presses++) {
    await page.keyboard.press('Tab');
    if (await chirpButton(page).evaluate((button) => button === document.activeElement)) break;
  }
  await expect(chirpButton(page)).toBeFocused();
  await expect(chirpButton(page)).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');

  expect(await seen(page)).toContain('chirps');
  expect(await seen(page)).not.toContain('bird-icon');
  await expect(page.getByRole('link', { name: 'Robin' })).toHaveAttribute('href', 'https://birb.vtvc.nl');
});

test('only shows the strokes, briefly, with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await remember(page);
  await page.goto('/?signals=lately');

  await chirpButton(page).click();

  expect(await seen(page)).toEqual(['chirps']);
  await expect(page.getByTestId('chirps')).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('chirps')).toHaveCSS('opacity', '0');
});

for (const [motion, moved] of [
  ['no-preference', ['B', 'bird-icon']],
  ['reduce', []],
] as const) {
  test(`brings in a new bird, with motion: ${motion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await remember(page);
    const now = await open(page, 'changing&step=3');

    now.answer = 'signals=changing&step=4';
    await next(page, now);

    await expect(page.getByRole('link', { name: 'Blackbird' })).toBeVisible();
    expect([...(await seen(page))].sort()).toEqual(moved);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
}

test('tips the photo and sends rings out when it is clicked', async ({ page }) => {
  await remember(page);
  await page.goto('/?signals=lately');

  await page.getByRole('img', { name: portrait }).click();

  // The photo itself twice, for the tip and its ring, and the picture around it for the second ring.
  expect(await times(page)).toEqual({ IMG: 2, PICTURE: 1 });
});

test('tips the cover and lets notes fly out of it when it is clicked, and clears them up', async ({ page }) => {
  await remember(page);
  await page.goto('/?signals=playing');
  await arrived(page);

  await page.getByTestId('cover').click();

  expect(await times(page)).toMatchObject({ cover: 1, note: 3 });
  await expect(page.locator('.note')).toHaveCount(0);
});

/** The transform a thing is leaning with right now. */
const leaning = (thing: ReturnType<Page['locator']>) => thing.evaluate((el) => (el as HTMLElement).style.transform);

test('leans the photo and the cover towards a mouse pointing at them, and lets go', async ({ page }) => {
  await page.goto('/?signals=playing');
  await arrived(page);
  const photo = page.getByRole('img', { name: portrait });
  const cover = page.getByTestId('cover');

  for (const thing of [photo, cover]) {
    const box = (await thing.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.5);
    expect(await leaning(thing)).toMatch(/rotateY\(\d/);
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.5);
    expect(await leaning(thing)).toMatch(/rotateY\(-\d/);
    await page.mouse.move(5, 5);
    expect(await leaning(thing)).toBe('');
  }
});

test('flips the cover to the artist with a drag, takes the artist\'s colour, and flips back', async ({ page }) => {
  await remember(page);
  await page.goto('/?signals=playing');
  await arrived(page);
  const tint = () => page.evaluate(() => document.body.style.getPropertyValue('--tint'));
  const cover = page.getByTestId('cover');
  const aside = page.locator('.aside');
  const colour = await tint();
  const box = (await cover.boundingBox())!;
  const y = box.y + box.height / 2;

  async function drag(from: number, to: number) {
    await page.mouse.move(from, y);
    await page.mouse.down();
    await page.mouse.move(to, y, { steps: 6 });
    await page.mouse.up();
  }

  await drag(box.x + 20, box.x + box.width - 20);
  await expect(aside).toHaveAttribute('data-flipped', '');
  await expect(page.getByTestId('artist')).toBeVisible();
  expect(await tint()).toContain('150');
  // A swipe isn't a click: nothing tips and no notes fly.
  await expect(page.locator('.note')).toHaveCount(0);
  expect(await times(page)).not.toHaveProperty('cover');
  expect(await times(page)).not.toHaveProperty('artist');

  await drag(box.x + box.width - 20, box.x + 20);
  await expect(aside).not.toHaveAttribute('data-flipped');
  expect(await tint()).toBe(colour);
});

test('shows the cover and its colour again on a new song, also by the same artist', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = await open(page, 'changing&step=0');
  const tint = () => page.evaluate(() => document.body.style.getPropertyValue('--tint'));
  const colour = await tint();
  const box = (await page.getByTestId('cover').boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, y, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.aside')).toHaveAttribute('data-flipped', '');
  expect(await tint()).not.toBe(colour);

  // Lately has the same artist picture as the song before it.
  now.answer = 'signals=changing&step=3';
  await next(page, now);

  await expect(page.getByRole('link', { name: 'Teatime on Orvathe' })).toBeVisible();
  await expect(page.locator('.aside')).not.toHaveAttribute('data-flipped');
  expect(await tint()).not.toContain('150');
});

test('does not flip a cover that has no artist picture', async ({ page }) => {
  await page.goto('/?signals=colourless');
  await arrived(page);
  const box = (await page.getByTestId('cover').boundingBox())!;

  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();

  await expect(page.locator('.aside')).not.toHaveAttribute('data-flipped');
  await expect(turnButton(page)).toHaveCount(0);
});

const turnButton = (page: Page) => page.getByRole('button', { name: "Show the artist's picture" });

/** Drags across the cover with the mouse, by default from its left to its right. */
async function swipe(page: Page, to?: number) {
  const box = (await page.getByTestId('cover').boundingBox())!;
  const y = box.y + box.height / 2;
  const from = to === undefined || to > box.x ? box.x + 20 : box.x + box.width - 20;
  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move(to ?? box.x + box.width - 20, y, { steps: 6 });
  await page.mouse.up();
}

test('flips the cover with a drag that is let go of far beside it', async ({ page }) => {
  await page.goto('/?signals=playing');
  await arrived(page);

  // The other column of the page, where the words are.
  await swipe(page, 40);

  await expect(page.locator('.aside')).toHaveAttribute('data-flipped', '');
});

for (const [situation, title] of [
  ['same-album', 'Teapot Reprise'],
  ['no-picture', 'Saucer Interlude'],
] as const) {
  test(`shows the cover again for a new song with the same cover: ${situation}`, async ({ page }) => {
    const now = await open(page);
    await arrived(page);
    await swipe(page);
    // Other new values leave the cover as it is.
    now.answer = 'signals=no-birds';
    await next(page, now);
    await expect(page.locator('.aside')).toHaveAttribute('data-flipped', '');

    now.answer = `signals=${situation}`;
    await next(page, now);

    await expect(page.getByRole('link', { name: title })).toBeVisible();
    await expect(page.locator('.aside')).not.toHaveAttribute('data-flipped');
  });
}

test('shows the new cover when the old one is swiped while the record goes in', async ({ page }) => {
  const now = await open(page, 'changing&step=0');
  await arrived(page);
  // Slows everything that moves, so that the record takes seconds to go in.
  const browser = await page.context().newCDPSession(page);
  await browser.send('Animation.enable');
  await browser.send('Animation.setPlaybackRate', { playbackRate: 0.02 });

  now.answer = 'signals=changing&step=1';
  await next(page, now);
  await swipe(page);
  await expect(page.locator('.aside')).toHaveAttribute('data-record', 'in');
  await expect(page.locator('.aside')).toHaveAttribute('data-flipped', '');

  await browser.send('Animation.setPlaybackRate', { playbackRate: 1 });
  await expect(page.getByRole('link', { name: 'Kitestring Vellamy' })).toBeVisible();
  await expect(page.locator('.aside')).not.toHaveAttribute('data-flipped');
});

test('keeps the cover when the artist picture cannot be loaded', async ({ page }) => {
  await page.goto('/?signals=lost-picture');
  await arrived(page);

  await swipe(page);
  await expect(page.locator('.aside')).not.toHaveAttribute('data-flipped');

  await turnButton(page).press('Enter');
  await expect(page.locator('.aside')).not.toHaveAttribute('data-flipped');
  await expect(turnButton(page)).toHaveAttribute('aria-pressed', 'false');
});

test('ends the sweep of a new song when the cover is flipped during it', async ({ page }) => {
  const now = await open(page, 'colourless');
  await arrived(page);
  // Slows everything that moves, so that the sweep takes seconds.
  const browser = await page.context().newCDPSession(page);
  await browser.send('Animation.enable');
  await browser.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
  now.answer = 'signals=playing';
  await next(page, now);
  await expect(page.getByTestId('sweep')).toHaveCount(1);

  await turnButton(page).press('Enter');

  await expect(page.locator('.aside')).toHaveAttribute('data-flipped', '');
  await expect(page.getByTestId('sweep')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.backgroundColor)).toBe('');
});

test('turns the cover over and back with the keyboard, also after new values', async ({ page }) => {
  const now = await open(page, 'lately');
  const turn = turnButton(page);
  const aside = page.locator('.aside');

  for (let presses = 0; presses < 20; presses++) {
    await page.keyboard.press('Tab');
    if (await turn.evaluate((button) => button === document.activeElement)) break;
  }
  await expect(turn).toBeFocused();
  await expect(turn).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');

  await expect(aside).toHaveAttribute('data-flipped', '');
  await expect(turn).toHaveAttribute('aria-pressed', 'true');
  // Turning the cover over leaves the record in its sleeve.
  await expect(page.getByRole('button', { name: 'Peek at the record' })).toHaveAttribute('aria-pressed', 'false');

  await next(page, now);
  await expect(turn).toBeFocused();
  await expect(turn).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('Space');
  await expect(aside).not.toHaveAttribute('data-flipped');
  await expect(turn).toHaveAttribute('aria-pressed', 'false');
});

test('keeps the photo and cover still with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await remember(page);
  await page.goto('/?signals=playing');

  await page.getByRole('img', { name: portrait }).click();
  await page.getByTestId('cover').click();

  expect(await seen(page)).toEqual([]);
  expect(await leaning(page.getByTestId('cover'))).toBe('');
  await expect(page.locator('.note')).toHaveCount(0);
});

test('lets the record peek out of its sleeve when pointed at', async ({ page }) => {
  await page.goto('/?signals=lately');
  expect(await out(page)).toBeLessThanOrEqual(0);

  await page.getByTestId('cover').hover();

  await expect.poll(() => out(page)).toBeGreaterThan(0.1);
  expect(await out(page)).toBeLessThan(0.2);
});

test('lets the record peek out with the keyboard, also after new values', async ({ page }) => {
  const now = await open(page, 'lately');
  const peek = page.getByRole('button', { name: 'Peek at the record' });
  // A press with the mouse came before, which a click from the keyboard must not be taken for.
  await page.mouse.click(5, 5);
  await peek.focus();

  await page.keyboard.press('Enter');
  await expect(peek).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => out(page)).toBeGreaterThan(0.1);

  await next(page, now);
  await expect(peek).toBeFocused();
  await expect(peek).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('Space');
  await expect(peek).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => out(page)).toBeLessThanOrEqual(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('spins the record by hand, which coasts to a stop and spins on', async ({ page }) => {
  await page.goto('/?signals=playing');

  await arrived(page);
  const { from, to } = await onRecord(page);
  await gesture(page, from, { x: (from.x + to.x) / 2 + 2, y: (from.y + to.y) / 2 }, to);

  const released = await turned(page);
  expect(released).toBeGreaterThan(30);
  await expect.poll(() => turned(page)).toBeGreaterThan(released + 30);
  // Still at last: the same twice in a row.
  let before = 0;
  await expect
    .poll(async () => {
      const [last, at] = [before, await turned(page)];
      before = at;
      return at - last;
    }, { intervals: [500], timeout: 15_000 })
    .toBe(0);
  expect(await moving(page)).toContain('disc');
});

test('follows the drag and stops at once with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?signals=playing');

  await spin(page);

  const released = await turned(page);
  expect(released).toBeCloseTo(40, 0);
  await page.waitForTimeout(300);
  expect(await turned(page)).toBe(released);
});

test('keeps the record turned by hand when new values arrive', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = await open(page, 'changing&step=0');
  await spin(page);

  now.answer = 'signals=changing&step=1';
  await next(page, now);

  await expect(page.getByRole('link', { name: 'Kitestring Vellamy' })).toBeVisible();
  expect(await turned(page)).toBeCloseTo(40, 0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('spins a record again after one went away while held', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = await open(page);
  const { from } = await onRecord(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  now.answer = 'signals=no-record';
  await next(page, now);
  // Let go away from the Signals, where the page doesn't hear of it.
  await page.mouse.move(5, 5);
  await page.mouse.up();

  now.answer = 'signals=playing';
  await next(page, now);
  await spin(page);

  expect(await turned(page)).toBeCloseTo(40, 0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('starts a record that comes back from where it is, not from where the last one was', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const now = await open(page);
  await spin(page);
  now.answer = 'signals=no-record';
  await next(page, now);
  now.answer = 'signals=playing';
  await next(page, now);

  await spin(page);

  expect(await turned(page)).toBeCloseTo(40, 0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/** When each thing that moves on the beat started, on the page's clock. */
const beatStarts = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((animation) => animation instanceof CSSAnimation && /(bump|ring|nod)$/.test(animation.animationName))
      .map((animation) => Number(animation.startTime)),
  );

/** Notes when the last press came down. */
const notePresses = (page: Page) =>
  page.evaluate(() =>
    document.addEventListener('pointerdown', (event) => Object.assign(window, { pressed: event.timeStamp }), true),
  );
const pressed = (page: Page) => page.evaluate(() => (window as unknown as { pressed: number }).pressed);

test('starts the beat anew where the vinyl is tapped', async ({ page }) => {
  await page.goto('/?signals=playing');
  await arrived(page);
  await notePresses(page);
  const before = await beatStarts(page);
  // The bump, four rings and two nodding icons.
  expect(before).toHaveLength(7);
  const { from } = await onRecord(page);

  await gesture(page, from);

  const moment = await pressed(page);
  for (const start of await beatStarts(page)) expect(start).toBeCloseTo(moment, 0);
  expect(before[0]).not.toBeCloseTo(moment, 0);
});

test('leaves the beat be when the record is dragged, or held still', async ({ page }) => {
  await page.goto('/?signals=playing');
  await arrived(page);
  const before = await beatStarts(page);

  await spin(page);
  const { from } = await onRecord(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();

  expect(await beatStarts(page)).toEqual(before);
});

test('does not turn the record with Lately', async ({ page }) => {
  await page.goto('/?signals=lately');
  await page.getByTestId('cover').hover();
  await expect.poll(() => out(page)).toBeGreaterThan(0.1);
  const { from, to } = await onRecord(page);

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();

  expect(await turned(page)).toBe(0);
});

test.describe('on a touch screen', () => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  test.use({ viewport: { ...viewport, height: 600 }, userAgent, deviceScaleFactor, isMobile, hasTouch });

  /** Moves a finger over the page, from one point to another, as the browser gets it from a screen. */
  async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
    const screen = await page.context().newCDPSession(page);
    const steps = 10;
    await screen.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let step = 1; step <= steps; step++) {
      const x = from.x + ((to.x - from.x) * step) / steps;
      const y = from.y + ((to.y - from.y) * step) / steps;
      await screen.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    }
    await screen.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  const scrolled = (page: Page) => page.evaluate(() => window.scrollY);

  test('zooms the page with a pinch on the cover', async ({ page }) => {
    await page.goto('/?signals=playing');
    await page.getByTestId('cover').scrollIntoViewIfNeeded();
    const box = (await page.getByTestId('cover').boundingBox())!;
    const screen = await page.context().newCDPSession(page);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // Two fingers that move apart.
    const fingers = (apart: number) => [
      { x: x - apart, y, id: 1 },
      { x: x + apart, y, id: 2 },
    ];

    await screen.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(20) });
    for (let step = 1; step <= 10; step++) {
      await screen.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(20 + step * 8) });
    }
    await screen.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    await expect.poll(() => page.evaluate(() => window.visualViewport!.scale)).toBeGreaterThan(1.2);
  });

  /** Brings the Record just into view, with page left to scroll below it. */
  async function reach(page: Page) {
    await arrived(page);
    await page.getByTestId('cover').evaluate((cover) => {
      window.scrollTo(0, cover.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 10);
    });
    return scrolled(page);
  }

  test('hops, then chirps, when the bird is tapped', async ({ page }) => {
    await remember(page);
    await page.goto('/?signals=lately');

    await chirpButton(page).tap();

    await expect.poll(() => seen(page)).toContain('chirps');
    expect((await seen(page))[0]).toBe('bird-icon');
  });

  test('toggles the peek with a tap, and keeps it when new values arrive', async ({ page }) => {
    const now = await open(page, 'lately');
    await page.getByTestId('cover').tap();
    await expect.poll(() => out(page)).toBeGreaterThan(0.1);

    await next(page, now);
    expect(await out(page)).toBeGreaterThan(0.1);

    await page.getByTestId('cover').tap();
    await expect.poll(() => out(page)).toBeLessThanOrEqual(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('scrolls the page with a swipe across the cover, and leaves the record be', async ({ page }) => {
    await page.goto('/?signals=playing');
    const before = await reach(page);
    const cover = (await page.getByTestId('cover').boundingBox())!;
    const x = cover.x + cover.width / 2;

    await swipe(page, { x, y: cover.y + cover.height - 5 }, { x, y: cover.y - 100 });

    await expect.poll(() => scrolled(page)).toBeGreaterThan(before + 30);
    expect(await turned(page)).toBe(0);
  });

  test('turns the record with a finger on the strip that sticks out, without scrolling', async ({ page }) => {
    await page.goto('/?signals=playing');
    const before = await reach(page);
    const cover = (await page.getByTestId('cover').boundingBox())!;
    const record = (await page.getByTestId('record').boundingBox())!;
    const strip = record.x + record.width - cover.x - cover.width;
    // Wide enough for a finger.
    expect(strip).toBeGreaterThan(55);
    expect(strip / cover.width).toBeCloseTo(0.37, 1);
    const x = cover.x + cover.width + strip / 2;
    const y = record.y + record.height / 2;

    await swipe(page, { x, y: y + 25 }, { x, y: y - 25 });

    expect(Math.abs(await turned(page))).toBeGreaterThan(20);
    expect(await scrolled(page)).toBe(before);
  });
});
