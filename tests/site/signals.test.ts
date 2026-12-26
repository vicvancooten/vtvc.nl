import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

async function openPage(path: string) {
  const response = await exports.default!.fetch(`https://vtvc.nl${path}`);
  expect(response.status).toBe(200);
  return response.text();
}

describe('the live site', () => {
  it.each(['?signals=playing', '?signals=lately', '?signals=empty', '?hue=30'])(
    'is the same page with %s in the web address',
    async (query) => {
      expect(await openPage(`/${query}`)).toBe(await openPage('/'));
    },
  );

  it('shows no Signals while nothing is known', async () => {
    const html = await openPage('/');

    for (const label of ['Last bird heard', 'species today', 'Now playing', 'Lately', 'Spotify']) {
      expect(html).not.toContain(label);
    }
  });
});

describe('what an open page asks for', () => {
  it('holds no Signals while nothing is known, whatever the web address says, and is never kept', async () => {
    const response = await exports.default!.fetch('https://vtvc.nl/signals?signals=playing');

    expect(response.headers.get('Cache-Control')).toBe('no-store');
    // Only the theme colours, which are CV green without music.
    expect((await response.text()).replace(/\s/g, '')).toBe(
      '<divdata-signalsdata-theme-light="oklch(0.920.04166)"data-theme-dark="oklch(0.190.045166)"></div>',
    );
  });
});
