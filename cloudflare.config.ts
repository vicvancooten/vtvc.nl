import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'vtvc-nl',
    compatibilityDate: '2026-12-17',
    // The workers.dev address, and a public address for each preview.
    workersDev: true,
    previewUrls: true,
  },
});
