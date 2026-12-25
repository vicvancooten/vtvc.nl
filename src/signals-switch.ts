import type { AstroIntegration } from 'astro';
import { fileURLToPath } from 'node:url';

/**
 * Decides at build time what `virtual:signals` is. Local development always gets made-up values,
 * and so does a build with MADE_UP_SIGNALS=1, for previews and browser tests. Any other build is the
 * live one, which holds neither the made-up values nor the switch that chooses between them.
 */
export function signalsSwitch(): AstroIntegration {
  return {
    name: 'vtvc:signals',
    hooks: {
      'astro:config:setup': ({ command, config, updateConfig }) => {
        const source = command === 'dev' || process.env['MADE_UP_SIGNALS'] === '1' ? 'made-up' : 'live';
        const file = fileURLToPath(new URL(`./signals/${source}.ts`, config.srcDir));
        updateConfig({ vite: { resolve: { alias: { 'virtual:signals': file } } } });
      },
    },
  };
}
