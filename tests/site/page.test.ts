import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { inHtml, profile } from './profile.ts';

// Committing the CV file publishes it, and these tests must pass before and after.
const published = Object.keys(import.meta.glob('../../content/cv.yaml')).length > 0;

async function openPage() {
  const response = await exports.default!.fetch('https://vtvc.nl/');
  expect(response.status).toBe(200);
  return response.text();
}

describe("Vic's page", () => {
  it('holds who Vic is in the first response', async () => {
    const html = await openPage();

    const { name, role, employer, city, page } = profile;
    expect(html).toContain(`${inHtml(name)}</h1>`);
    expect(html).toContain(inHtml(`${role} at ${employer}, ${city}`));
    for (const paragraph of [...page.intro, page.skills]) expect(html).toContain(inHtml(paragraph));
  });

  it.runIf(!published)("doesn't mention a CV before it is published", async () => {
    expect(await openPage()).not.toMatch(/\bcv\b/i);
  });

  it.runIf(published)('offers the CV once it is published', async () => {
    expect(await openPage()).toContain('href="/vic-van-cooten-cv.pdf"');
  });

  it('shows the email address without giving it away to programs', async () => {
    const html = await openPage();

    const { user, domain } = profile.email;
    expect(html).toContain(inHtml(`${user} [at] ${domain}`));
    expect(html).not.toContain(`${user}@${domain}`);
  });
});
