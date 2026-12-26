import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import type { AstroIntegration } from 'astro';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cvAddress, printPage, publishedCv, sampleCv } from './files.ts';


const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.css': 'text/css',
};

/**
 * Turns the print page into the PDF once the site is built, and takes the page out of the site. The
 * published CV becomes part of the site; the sample lands in `dist/`, which is never deployed.
 */
export function cvPdf(): AstroIntegration {
  let root = '';
  let published = false;
  return {
    name: 'vtvc:cv',
    hooks: {
      'astro:config:done': ({ config }) => {
        root = fileURLToPath(config.root);
      },
      'astro:build:start': async () => {
        published = await readFile(join(root, publishedCv)).then(
          () => true,
          () => false,
        );
      },
      'astro:build:done': async ({ dir, logger }) => {
        const site = fileURLToPath(dir);
        const file = published ? publishedCv : sampleCv;
        try {
          const pdf = await printBuilt(site);
          const pages = await checkLength(pdf, file);
          const target = published ? join(site, cvAddress) : join(root, 'dist/cv-sample.pdf');
          await mkdir(dirname(target), { recursive: true });
          await writeFile(target, pdf);
          // Left over from when there was a published CV.
          if (!published) await rm(join(site, cvAddress), { force: true });
          logger.info(`Made a CV of ${pages} ${pages === 1 ? 'page' : 'pages'} from ${file}`);
        } finally {
          // The page writes the email address in full, so it never goes online.
          await rm(join(site, printPage), { recursive: true, force: true });
        }
      },
    },
  };
}

/** Prints the built print page. Its files are read straight from the build; nothing else is loaded. */
function printBuilt(site: string): Promise<Buffer> {
  const origin = 'http://cv.invalid';
  const missing: string[] = [];
  return inBrowser(async (page) => {
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
      const body = url.origin === origin ? await readFile(join(site, path)).catch(() => null) : null;
      if (!body) {
        missing.push(url.href);
        return route.abort();
      }
      return route.fulfill({ body, contentType: contentTypes[extname(path)] ?? 'application/octet-stream' });
    });
    await page.goto(`${origin}/${printPage}/`);
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    if (missing.length) throw new Error(`The CV page asks for files the build doesn't have: ${missing.join(', ')}`);
  });
}

/** Opens a page, lets the caller load it, and prints it. */
export async function inBrowser(load: (page: Page) => Promise<void>): Promise<Buffer> {
  // Without the flag, spaced-out headings come out of the PDF with gaps in their words.
  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
  try {
    const page = await browser.newPage();
    await load(page);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  } finally {
    await browser.close();
  }
}

/** Says how many pages the PDF has. Throws when that is too many. */
export async function checkLength(pdf: Buffer, file: string): Promise<number> {
  const pages = await countPages(pdf);
  if (pages > mostPages) {
    throw new Error(`${file} makes a CV of ${pages} pages, and at most ${mostPages} are allowed. Shorten the text.`);
  }
  return pages;
}

const mostPages = 2;

async function countPages(pdf: Buffer): Promise<number> {
  const task = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  try {
    return (await task.promise).numPages;
  } finally {
    await task.destroy();
  }
}
