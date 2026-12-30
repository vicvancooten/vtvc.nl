import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// The site project tests the outcome of `pnpm build`; the build project builds copies of its own.
// See docs/agents/testing.md.
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest({
            config: './cloudflare.config.ts',
            main: './.cloudflare/output/v1/workers/default/bundle/entry.mjs',
            miniflare: {
              // The secrets of the live site, made up.
              bindings: {
                SPOTIFY_CLIENT_ID: 'made-up-client-id',
                SPOTIFY_CLIENT_SECRET: 'made-up-client-secret',
                SPOTIFY_ACCOUNT_ID: 'made-up-account',
              },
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
        // Some tests let hours pass, check by check, which takes a while on a busy machine.
        test: {
          name: 'site',
          include: ['tests/site/**/*.test.ts'],
          globalSetup: './tests/site/covers.ts',
          testTimeout: 30_000,
        },
      },
      {
        // Each test builds the site, which takes minutes when the machine is busy with other work.
        test: { name: 'build', include: ['tests/build/**/*.test.ts'], testTimeout: 240_000 },
      },
    ],
  },
});
