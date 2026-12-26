import { defineConfig, exports } from 'cf/config';
import * as entrypoint from './src/worker.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'vtvc-nl',
    entrypoint,
    compatibilityDate: '2026-12-17',
    // The workers.dev address, and a public address for each preview.
    workersDev: true,
    previewUrls: true,
    // Renaming or deleting this class also moves or deletes what it stores, and can't be rolled back.
    exports: { SignalStore: exports.durableObject({ storage: 'sqlite' }) },
  },
});
