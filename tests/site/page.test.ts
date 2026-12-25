import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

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

    expect(html).toContain('Vic van Cooten</h1>');
    expect(html).toContain('Software Lead at Valona Intelligence, Utrecht');
    expect(html).toContain(
      'I lead an international team of 8 engineers building real production software with agentic engineering. I care about the product as much as the engineering, and still build a lot myself.',
    );
    expect(html).toContain(
      'Writing code got faster, so the bottlenecks moved. I go after them across the whole company, and push for ownership and quality in my team. Speed only matters when what you ship actually reaches your customers.',
    );
    expect(html).toContain(
      'Leadership, product thinking, agentic engineering, architecture, full-stack development',
    );
  });

  it.runIf(!published)("doesn't mention a CV before it is published", async () => {
    expect(await openPage()).not.toMatch(/\bcv\b/i);
    const pdf = await exports.default!.fetch('https://vtvc.nl/vic-van-cooten-cv.pdf');
    expect(pdf.status).toBe(404);
  });

  it.runIf(published)('offers the CV once it is published', async () => {
    expect(await openPage()).toContain('href="/vic-van-cooten-cv.pdf"');
  });

  it('shows the email address without giving it away to programs', async () => {
    const html = await openPage();

    expect(html).toContain('hi [at] vtvc.nl');
    expect(html).not.toContain(['hi', 'vtvc.nl'].join('@'));
  });
});
