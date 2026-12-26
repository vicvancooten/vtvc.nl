import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { parseCv } from './cv/content.ts';
import { draftCv, publishedCv, sampleCv } from './cv/files.ts';
import { parseProfile } from './profile.ts';

const cvModule = 'virtual:vtvc/cv';
const publishedModule = 'virtual:vtvc/cv-published';

/** Set by `pnpm pdf`, to print another CV file than the usual one. The build ignores it. */
export const cvFileVariable = 'VTVC_CV_FILE';

/**
 * Which CV file is shown, relative to the root unless `pnpm pdf` chose it. A build never reads the
 * draft: only the dev server does, so a draft can't go online.
 */
export function shownCv(root: string, command: 'build' | 'serve'): string {
  const chosen = command === 'serve' ? process.env[cvFileVariable] : undefined;
  if (chosen) return relative(root, resolve(root, chosen));
  if (existsSync(join(root, publishedCv))) return publishedCv;
  if (command === 'serve' && existsSync(join(root, draftCv))) return draftCv;
  return sampleCv;
}

/**
 * Lets code import the content files as checked objects. A mistake in a file stops the build, and
 * the browser only ever sees what a page puts in its HTML.
 *
 * `virtual:vtvc/cv` is the published CV, or else the sample; in the dev server the draft comes
 * before the sample. `virtual:vtvc/cv-published` says whether there is a published one.
 */
export function content(): Plugin {
  let root = '';
  let command: 'build' | 'serve' = 'build';
  return {
    name: 'vtvc:content',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
      command = config.command;
    },
    // A CV file that appears or goes changes which one is shown, which watching one file can't see.
    // So the files that may have been shown until now count as changed.
    configureServer(server) {
      const cvFiles = [publishedCv, draftCv, sampleCv].map((file) => join(root, file));
      const choose = (path: string) => {
        if (!cvFiles.includes(path)) return;
        for (const file of cvFiles.filter(existsSync)) server.watcher.emit('change', file);
        // Whether there is a published CV is no file's content, so no watched file updates it.
        for (const { moduleGraph, hot } of Object.values(server.environments)) {
          const published = moduleGraph.getModuleById(`\0${publishedModule}`);
          if (!published) continue;
          moduleGraph.invalidateModule(published);
          hot.send({ type: 'full-reload' });
        }
      };
      server.watcher.on('add', choose).on('unlink', choose);
    },
    resolveId: {
      filter: { id: /^virtual:vtvc\// },
      handler: (id) => `\0${id}`,
    },
    load: {
      filter: { id: /\/content\/profile\.yaml$|^\0virtual:vtvc\// },
      async handler(id) {
        const asModule = (value: unknown) => ({ code: `export default ${JSON.stringify(value)}`, moduleType: 'js' });
        if (id === `\0${publishedModule}`) return asModule(existsSync(join(root, publishedCv)));
        if (id === `\0${cvModule}`) {
          const file = shownCv(root, command);
          this.addWatchFile(resolve(root, file));
          return asModule(parseCv(await readFile(resolve(root, file), 'utf8'), file));
        }
        return asModule(parseProfile(await readFile(id, 'utf8'), relative(root, id)));
      },
    },
  };
}
