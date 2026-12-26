import type { AstroIntegration } from 'astro';
import { fileURLToPath } from 'node:url';

/**
 * Decides at build time what `virtual:signals` and `virtual:connect` are. Local development always
 * gets made-up values, and so does a build with MADE_UP_SIGNALS=1, for previews and browser tests;
 * neither can start a real login to Spotify. Any other build is the live one, which holds neither
 * the made-up values nor the switch that chooses between them.
 */
export function signalsSwitch(): AstroIntegration {
  return {
    name: 'vtvc:signals',
    hooks: {
      'astro:config:setup': ({ command, config, updateConfig }) => {
        const source = command === 'dev' || process.env['MADE_UP_SIGNALS'] === '1' ? 'made-up' : 'live';
        const alias = Object.fromEntries(
          ['signals', 'connect'].map((part) => [
            `virtual:${part}`,
            fileURLToPath(new URL(`./${part}/${source}.ts`, config.srcDir)),
          ]),
        );
        updateConfig({ vite: { resolve: { alias } } });
      },
    },
  };
}
