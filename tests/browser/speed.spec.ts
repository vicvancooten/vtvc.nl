// Speed is a condition for release. Three things block it: late text, a layout shift and too much
// JavaScript. The photo and Lighthouse's overall score are only reported.
import { chromium, expect, test, type Page } from '@playwright/test';
import lighthouse, { type Flags } from 'lighthouse';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { words } from '../profile.ts';

/** Name, role and intro have to be visible by then, on Lighthouse's standard mobile profile. */
const TEXT_LIMIT_MS = 1000;

/**
 * All the JavaScript a browser can be sent, each script compressed. The page's refresh and touches
 * took 2.4 KB when this was set. That leaves room for the song change and for fixes, but not for a
 * framework or an animation library, which the page does without.
 */
const SCRIPT_LIMIT_BYTES = 6 * 1024;

const ASSETS = '.cloudflare/output/v1/workers/default/assets';

/** The screen of Lighthouse's mobile profile. */
const PHONE = { width: 412, height: 823 };

test('name, role and intro are visible within 1 second on a phone', async ({ page, baseURL }) => {
  test.setTimeout(180_000);

  await page.addInitScript(() => {
    new PerformanceObserver((list) => {
      if (!list.getEntriesByName('first-contentful-paint').length) return;
      const text = [...document.querySelectorAll('h1, .role, .intro p')];
      const shown = text.filter((part) => part.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
      Object.assign(window, { firstPaint: { parts: text.length, hidden: text.length - shown.length } });
    }).observe({ type: 'paint', buffered: true });
  });
  await page.goto('/');
  const firstPaint = await page.waitForFunction(() => (window as { firstPaint?: unknown }).firstPaint);
  expect(await firstPaint.jsonValue(), 'name, role and intro are all there in the first paint').toEqual({
    // The name, the role, each paragraph of the intro and the skills.
    parts: words.intro.length + 3,
    hidden: 0,
  });

  // Without pictures, the largest thing Lighthouse sees painted is an intro paragraph. So its
  // "largest contentful paint" is the moment the text is visible, however large the photo gets.
  const text = await runs(5, baseURL!, { blockedUrlPatterns: ['*.avif', '*.jpg', '*.png', '*.svg', '*.webp'] });
  // Lighthouse's simulation swaps the page's own server time for one that is usual for the whole
  // site, so a page that answers slowly would go unnoticed. The measured time is added back.
  const times = text.map((run) =>
    Math.round(run.audits['largest-contentful-paint']!.numericValue! + run.audits['server-response-time']!.numericValue!),
  );
  // With everything loaded, for what is only reported.
  const whole = await runs(3, baseURL!);
  const score = Math.round(median(whole.map((run) => run.categories['performance']!.score!)) * 100);
  const shift = Math.max(...[...text, ...whole].map((run) => run.audits['cumulative-layout-shift']!.numericValue!));
  const pictures = await picturesVisible(page);

  report(
    [
      '### Speed on a phone',
      `- Name, role and intro visible: **${median(times)} ms**, limit ${TEXT_LIMIT_MS} (runs: ${times.join(', ')})`,
      `- Layout shift in Lighthouse: ${shift}`,
      `- Not blocking: photo visible after ${pictures.photo} ms, cover after ${pictures.cover} ms`,
      `- Not blocking: Lighthouse performance score ${score}`,
    ].join('\n'),
  );

  expect
    .soft(median(times), 'text visible after 1 second: name, role and intro, in ms')
    .toBeLessThanOrEqual(TEXT_LIMIT_MS);
  expect.soft(shift, 'a layout shift, as Lighthouse measures it').toBe(0);
});

test('nothing shifts while the page loads', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);

  for (const viewport of [PHONE, { width: 360, height: 740 }, { width: 1280, height: 640 }, { width: 1440, height: 742 }]) {
    for (const situation of ['playing', 'lately', 'long', 'empty']) {
      const context = await browser.newContext({ baseURL: baseURL!, viewport });
      const page = await context.newPage();

      // On the test machine everything arrives before the first paint, which hides what a slow
      // connection shows. So the font and the pictures wait until the text is on screen.
      let release = () => {};
      const painted = new Promise<void>((resolve) => (release = resolve));
      let held = 0;
      await page.route('**/*', async (route) => {
        if (['font', 'image'].includes(route.request().resourceType())) {
          held += 1;
          await painted;
        }
        await route.continue();
      });
      await page.addInitScript(() => {
        const shifts: string[] = [];
        Object.assign(window, { shifts });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as { value: number; sources: { node: Node | null }[] }[]) {
            const moved = entry.sources.map(({ node }) =>
              node instanceof Element ? `${node.localName}.${node.classList[0] ?? ''}` : 'text',
            );
            shifts.push(`${moved.join(', ')} moved (${entry.value.toFixed(3)})`);
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });

      await page.goto(`/?signals=${situation}`, { waitUntil: 'commit' });
      await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0);
      release();
      await page.waitForLoadState('load');
      await page.evaluate(() => document.fonts.ready);
      // A shift is reported a frame or two after it happens.
      await page.waitForTimeout(300);

      expect(held, 'the font and the photo were held back').toBeGreaterThanOrEqual(2);
      expect
        .soft(
          await page.evaluate(() => (window as unknown as { shifts: string[] }).shifts),
          `a layout shift at ${viewport.width}×${viewport.height} with ?signals=${situation}`,
        )
        .toEqual([]);
      await context.close();
    }
  }
});

