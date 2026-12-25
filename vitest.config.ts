import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Both projects test the outcome of `pnpm build`. See docs/agents/testing.md.
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest({
            config: './cloudflare.config.ts',
            main: './.cloudflare/output/v1/workers/default/bundle/entry.mjs',
            miniflare: {
              // The built files, which the Worker asks for an address it has no page for.
              assets: {
                directory: './.cloudflare/output/v1/workers/default/assets',
                binding: 'ASSETS',
                routerConfig: { has_user_worker: true },
              },
              // Anything a test forgot to replace fails here instead of reaching a real service.
              outboundService: (request) => {
                throw new Error(`A test tried to reach ${request.url}. Replace it with a made-up response.`);
              },
            },
          }),
        ],
        test: { name: 'site', include: ['tests/site/**/*.test.ts'] },
      },
      {
        test: { name: 'build', include: ['tests/build/**/*.test.ts'], testTimeout: 60_000 },
      },
    ],
  },
});
