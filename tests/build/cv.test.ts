import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCv } from '../../src/cv/content.ts';
import { readPdf } from './read-pdf.ts';
import { copySite, type Site } from './run-build.ts';
import { address as email, city, employer, links, name, role } from '../profile.ts';

const cv = 'content/cv.yaml';
const address = '/vic-van-cooten-cv.pdf';
const assets = '.cloudflare/output/v1/workers/default/assets';
const sample = await readFile(join(import.meta.dirname, '../../src/cv/sample.yaml'), 'utf8');

async function build(site: Site, env?: Record<string, string>) {
  const { succeeded, output } = await site.build(env);
  expect(succeeded, output).toBe(true);
}

/** For a build that gets served: the live one would ask the real bird page. */
const madeUp = { MADE_UP_SIGNALS: '1' };

/** An address as the CV writes it. */
const shortened = (url: string) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '');

/** A copy of the site that publishes a made-up CV. */
async function publish(text = sample) {
  const site = await copySite();
  await site.write(cv, text);
  return site;
}

/** The sample CV with other roles. */
function withRoles(roles: number, bullets: number) {
  const role = (n: number) =>
    [
      `  - role: Role ${n}`,
      '    employer: Nowhere Works',
      '    from: 2015',
      '    to: 2016',
      '    bullets:',
      ...Array.from({ length: bullets }, (_, line) => `      - Made-up line ${line + 1} of role ${n}.`),
    ].join('\n');
  const all = Array.from({ length: roles }, (_, n) => role(n + 1)).join('\n');
  return sample.replace(/^experience:\n[\s\S]*?(?=^education:)/m, `experience:\n${all}\n\n`);
}

describe('a published CV', () => {
  it('is at its stable address, behind the solid button', async () => {
    const site = await publish();
    await build(site, madeUp);
    const url = await site.serve();

    const page = await (await fetch(url)).text();
    expect(page).toMatch(new RegExp(`<a class="button[^"]*" href="${address}"[^>]*>\\s*Read my CV\\s*</a>`));
    expect(page).toMatch(/<span[^>]*>Email me:/);
    expect(page).not.toMatch(/class="[^"]*\bbutton\b[^"]*"[^>]*>\s*Email me/);

    const pdf = await fetch(url + address);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    // The page it was printed from writes the email address in full, so it isn't served.
    expect((await fetch(`${url}/cv-print/`)).status).toBe(404);
  });

  it('can be read by other programs: A4, in order, with working links', async () => {
    // A word too wide for the paper must wrap, not make everything smaller.
    const site = await publish(sample.replace('A made-up engineer', `A made-up ${'very'.repeat(60)} engineer`));
    await build(site);

    const { title, pages } = await readPdf(join(site.directory, assets, address));

    expect(title).toBe(`${name}, CV`);
    expect(pages.length).toBeLessThanOrEqual(2);
    for (const page of pages) expect(page.size).toEqual([210, 297]);
    expect(pages[0]!.sizeOf(name.split(' ').at(-1)!)).toBeCloseTo(47, 0);
    expect(pages[0]!.sizeOf('Leading')).toBeCloseTo(10.2, 0);

    const text = pages.map((page) => page.text).join(' ');
    const inOrder = [
      name,
      `${role} at ${employer}, ${city}`,
      email,
      shortened(links.linkedin),
      shortened(links.github),
      'here to show how the CV looks',
      'Skills',
      'Leading:',
      'Product:',
      'Engineering:',
      'Technologies:',
      'Experience',
      'Team Lead, Paperkite Labs Mar 2023 to now',
      'Led a small team',
      'Senior Developer, Harbour Nine',
      'Education',
      'Bachelor of Applied Kite Science',
      'Languages: Dutch, English',
    ];
    const places = inOrder.map((words) => text.indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));

    expect(pages[0]!.links).toEqual([
      `mailto:${email}`,
      'https://vtvc.nl/',
      links.linkedin,
      links.github,
    ]);
  });

  it('keeps each role on one page', async () => {
    const site = await publish(withRoles(9, 4));
    await build(site);

    const { pages } = await readPdf(join(site.directory, assets, address));

    expect(pages).toHaveLength(2);
    const pageOf = (words: string) => pages.findIndex((page) => page.text.includes(words));
    const rolePages = Array.from({ length: 9 }, (_, index) => {
      const n = index + 1;
      const lines = [`Role ${n}, Nowhere Works`, ...[1, 2, 3, 4].map((line) => `line ${line} of role ${n}.`)];
      const found = new Set(lines.map(pageOf));
      expect([...found], `role ${n}`).toHaveLength(1);
      return [...found][0];
    });
    expect(new Set(rolePages)).toEqual(new Set([0, 1]));
  });
});

