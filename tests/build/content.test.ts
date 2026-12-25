import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { copySite } from './run-build.ts';

const profile = 'content/profile.yaml';

it.each([
  ['a missing role', /^role: .*\n/m, '', '"role" is missing'],
  ['a misspelled "links"', /^links:/m, 'lniks:', '"lniks" is not a known field'],
  ['an empty city', /^city: .*$/m, 'city: ""', '"city": is empty'],
])('stops the build at %s and says where it is', async (_mistake, find, replacement, message) => {
  const site = await copySite();
  await site.edit(profile, (text) => text.replace(find, replacement));

  const { succeeded, output } = await site.build();

  expect(succeeded).toBe(false);
  expect(output).toContain(profile);
  expect(output).toContain(message);
});

it('builds the page from the content file, and keeps the full email address out of it', async () => {
  const site = await copySite();
  await site.edit(profile, (text) => text.replace('city: Utrecht', 'city: Atlantis'));

  const { succeeded, output } = await site.build();

  expect(succeeded, output).toBe(true);
  const built = await readAll(join(site.directory, '.cloudflare/output'));
  expect(built).toContain('Atlantis');
  expect(built).not.toContain(['hi', 'vtvc.nl'].join('@'));
});

it('keeps the full email address out of the repo', () => {
  const address = ['hi', 'vtvc.nl'].join('@');

  // git grep ends with 1 when it finds nothing.
  expect(() => execFileSync('git', ['grep', '--untracked', '-lF', address], { stdio: 'pipe' })).toThrow(
    expect.objectContaining({ status: 1 }),
  );
});

async function readAll(directory: string): Promise<string> {
  const files = await readdir(directory, { recursive: true, withFileTypes: true });
  const texts = files
    // The CV writes the address in full, on purpose.
    .filter((file) => file.isFile() && !file.name.endsWith('.pdf'))
    .map((file) => readFile(join(file.parentPath, file.name), 'latin1'));
  return (await Promise.all(texts)).join('\n');
}
