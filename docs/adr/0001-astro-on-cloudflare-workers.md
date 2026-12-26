# Astro on Cloudflare Workers

The site is one page with a few Signals and little traffic, and the fastest first load wins over everything else. We build it with Astro on Cloudflare Workers, with the Signal values held in one Durable Object that refreshes them on a timer. Astro ships no JavaScript by default, and the first response always holds the last known values, at most about an hour old while refreshes succeed. The page then refreshes them itself. We stay on the free plan.

## Considered Options

- **Next.js on Vercel**: ships about 116 kB of JavaScript (brotli) for the same page. It refreshes values only when someone visits, and its free timer runs once a day, so the first response could show a "now playing" that is a day old. Home facts would need a separate store.
- **Next.js on Cloudflare**: the same JavaScript cost, on an adapter still in beta.
- **Astro on Vercel**: no JavaScript, but the same refresh and storage drawbacks as Next.js on Vercel. This is the fallback.

## Consequences

- No React or other UI framework in the browser. Small hand-written scripts are fine; the page must still feel premium.
- The free plan allows 10 ms of CPU per request. The page fits: measured in #28 on the live site, before the Signals were on it, a request took 1 ms at p50 and 3 ms at p90, cold runs took up to 13 ms, and no request failed. Should it stop fitting, move to Astro on Vercel rather than to a paid Cloudflare plan. The page code carries over; the Durable Object does not.
- The timer runs hourly when nobody is visiting. Only while a page is open does it speed up: at most every 15 seconds for music and every 2 minutes for birds, however many visitors there are. The first response never waits for a check. The requests of an open page do, for at most 3 seconds, so that it isn't always one answer behind. A visitor can briefly see an older "now playing" before the page corrects it. We accept that: nobody can tell, and it looks like a skipped track.
