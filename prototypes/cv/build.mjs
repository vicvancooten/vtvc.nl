// PROTOTYPE, throwaway. Prints every combination to out/ and records what a text parser gets back.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { html, VARIANTS } from './cv.mjs';

const file = existsSync(new URL('content.local.json', import.meta.url)) ? 'content.local.json' : 'content.sample.json';
const content = JSON.parse(readFileSync(new URL(file, import.meta.url)));
const out = new URL('out/', import.meta.url);
mkdirSync(out, { recursive: true });

async function extract(buffer) {
  const task = getDocument({ data: new Uint8Array(buffer), verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join(''));
  }
  await task.destroy();
  return pages;
}

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const page = await browser.newPage();
const report = {};
for (const variant of Object.keys(VARIANTS)) for (const length of ['short', 'normal', 'long']) for (const ringMode of ['bleed', 'inside', 'none']) {
  const key = `${variant}-${length}-${ringMode}`;
  await page.setContent(html(content, { variant, length, ringMode }));
  await page.evaluate(() => document.fonts.ready);
  const pdf = await page.pdf({ path: new URL(`${key}.pdf`, out).pathname, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  const pages = await extract(pdf);
  report[key] = { pages: pages.length, kb: Math.round(pdf.length / 1024), text: pages.join('\n\n----- page break -----\n\n') };
}
await browser.close();
writeFileSync(new URL('report.js', out), `window.REPORT=${JSON.stringify({ file, VARIANTS, report })}`);
console.log(`Built from ${file}`);
console.table(Object.fromEntries(Object.entries(report).filter(([k]) => k.endsWith('bleed')).map(([k, v]) => [k, { pages: v.pages, kb: v.kb }])));
