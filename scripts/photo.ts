// Swaps the photo of the page, the CV and the share image: `pnpm photo <file>`.
import { rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

/** More than the largest size the site shows. */
const largest = 1200;
const target = resolve(import.meta.dirname, '../content/photo.jpg');

async function swap(argument: string) {
  const path = resolve(process.env['INIT_CWD'] ?? process.cwd(), argument);
  const image = sharp(path);
  const { width, height } = await image.metadata().catch((error: Error) => {
    throw new Error(`${argument} can't be read as a picture: ${error.message}`);
  });
  if (width !== height) {
    throw new Error(`${argument} is ${width}×${height}, and the photo must be square. Crop it first. Nothing changed.`);
  }

  // Sharp keeps no hidden data, such as where and when the photo was taken. Turning it first keeps
  // the right side up, which that data would otherwise have said.
  const photo = await image
    .rotate()
    .resize(largest, largest, { withoutEnlargement: true })
    .flatten({ background: '#fff' })
    .jpeg({ quality: 90 })
    .toBuffer();
  // In one step, so that a failure halfway leaves the current photo.
  const half = `${target}.new`;
  await writeFile(half, photo);
  await rename(half, target);
  console.log(`Saved ${argument} as content/photo.jpg`);
}

const [argument] = process.argv.slice(2);
try {
  if (!argument) throw new Error('Say which photo: pnpm photo <file>');
  await swap(argument);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
