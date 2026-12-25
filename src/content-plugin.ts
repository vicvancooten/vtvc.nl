import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { parseCv } from './cv/content.ts';
import { publishedCv, sampleCv } from './cv/files.ts';
import { parseProfile } from './profile.ts';

const cvModule = 'virtual:vtvc/cv';
const publishedModule = 'virtual:vtvc/cv-published';

/**
 * Lets code import the content files as checked objects. A mistake in a file stops the build, and
 * the browser only ever sees what a page puts in its HTML.
 *
 * `virtual:vtvc/cv` is the published CV, or else the sample. `virtual:vtvc/cv-published` says which.
 */
export function content(): Plugin {
  let root = '';
  const isPublished = () => existsSync(join(root, publishedCv));
  return {
    name: 'vtvc:content',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
    },
    resolveId: {
      filter: { id: /^virtual:vtvc\// },
      handler: (id) => `\0${id}`,
    },
    load: {
      filter: { id: /\/content\/profile\.yaml$|^\0virtual:vtvc\// },
      async handler(id) {
        const asModule = (value: unknown) => ({ code: `export default ${JSON.stringify(value)}`, moduleType: 'js' });
        if (id === `\0${publishedModule}`) return asModule(isPublished());
        if (id === `\0${cvModule}`) {
          const file = isPublished() ? publishedCv : sampleCv;
          this.addWatchFile(join(root, file));
          return asModule(parseCv(await readFile(join(root, file), 'utf8'), file));
        }
        return asModule(parseProfile(await readFile(id, 'utf8'), relative(root, id)));
      },
    },
  };
}
