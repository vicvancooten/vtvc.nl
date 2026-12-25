import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import type { Plugin } from 'vite';
import { parseProfile } from './profile.ts';

/**
 * Lets code import `content/profile.yaml` as a checked object. A mistake in the file stops the
 * build, and the browser only ever sees what a page puts in its HTML.
 */
export function content(): Plugin {
  let root = '';
  return {
    name: 'vtvc:content',
    enforce: 'pre',
    configResolved(config) {
      root = config.root;
    },
    load: {
      filter: { id: /\/content\/profile\.yaml$/ },
      async handler(id) {
        const profile = parseProfile(await readFile(id, 'utf8'), relative(root, id));
        return { code: `export default ${JSON.stringify(profile)}`, moduleType: 'js' };
      },
    },
  };
}
