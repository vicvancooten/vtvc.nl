import cloudflare from '@astrojs/cloudflare';
import { defineConfig, fontProviders } from 'astro/config';
import { imagetools } from 'vite-imagetools';
import { content } from './src/content-plugin.ts';
import { signalsSwitch } from './src/signals-switch.ts';

export default defineConfig({
  site: 'https://vtvc.nl',
  // The page is made per request, because its first response will hold the last known Signals.
  output: 'server',
  // Images are resized at build time by imagetools. Astro's own service can't do that for a page
  // made per request, and Cloudflare's would need an extra binding.
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false,
  integrations: [signalsSwitch()],
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Hanken Grotesk',
      cssVariable: '--font-hanken',
      fallbacks: ['system-ui', 'sans-serif'],
      options: {
        variants: [
          {
            src: ['@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2'],
            weight: '100 900',
            style: 'normal',
          },
        ],
      },
    },
  ],
  vite: { plugins: [content(), imagetools()] },
});