test('the browser gets no more JavaScript than the limit', async ({ page }) => {
  await page.goto('/');
  const inline = await page.evaluate(() =>
    [...document.scripts].filter((script) => !script.src && !script.type.includes('json')).map((script) => script.text),
  );
  const files = readdirSync(ASSETS, { recursive: true, encoding: 'utf8' }).filter((name) => /\.m?js$/.test(name));
  const scripts = [...inline, ...files.map((name) => readFileSync(join(ASSETS, name), 'utf8'))];
  const bytes = scripts.reduce((sum, script) => sum + gzipSync(script).length, 0);

  report(`- JavaScript: **${bytes} bytes** compressed, limit ${SCRIPT_LIMIT_BYTES}`);
  expect(bytes, 'more JavaScript than the limit, in compressed bytes').toBeLessThanOrEqual(SCRIPT_LIMIT_BYTES);
});

/** Loads the page in Lighthouse a number of times. Its defaults are the standard mobile profile. */
async function runs(count: number, url: string, flags: Flags = {}) {
  const results = [];
  for (let run = 0; run < count; run++) {
    // A browser per run, so that no run finds the font or the photo already there.
    const port = await freePort();
    const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
    try {
      const result = await lighthouse(url, {
        port,
        onlyCategories: ['performance'],
        logLevel: 'error',
        ...flags,
      });
      if (!result || result.lhr.runtimeError) {
        throw new Error(`Lighthouse could not load the page: ${result?.lhr.runtimeError?.message}`);
      }
      results.push(result.lhr);
    } finally {
      await browser.close();
    }
  }
  return results;
}

/** When the photo and the cover are on screen, on the same slow connection and slow processor. */
async function picturesVisible(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  // This page has been loaded before, and a first visit has nothing cached.
  await session.send('Network.setCacheDisabled', { cacheDisabled: true });
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.setViewportSize(PHONE);
  await page.addInitScript(() => {
    const visible: Record<string, number> = {};
    Object.assign(window, { visible });
    // On the document: a picture's load event never reaches the window.
    document.addEventListener(
      'load',
      ({ target }) => {
        if (!(target instanceof HTMLImageElement)) return;
        const name = target.classList.contains('cover') ? 'cover' : 'photo';
        // Two frames on, it has been painted.
        requestAnimationFrame(() => requestAnimationFrame(() => (visible[name] = Math.round(performance.now()))));
      },
      true,
    );
  });
  await page.goto('/?signals=playing');
  await page.waitForFunction(() => Object.keys((window as unknown as { visible: object }).visible).length === 2);
  return page.evaluate(() => (window as unknown as { visible: { photo: number; cover: number } }).visible);
}

function median(values: number[]) {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

/** Shows numbers in the output, and on the page of the run in GitHub Actions. */
function report(text: string) {
  console.log(text);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `${text}\n`);
}

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer().on('error', reject);
    server.listen(0, () => {
      const address = server.address();
      server.close(() => resolve((address as { port: number }).port));
    });
  });
}
