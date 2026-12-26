import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

async function indexingRule(url: string) {
  const response = await exports.default!.fetch(url);
  expect(response.status).toBe(200);
  return response.headers.get('x-robots-tag');
}

describe('Search engines', () => {
  it('may index vtvc.nl', async () => {
    expect(await indexingRule('https://vtvc.nl/')).toBeNull();
  });

  it.each([
    ['the workers.dev address', 'https://vtvc-nl.vtvc.workers.dev/'],
    ['a preview', 'https://pr-1-vtvc-nl.vtvc.workers.dev/'],
  ])('are told not to index %s', async (_, url) => {
    expect(await indexingRule(url)).toBe('noindex');
  });
});
