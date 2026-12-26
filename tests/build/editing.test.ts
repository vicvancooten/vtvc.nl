import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { describe, expect, it, onTestFinished } from 'vitest';
import { readPdf } from './read-pdf.ts';
import { copySite, type Site } from './run-build.ts';
import { name } from '../profile.ts';

const published = 'content/cv.yaml';
const draft = 'content/cv.local.yaml';
const root = join(import.meta.dirname, '../..');
const sample = await readFile(join(root, 'src/cv/sample.yaml'), 'utf8');
const withSummary = (summary: string) => sample.replace('A made-up engineer', summary);

// Made up, and put together here so that no phone number is written in the repo.
const phoneNumber = ['06', '1234', '5678'].join(' ');

/** git ends with 1, and so throws, for a file it would see. */
const ignoredByGit = (file: string) => execFileSync('git', ['check-ignore', '--no-index', file], { cwd: root });

async function openSideBySide(address: string) {
  const browser = await chromium.launch();
  onTestFinished(() => browser.close());
  const view = await browser.newPage();
  await view.goto(`${address}/side-by-side/`);
  return {
    page: view.frameLocator('iframe[title="Page"]'),
    cv: view.frameLocator('iframe[title="CV"]'),
    mistake: view.getByRole('alert'),
  };
}

const soon = { timeout: 30_000 };

describe('writing with the page and the CV side by side', () => {
  it('shows the draft, follows every change and gets over a mistake', async () => {
    const site = await copySite();
    await site.remove(published);
    await site.write(draft, withSummary('A first try'));
    const view = await openSideBySide(await site.dev());

    await expect.poll(() => view.page.locator('h1').textContent(), soon).toBe(name);
    await expect.poll(() => view.cv.locator('.summary').textContent(), soon).toContain('A first try');

    await site.write(draft, withSummary('A second try'));
    await expect.poll(() => view.cv.locator('.summary').textContent(), soon).toContain('A second try');

    await site.edit('content/profile.yaml', (text) => text.replace(/^city: .*$/m, 'city: Atlantis'));
    await expect.poll(() => view.page.locator('.role').textContent(), soon).toContain('Atlantis');

    await site.write(draft, withSummary('A third try').replace('summary:', 'sumary:'));
    await expect.poll(() => view.mistake.textContent(), soon).toContain('"sumary" is not a known field');
    expect(await view.mistake.textContent()).toContain(draft);

    await site.write(draft, withSummary('A third try'));
    await expect.poll(() => view.mistake.isVisible(), soon).toBe(false);
    await expect.poll(() => view.cv.locator('.summary').textContent(), soon).toContain('A third try');
    ignoredByGit(draft);
  });

  it('shows the sample CV without a CV file, and the draft or published one once it is there', async () => {
    const site = await copySite();
    await site.remove(published);
    const view = await openSideBySide(await site.dev());
    const summary = () => view.cv.locator('.summary').textContent();

    await expect.poll(summary, soon).toContain('A made-up engineer');
    await site.write(draft, withSummary('From the draft'));
    await expect.poll(summary, soon).toContain('From the draft');
    const button = view.page.getByRole('link', { name: 'Read my CV' });
    expect(await button.count()).toBe(0);
    await site.write(published, withSummary('From the published file'));
    await expect.poll(summary, soon).toContain('From the published file');
    await expect.poll(() => button.count(), soon).toBe(1);
    await site.remove(published);
    await expect.poll(() => button.count(), soon).toBe(0);
  });
});

it('never builds the draft into the site', async () => {
  const site = await copySite();
  await site.remove(published);
  await site.write(draft, withSummary('Only for Vic'));

  const { succeeded, output } = await site.build();

  expect(succeeded, output).toBe(true);
  expect((await readPdf(join(site.directory, 'dist/cv-sample.pdf'))).pages[0]!.text).not.toContain('Only for Vic');
});

