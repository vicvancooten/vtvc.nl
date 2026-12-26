import { expect, it } from 'vitest';
import { copySite, readOutput } from './run-build.ts';

// Only words that were invented for the made-up values, so that a real list of bird names can't
// trip this.
const madeUp = ['Marbelune', 'Quillopods', 'Orvathe', 'Mollusco', 'Grebulon', 'no-species-today', 'Kitestring', 'Brackwater'];

it('leaves the situation switch and the made-up values out of the live build', async () => {
  const site = await copySite();

  const { succeeded, output } = await site.build();

  expect(succeeded, output).toBe(true);
  const built = await readOutput(site);
  for (const word of madeUp) expect(built).not.toContain(word);
});

it('puts them in the build for previews', async () => {
  const site = await copySite();

  const { succeeded, output } = await site.build({ MADE_UP_SIGNALS: '1' });

  expect(succeeded, output).toBe(true);
  const built = await readOutput(site);
  for (const word of madeUp) expect(built).toContain(word);
});
