import js from '@eslint/js';
import astro from 'eslint-plugin-astro';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['.agents', '.claude', '.astro', '.cloudflare', '.wrangler', 'dist', 'playwright-report', 'test-results']),
  js.configs.recommended,
  tseslint.configs.recommended,
  astro.configs.recommended,
  // TypeScript itself finds unknown names, and knows about the browser and the Worker.
  { rules: { 'no-undef': 'off' } },
);