describe('making a PDF from a content file', () => {
  const tailored = 'content/cv.paperkite.local.yaml';

  it('makes a tailored CV that may hold a phone number', async () => {
    const site = await copySite();
    await site.write(tailored, withSummary(`Call ${phoneNumber}. A tailored engineer`));

    const { succeeded, output } = await site.run('pdf.ts', tailored);

    expect(succeeded, output).toBe(true);
    const pdf = 'dist/cv.paperkite.local.pdf';
    expect(output).toContain(pdf);
    const { title, pages } = await readPdf(join(site.directory, pdf));
    expect(title).toBe(`${name}, CV`);
    expect(pages[0]!.size).toEqual([210, 297]);
    expect(pages[0]!.text).toContain(phoneNumber);
    expect(pages[0]!.sizeOf(name.split(' ').at(-1)!)).toBeCloseTo(47, 0);
    expect(existsSync(join(site.directory, '.cloudflare/output'))).toBe(false);
    ignoredByGit(pdf);
  });

  it('refuses a phone number in the public CV file', async () => {
    const site = await copySite();
    await site.write(published, withSummary(`Call ${phoneNumber}. An engineer`));

    const { succeeded, output } = await site.run('pdf.ts', published);

    expect(succeeded).toBe(false);
    expect(output).toContain('phone number');
    expect(output).not.toContain(phoneNumber);
    expect(existsSync(join(site.directory, 'dist/cv.pdf'))).toBe(false);
  });
});

/** A made-up photo of one colour, which says where it was taken. */
function madeUpPhoto(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: '#d02020' } })
    .withExif({ IFD0: { Copyright: 'Nobody' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '52/1 0/1 0/1' } })
    .jpeg()
    .toBuffer();
}

async function isRed(picture: Buffer) {
  const [red, green, blue] = (await sharp(picture).stats()).channels.map((channel) => channel.mean);
  return red! > 180 && green! < 60 && blue! < 60;
}

async function photoOn(address: string) {
  const html = await (await fetch(address)).text();
  const source = html.match(/<img[^>]* src="([^"]+)"[^>]* alt="Portrait of/)![1]!;
  const response = await fetch(new URL(source.replaceAll('&#38;', '&').replaceAll('&amp;', '&'), address));
  return Buffer.from(await response.arrayBuffer());
}

describe('swapping the photo', () => {
  const current = (site: Site) => readFile(join(site.directory, 'content/photo.jpg'));

  it('saves a square photo small and without hidden data, for the page and the CV', async () => {
    const site = await copySite();
    const holiday = await madeUpPhoto(3000, 3000);
    expect((await sharp(holiday).metadata()).exif).toBeDefined();
    await site.write('holiday.jpg', holiday);

    const { succeeded, output } = await site.run('photo.ts', 'holiday.jpg');

    expect(succeeded, output).toBe(true);
    const saved = await sharp(await current(site)).metadata();
    expect([saved.format, saved.width, saved.height]).toEqual(['jpeg', 1200, 1200]);
    expect([saved.exif, saved.xmp, saved.iptc]).toEqual([undefined, undefined, undefined]);
    const address = await site.dev();
    expect(await isRed(await photoOn(address))).toBe(true);
    expect(await isRed(await photoOn(`${address}/cv-print/`))).toBe(true);
  });

  it('puts the new photo in the share image at the next build', async () => {
    const site = await copySite();
    await site.write('holiday.jpg', await madeUpPhoto(800, 800));
    await site.run('photo.ts', 'holiday.jpg');

    const { succeeded, output } = await site.build();

    expect(succeeded, output).toBe(true);
    const image = join(site.directory, '.cloudflare/output/v1/workers/default/assets/share.jpg');
    // The middle of the round photo.
    const middle = await sharp(image).extract({ left: 870, top: 295, width: 40, height: 40 }).toBuffer();
    expect(await isRed(middle)).toBe(true);
  });

  it('refuses a photo that is not square and keeps the current one', async () => {
    const site = await copySite();
    const before = await current(site);
    await site.write('wide.jpg', await madeUpPhoto(800, 600));

    const { succeeded, output } = await site.run('photo.ts', 'wide.jpg');

    expect(succeeded).toBe(false);
    expect(output).toContain('800×600');
    expect(output).toContain('must be square');
    expect(await current(site)).toEqual(before);
  });
});
