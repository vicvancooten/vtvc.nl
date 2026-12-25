import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import type { AstroIntegration } from 'astro';
import { parseProfile, type Profile } from '../profile.ts';
import { shareImage, shareImageSize } from './files.ts';

/**
 * Makes the picture a chat app shows with the link, from the profile and the photo, once the site is
 * built.
 */
export function shareImageBuild(): AstroIntegration {
  let root = '';
  let host = '';
  return {
    name: 'vtvc:share-image',
    hooks: {
      'astro:config:done': ({ config }) => {
        root = fileURLToPath(config.root);
        host = new URL(config.site!).host;
      },
      'astro:build:done': async ({ dir, logger }) => {
        const profile = parseProfile(await readFile(join(root, 'content/profile.yaml'), 'utf8'), 'content/profile.yaml');
        const picture = await draw(profile, host, await readFile(join(root, 'content/photo.jpg')));
        await writeFile(join(fileURLToPath(dir), shareImage), picture);
        logger.info(`Made the share image, ${shareImage}`);
      },
    },
  };
}

/** Draws the card in a browser, the one place where the site's font is sure to come out right. */
async function draw(profile: Profile, host: string, photo: Buffer): Promise<Buffer> {
  const require = createRequire(import.meta.url);
  const fonts = await Promise.all(
    [400, 500, 600].map(async (weight) => {
      const file = require.resolve(`@fontsource/hanken-grotesk/files/hanken-grotesk-latin-${weight}-normal.woff2`);
      const data = (await readFile(file)).toString('base64');
      return `@font-face { font-family: Card; font-weight: ${weight}; src: url(data:font/woff2;base64,${data}); }`;
    }),
  );
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: shareImageSize });
    await page.setContent(`<style>${fonts.join('')} body { margin: 0; } svg { display: block; }</style>${card(profile, host, photo)}`);
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    return await page.screenshot({ type: 'jpeg', quality: 90 });
  } finally {
    await browser.close();
  }
}

function escape(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** The name on two lines, the role, the address, and the round photo with five rings. */
function card({ name, role, employer }: Profile, host: string, photo: Buffer): string {
  const { width, height } = shareImageSize;
  const [first, ...rest] = name.split(' ');
  // Each ring further from the photo than the one before, and fainter.
  const rings = [200, 240, 290, 350, 420]
    .map((radius, i) => `<circle cx="890" cy="315" r="${radius}" opacity="${0.75 - i * 0.12}"/>`)
    .join('');
  const line = (x: number, y: number, size: number, colour: string, weight: number, text: string) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${colour}">${escape(text)}</text>`;
  const large = (y: number, text: string) =>
    `<g letter-spacing="-4.1">${line(80, y, 118, '#f4f8f5', 600, text)}</g>`;

  return `<svg width="${width}" height="${height}" font-family="Card">
    <rect width="${width}" height="${height}" fill="#2c5a48"/>
    <g fill="none" stroke="#9fd0b9" stroke-width="2.5">${rings}</g>
    <clipPath id="round"><circle cx="890" cy="315" r="170"/></clipPath>
    <image href="data:image/jpeg;base64,${photo.toString('base64')}" x="720" y="145" width="340" height="340" preserveAspectRatio="xMidYMid slice" clip-path="url(#round)"/>
    ${large(278, first!)}
    ${large(392, rest.join(' '))}
    ${line(84, 470, 34, '#c3d8cd', 400, `${role} at ${employer}`)}
    ${line(84, 560, 28, '#c3d8cd', 500, host)}
  </svg>`;
}