// Made up, and put together here so that no phone number is written in the repo.
const phoneNumber = ['06', '1234', '5678'].join(' ');

// Other ways to write one, joined here for the same reason.
const otherNotations = [
  ['06', '12345678'].join('/'),
  ['030', '1234567'].join('/'),
  ['+31', '6', '12345678'].join('/'),
  ['06', '12345678'].join('\u2013'), // en dash
  ['06', '12345678'].join('\u2011'), // non-breaking hyphen
  ['06', '1234', '5678'].join('\t'),
  ['06', '1234', '5678'].join('\u202f'), // narrow non-breaking space
  ['(212)', '555-0123'].join(''),
  ['(212)', '5550123'].join(''),
];

// Asked of the reader of the file itself: a build for each would take too long.
it.each(otherNotations)('refuses a phone number written as %j', (notation) => {
  expect(() => parseCv(`# ${notation}\n${sample}`, cv)).toThrow('phone number on line 1');
});

it.each(['2011 - 2015', '2011\u20132015', '2011/2015'])('takes %j for years, not a phone number', (years) => {
  expect(() => parseCv(`# ${years}\n${sample}`, cv)).not.toThrow();
});

it('takes a phone field in a private copy only', () => {
  const withPhone = `phone: '${phoneNumber}'\n${sample}`;

  expect(parseCv(withPhone, 'content/cv.someone.local.yaml').phone).toBe(phoneNumber);
  expect(() => parseCv(withPhone, cv)).toThrow('phone number on line 1');
  // Too short to be found as a number, so only the field gives it away.
  expect(() => parseCv(`phone: '1234'\n${sample}`, cv)).toThrow('has a "phone" field');
});

it('leaves the CV out of the site until it is published', async () => {
  const site = await copySite();
  await site.remove(cv);
  await build(site, madeUp);
  const url = await site.serve();

  expect((await fetch(url + address)).status).toBe(404);
  expect(await (await fetch(url)).text()).not.toMatch(/\bcv\b/i);
  expect(existsSync(join(site.directory, assets, address))).toBe(false);
  // The sample is made all the same, outside what gets deployed.
  expect((await readPdf(join(site.directory, 'dist/cv-sample.pdf'))).title).toBe(`${name}, CV`);
});

it.each([
  ['enough for 3 pages', () => withRoles(12, 6), 'makes a CV of 3 pages'],
  ['a phone number', () => sample.replace('A made-up engineer', `Call ${phoneNumber}. A made-up engineer`), 'phone number on line 3'],
  ['a phone number in a comment', () => `# ${phoneNumber}\n${sample}`, 'phone number on line 1'],
  ['a misspelled field', () => sample.replace('summary:', 'sumary:'), '"sumary" is not a known field'],
  ['a missing field', () => sample.replace(/^ {4}to: now\n/m, ''), '"experience.0.to" is missing'],
])('stops the build at a CV with %s and says so', async (_problem, text, message) => {
  const site = await publish(text());

  const { succeeded, output } = await site.build();

  expect(succeeded).toBe(false);
  expect(output).toContain(cv);
  expect(output).toContain(message);
  expect(output).not.toContain(phoneNumber);
});
