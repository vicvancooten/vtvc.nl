import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
});

it('never lets a test reach a real service', async () => {
  const response = await fetch('https://example.com/').catch((error: Error) => error);

  expect(response instanceof Error || response.status >= 500).toBe(true);
});

it('gives a made-up response in place of a service', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ made: 'up' }));

  const response = await fetch('https://example.com/');

  expect(await response.json()).toEqual({ made: 'up' });
});
