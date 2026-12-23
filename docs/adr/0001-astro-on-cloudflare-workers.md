# Astro on Cloudflare Workers

The site is one page with a few Signals and little traffic, and the fastest first load wins over everything else. We build it with Astro on Cloudflare Workers, with the Signal values held in one Durable Object that refreshes them on a timer. Astro ships no JavaScript by default, and a timer means the first visitor after a quiet night still gets current values in the first response. We stay on the free plan.

## Considered Options

- **Next.js on Vercel**: ships about 116 kB of JavaScript (brotli) for the same page. It refreshes values only when someone visits, so the first visitor after a quiet spell could see a "now playing" from days ago. Home facts would need a separate store.
- **Next.js on Cloudflare**: the same JavaScript cost, on an adapter still in beta.
- **Astro on Vercel**: no JavaScript, but the same refresh and storage drawbacks as Next.js on Vercel. This is the fallback.

## Consequences

- No React or other UI framework in the browser. Small hand-written scripts are fine; the page must still feel premium.
- The free plan allows 10 ms of CPU per request, which is not yet measured for this page. Measure it early in the build. If it does not fit, move to Astro on Vercel rather than to a paid Cloudflare plan. The page code carries over; the Durable Object does not.
