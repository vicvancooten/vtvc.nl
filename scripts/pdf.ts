// Makes a PDF from a CV file, such as a tailored one: `pnpm pdf content/cv.someone.local.yaml`.
// It lands in `dist/`, which git ignores and which is never deployed.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { dev } from 'astro';
import { cvFileVariable } from '../src/content-plugin.ts';
import { parseCv } from '../src/cv/content.ts';
import { printPage } from '../src/cv/files.ts';
import { checkLength, inBrowser } from '../src/cv/print.ts';
import { parseProfile } from '../src/profile.ts';

const root = resolve(import.meta.dirname, '..');

async function makePdf(argument: string) {
  // pnpm runs this in the root, so a path is read from where the command was typed.
  const path = resolve(process.env['INIT_CWD'] ?? process.cwd(), argument);
  const file = relative(root, path);
  // Mistakes are reported before anything is started.
  const source = await readFile(path, 'utf8').catch(() => {
    throw new Error(`There is no file ${argument}`);
  });
  parseCv(source, file);
  parseProfile(await readFile(join(root, 'content/profile.yaml'), 'utf8'), 'content/profile.yaml');

  // Printed from a dev server of its own, so that nothing of this CV is written into a build.
  process.env[cvFileVariable] = path;
  // With a cache of its own, so that a running `pnpm write` isn't disturbed. Vite's warnings are
  // about the dev server itself; a CV that can't be shown is reported below.
  const server = await dev({ root, logLevel: 'silent', vite: { cacheDir: 'node_modules/.vite-pdf', logLevel: 'silent' } });
  try {
    const address = `http://localhost:${server.address.port}/${printPage}/`;
    const pdf = await inBrowser(async (page) => {
      const response = await page.goto(address, { waitUntil: 'networkidle' });
      if (!response?.ok()) throw new Error(`The CV page of ${file} can't be shown`);
      await page.evaluate(() => document.fonts.ready.then(() => {}));
    });
    const pages = await checkLength(pdf, file);
    const target = join('dist', `${basename(path).replace(/\.ya?ml$/, '')}.pdf`);
    await mkdir(join(root, 'dist'), { recursive: true });
    await writeFile(join(root, target), pdf);
    console.log(`Made ${target}, ${pages} ${pages === 1 ? 'page' : 'pages'}, from ${file}`);
  } finally {
    await server.stop();
  }
}

const [argument] = process.argv.slice(2);
try {
  if (!argument) throw new Error('Say which CV file: pnpm pdf content/cv.someone.local.yaml');
  await makePdf(argument);
  process.exit(0);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
