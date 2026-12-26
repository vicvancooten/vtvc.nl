import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { inHtml, profile } from './profile.ts';

async function open(path: string) {
  const response = await exports.default!.fetch(`https://vtvc.nl${path}`);
  return { status: response.status, html: await response.text() };
}

const title = inHtml(`${profile.name}, ${profile.role}`);
const description = inHtml(profile.page.description);

describe('The site seen from outside', () => {
  it('has the title and description a search engine shows', async () => {
    const { html } = await open('/');

    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain(`<meta name="description" content="${description}">`);
    expect(html).toContain('<link rel="canonical" href="https://vtvc.nl/">');
  });

  it('gives a chat app its preview, with full addresses', async () => {
    const { html } = await open('/');

    for (const [property, content] of [
      ['og:type', 'website'],
      ['og:url', 'https://vtvc.nl/'],
      ['og:title', title],
      ['og:description', description],
      ['og:image', 'https://vtvc.nl/share.jpg'],
      ['og:image:width', '1200'],
      ['og:image:height', '630'],
      ['og:image:alt', `${title} at ${inHtml(profile.employer)}`],
    ]) {
      expect(html).toContain(`<meta property="${property}" content="${content}">`);
    }
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
  });

  it.each(['/nothing-here', '/deep/nothing/here', '/cv-print/'])('says that %s was not found', async (path) => {
    const { status, html } = await open(path);

    expect(status).toBe(404);
    expect(html).toContain("This page doesn't exist.");
    expect(html).toMatch(/<a [^>]*href="\/"/);
  });
});
