import { execFile } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { onTestFinished } from 'vitest';

const root = resolve(import.meta.dirname, '../..');
const sources = [
  'astro.config.ts',
  'cloudflare.config.ts',
  'content',
  'package.json',
  'src',
  'tsconfig.json',
];

export interface Site {
  /** Changes one file of the copy. */
  edit(file: string, change: (text: string) => string): Promise<void>;
  /** Runs the real build command in the copy, with these extra environment variables. */
  build(env?: Record<string, string>): Promise<{ succeeded: boolean; output: string }>;
  /** Where the copy lives, to look at what the build made. */
  directory: string;
}

/** Makes a throwaway copy of the site, so a test can change its content and build it. */
export async function copySite(): Promise<Site> {
  const directory = await mkdtemp(join(tmpdir(), 'vtvc-nl-build-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  for (const source of sources) {
    await cp(join(root, source), join(directory, source), {
      recursive: true,
      // Vic's drafts never leave their place, not even for a test.
      filter: (path) => !path.includes('.local.'),
    });
  }
  await symlink(join(root, 'node_modules'), join(directory, 'node_modules'));

  return {
    directory,
    async edit(file, change) {
      const path = join(directory, file);
      const before = await readFile(path, 'utf8');
      const after = change(before);
      if (after === before) throw new Error(`The test's change to ${file} changed nothing`);
      await writeFile(path, after);
    },
    build(env = {}) {
      // A build is the live one unless a test asks otherwise, whatever this shell has set.
      const inherited = { ...process.env };
      delete inherited['MADE_UP_SIGNALS'];
      return new Promise((done) => {
        execFile(
          join(root, 'node_modules/.bin/astro'),
          ['build'],
          { cwd: directory, env: { ...inherited, NODE_ENV: 'production', ASTRO_TELEMETRY_DISABLED: '1', NO_COLOR: '1', ...env } },
          (error, stdout, stderr) => done({ succeeded: !error, output: stdout + stderr }),
        );
      });
    },
  };
}

/** Everything the last build of the copy made, as one text. */
export async function readOutput(site: Site): Promise<string> {
  const files = await readdir(join(site.directory, '.cloudflare/output'), { recursive: true, withFileTypes: true });
  const texts = files
    .filter((file) => file.isFile())
    .map((file) => readFile(join(file.parentPath, file.name), 'latin1'));
  return (await Promise.all(texts)).join('\n');
}
