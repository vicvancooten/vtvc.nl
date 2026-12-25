import { expect, test, type Page } from '@playwright/test';

// The browser tests run on the build with made-up values: `pnpm build:made-up`.

/** What is moving on the page: the thing that moves, how long one round takes, and what changes. */
const moving = (page: Page) =>
  page.evaluate(() =>
    document.getAnimations().map((animation) => {
      const effect = animation.effect as KeyframeEffect;
      const keyframes = effect.getKeyframes();
      return {
        what: effect.target!.closest('[data-testid]')?.getAttribute('data-testid') ?? effect.target!.className,
        seconds: Number(effect.getTiming().duration) / 1000,
        changes: keyframes.flatMap((keyframe) =>
          Object.keys(keyframe).filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
        ),
        largest: Math.max(...keyframes.map((keyframe) => Number(/scale\((.+)\)/.exec(String(keyframe['transform']))?.[1] ?? 0))),
      };
    }),
  );

/** How long one round takes of everything that moves on the beat, and of the record. */
async function pace(page: Page) {
  const all = await moving(page);
  const seconds = (what: string) => [...new Set(all.filter((one) => one.what === what).map((one) => one.seconds))].sort();
  return {
    record: seconds('disc'),
    rings: seconds('ring'),
    bird: seconds('bird-icon'),
    note: seconds('note-icon'),
  };
}

/** How far the record reaches beyond its sleeve, as a part of the cover's width. */
async function out(page: Page) {
  const cover = (await page.getByTestId('cover').boundingBox())!;
  const record = (await page.getByTestId('record').boundingBox())!;
  return (record.x + record.width - cover.x - cover.width) / cover.width;
}

test('spins the record and bumps on the beat while music plays', async ({ page }) => {
  await page.goto('/?signals=playing');

  expect(await out(page)).toBeGreaterThan(0.25);
  // The record turns once in 9 seconds and bumps twice a second, at 120 BPM.
  expect(await pace(page)).toEqual({ record: [0.5, 9], rings: [2], bird: [0.5], note: [0.5] });

  const all = await moving(page);
  expect(all.find((one) => one.what === 'disc' && one.seconds === 0.5)!.largest).toBe(1.055);
  expect(all.filter((one) => one.what === 'ring')).toHaveLength(4);
  expect([...new Set(all.flatMap((one) => one.changes))].sort()).toEqual(['opacity', 'transform']);
  expect(all.filter((one) => one.what === 'cover')).toEqual([]);
});

test('takes 100 BPM when the tempo is unknown', async ({ page }) => {
  await page.goto('/?signals=colourless');

  expect(await pace(page)).toEqual({ record: [0.6, 9], rings: [2.4], bird: [0.6], note: [0.6] });
});

test('keeps everything still with Lately', async ({ page }) => {
  await page.goto('/?signals=lately');

  expect(await out(page)).toBeLessThanOrEqual(0);
  expect(await moving(page)).toEqual([]);
});

test('keeps everything still with reduced motion, with the record out while playing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?signals=playing');

  expect(await out(page)).toBeGreaterThan(0.25);
  expect(await moving(page)).toEqual([]);
});
