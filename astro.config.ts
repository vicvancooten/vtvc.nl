import cloudflare from '@astrojs/cloudflare';
import { defineConfig, fontProviders } from 'astro/config';
import { imagetools } from 'vite-imagetools';
import { content } from './src/content-plugin.ts';
import { signalsSwitch } from './src/signals-switch.ts';
import { cvPdf } from './src/cv/print.ts';
import { sideBySide } from './src/local/side-by-side.ts';
import { shareImageBuild } from './src/share/image.ts';

export default defineConfig({
  site: 'https://vtvc.nl',
  // The page is made per request, because its first response will hold the last known Signals.
  output: 'server',
  // Images are resized at build time by imagetools. Astro's own service can't do that for a page
  // made per request, and Cloudflare's would need an extra binding.
  // No debugger port: builds that run at the same time, as in the tests, would fight over it.
  adapter: cloudflare({ imageService: 'passthrough', inspectorPort: false }),
  session: false,
  integrations: [signalsSwitch(), cvPdf(), shareImageBuild()],
  build: { inlineStylesheets: 'always' },
  devToolbar: { enabled: false },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Hanken Grotesk',
      // Never swapped in late, because that moves the text on a phone. A first visit on a slow
      // connection keeps the phone's own font.
      display: 'optional',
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
    // For the CV. Its PDF comes out right with static files, not with the variable font.
    {
      provider: fontProviders.local(),
      name: 'Hanken Grotesk Static',
      cssVariable: '--font-hanken-static',
      fallbacks: ['system-ui', 'sans-serif'],
      options: {
        variants: [
          { src: ['@fontsource/hanken-grotesk/files/hanken-grotesk-latin-400-normal.woff2'], weight: 400, style: 'normal' },
          { src: ['@fontsource/hanken-grotesk/files/hanken-grotesk-latin-500-normal.woff2'], weight: 500, style: 'normal' },
          { src: ['@fontsource/hanken-grotesk/files/hanken-grotesk-latin-600-normal.woff2'], weight: 600, style: 'normal' },
        ],
      },
    },
  ],
  vite: { plugins: [content(), sideBySide(), imagetools()] },
});
