import { execFile, spawn } from 'node:child_process';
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
  /** Puts a file in the copy, or takes one out. */
  write(file: string, text: string): Promise<void>;
  remove(file: string): Promise<void>;
  /** Runs the real build command in the copy, with these extra environment variables. */
  build(env?: Record<string, string>): Promise<{ succeeded: boolean; output: string }>;
  /** Serves what was built until the test ends, and says at which address. */
  serve(): Promise<string>;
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
  const astro = join(root, 'node_modules/.bin/astro');
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', ASTRO_TELEMETRY_DISABLED: '1', NO_COLOR: '1' };
  // A build is the live one unless a test asks otherwise, whatever this shell has set.
  delete env['MADE_UP_SIGNALS'];

  return {
    directory,
    async edit(file, change) {
      const path = join(directory, file);
      const before = await readFile(path, 'utf8');
      const after = change(before);
      if (after === before) throw new Error(`The test's change to ${file} changed nothing`);
      await writeFile(path, after);
    },
    write(file, text) {
      return writeFile(join(directory, file), text);
    },
    remove(file) {
      return rm(join(directory, file), { force: true });
    },
    build(extra = {}) {
      return new Promise((done) => {
        execFile(astro, ['build'], { cwd: directory, env: { ...env, ...extra } }, (error, stdout, stderr) =>
          done({ succeeded: !error, output: stdout + stderr }),
        );
      });
    },
    serve() {
      // A group of its own, so that stopping it also stops what it started.
      const port = String(20_000 + Math.floor(Math.random() * 20_000));
      const server = spawn(astro, ['preview', '--ignore-lock', '--port', port], {
        cwd: directory,
        env,
        detached: true,
      });
      const ended = new Promise((done) => server.once('exit', done));
      onTestFinished(async () => {
        if (server.exitCode === null && server.signalCode === null) process.kill(-server.pid!);
        await ended;
      });
      return new Promise((done, fail) => {
        let output = '';
        for (const stream of [server.stdout, server.stderr]) {
          stream.on('data', (chunk) => {
            output += chunk;
            const address = output.match(/http:\/\/localhost:\d+/)?.[0];
            if (address) done(address);
          });
        }
        server.once('exit', () => fail(new Error(`The server stopped:\n${output}`)));
      });
    },
  };
}

/** Everything the last build of the copy made, as one text. */
export async function readOutput(site: Site): Promise<string> {
  const files = await readdir(join(site.directory, '.cloudflare/output'), { recursive: true, withFileTypes: true });
  const texts = files
    // The CV writes the address in full, on purpose.
    .filter((file) => file.isFile() && !file.name.endsWith('.pdf'))
    .map((file) => readFile(join(file.parentPath, file.name), 'latin1'));
  return (await Promise.all(texts)).join('\n');
}
