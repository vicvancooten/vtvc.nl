# Framework and host for the fastest first load

Researched 2026-12-23. "Documented" means taken from the linked vendor page; "measured" means a local build (method below). Nothing was deployed.

## Recommendation

**Astro on Cloudflare Workers, with the Signal values held in one Durable Object that refreshes them on a timer.**

- The page ships no JavaScript by default (measured). Next.js ships about 116 kB brotli for the same page.
- The values are refreshed whether or not anyone visits, so the first visitor after a quiet night gets current values. Traffic-driven stale-while-revalidate (SWR) cannot do that: that visitor gets the old page, or waits. Old data is acceptable in general, but a "now playing" from days ago is wrong rather than old.
- Refreshing, storing the pushed values and serving fit in one Worker on the free plan, with no third-party store.
- The price: **the whole DNS zone must move to Cloudflare**, mail records included.

If moving DNS is not acceptable, use **Astro on Vercel with ISR** (no JavaScript, DNS stays put), or **Next.js on Vercel** if Next.js itself is wanted. Both accept old values on the first visit after a quiet spell, and need an outside store for pushed values. Do not pick Next.js on Cloudflare for this site.

The speed gap between hosts was not measured. The choice of host rests on freshness, storage and DNS. The choice of framework rests on the measured JavaScript.

## Comparison

| | A: Next.js on Vercel | B: Next.js on Cloudflare (vinext) | C: Astro on Cloudflare (recommended) |
|---|---|---|---|
| Client JS, brotli (measured) | 116 kB | 123 kB | 0 |
| How values refresh | ISR: on the next visit after `revalidate` | ISR on Workers Cache, or vinext Response Store: on visit | Durable Object alarm: on a timer |
| Cache shared by | All regions (durable ISR, global purge) | Workers Cache: per data center plus upper tier. Response Store: durable | One object, one copy for everyone |
| Shortest practical refresh | Seconds, only while visited | Seconds, only while visited | 15 s or less, always |
| First visit after a quiet period | Old page at once, however old | Workers Cache: old page, or a render if evicted. Response Store: old page | Current values, after a small render |
| Store for pushed values | Outside store (for example Redis) | KV or Durable Object | The same Durable Object |
| Monthly cost here | EUR 0 (Hobby); Pro is USD 20 | USD 0; paid is USD 5 minimum | USD 0; paid is USD 5 minimum |
| Use restriction on free plan | Personal or non-commercial only | None found | None found |
| DNS | Add records where DNS is now | Move nameservers | Move nameservers |
| Maturity risk | Low | High | Low to medium (you write the refresh object) |

All three can put values in the first response.

## JavaScript shipped (measured)

One page, one server-rendered value. Production build served locally (`next start`, `vite preview`, `astro preview`, SvelteKit `adapter-node`), loaded in headless Chromium 156. Every file was recompressed with gzip level 9 and brotli quality 11. Favicon excluded. Real CDNs compress a little differently. This is a floor: no CSS, fonts or components.

| Build | External JS files | Raw bytes | gzip | brotli | HTML gzip |
|---|---|---|---|---|---|
| Next.js 16.5.3 App Router, `revalidate = 15` | 5 | 458,697 | 136,459 | 116,082 | 1,679 |
| Next.js 16.5.3, Cache Components | 5 | 460,430 | 136,863 | 116,379 | 1,764 |
| vinext 1.4.9 (Vite 8.4.5) | 6 | 468,382 | 141,663 | 123,280 | 2,267 |
| SvelteKit 3.7.0 (Svelte 5.63.0), default | 10 | 86,510 | 33,769 | 30,617 | 643 |
| SvelteKit, `csr = false` | 0 | 0 | 0 | 0 | 192 |
| Astro 7.5.3, `@astrojs/cloudflare` 15.0.0 | 0 | 0 | 0 | 0 | 160 |
| Next.js Pages Router, `unstable_runtimeJS: false` | 0 | 0 | 0 | 0 | 229 |

React 19.3.1 for all Next.js builds. HTML sizes include inline scripts (about 1.4 kB gzip for Next.js).

- Next's scripts load `async`, so they do not block the first paint of server HTML. The cost is bandwidth and phone CPU during load, not a blank page. Time to visible content was **not** measured.
- The Pages Router switch gets Next.js to zero, but it is an `unstable_` flag on the older router. Not recommended.
- An optional hand-written script that fetches fresh values after load is about 170 bytes raw, 111 brotli.

## A: Next.js on Vercel

**SWR.** Export `revalidate`, or use `use cache` with `cacheLife`. After the interval, the next request gets the cached page and triggers regeneration ([Next ISR](https://nextjs.org/docs/app/guides/incremental-static-regeneration), [cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife)). Vercel keeps ISR output durably in one function region, caches it in CDN regions, and pushes each new version to all of them ([Vercel ISR](https://vercel.com/docs/incremental-static-regeneration)).

- A `cacheLife` with `expire` under 5 minutes or `stale` under 30 s is left out of the prerender ([cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife#prerendering-behavior)). So the `seconds` preset is wrong here; use for example `{ stale: 30, revalidate: 15, expire: 86400 }` (measured: builds as static with 15 s revalidation).
- Plain `use cache` is in memory and typically does not persist across serverless requests ([use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)). Vercel's Runtime Cache is regional and may evict early ([Runtime Cache](https://vercel.com/docs/runtime-cache)). Neither is a store.

**Quiet period.** The CDN may evict a rarely requested page, but the durable ISR copy answers, so no function runs in the visitor's path ([ISR pricing](https://vercel.com/docs/incremental-static-regeneration/limits-and-pricing)). The copy lasts until it goes unaccessed for 31 days, and each deployment has its own ([ISR](https://vercel.com/docs/incremental-static-regeneration)). The catch: the visitor sees values from the last regeneration, possibly days old. Default `expire` is one year ([CDN caching](https://nextjs.org/docs/app/guides/cdn-caching)).

- Next documents that past `expire` the request waits for a fresh render ([cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife#expire)). Whether Vercel's ISR cache honors this was not verified.
- A function returning `s-maxage` plus `stale-while-revalidate` bounds staleness, but loses the durable cache: CDN entries are per region and best effort, so after a quiet period the visitor waits for the function ([CDN cache](https://vercel.com/docs/caching/cdn-cache)).
- A small script could fetch current values after load. That corrects the screen, not the first response.
- Vercel's own timer cannot keep it fresh for free: Hobby cron runs once a day at most ([cron](https://vercel.com/docs/cron-jobs/usage-and-pricing)).
- Set the function region to Europe (for example `fra1`). The default is Washington, D.C., and Hobby gets one region ([regions](https://vercel.com/docs/functions/configuring-functions/region)).

**Cost and terms.** Hobby includes 100 GB transfer, 1M CDN requests, 1M function invocations and 4 CPU-hours ([Hobby](https://vercel.com/docs/plans/hobby)), plus 1M ISR reads and 200k ISR writes ([pricing](https://vercel.com/pricing)). Exceeding limits can pause the team for 30 days ([fair use](https://vercel.com/docs/limits/fair-use-guidelines)). The [terms](https://vercel.com/legal/terms) limit Hobby to "personal or non-commercial use", allow Vercel to disable Hobby sites without notice, and let it use Hobby content for model training unless you opt out. Pro (USD 20) is over budget.

**Pushed values.** A route handler that checks a shared secret, writes the value and revalidates the page. It needs a durable store, and Vercel's own are too small for frequent pushes: Global Config has 250 writes a month on Hobby ([limits](https://vercel.com/docs/global-config/global-config-limits)), Blob 2,000 advanced operations, which include uploads ([Blob pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing)). A Marketplace Redis works, for example Upstash free: 500k commands a month, 250 MB ([Upstash](https://upstash.com/pricing/redis)).

**DNS.** An `A` record for the apex (and `CNAME` for `www`) at the current DNS provider is enough; mail records are untouched. Nameservers need not move ([add a domain](https://vercel.com/docs/domains/working-with-domains/add-a-domain)). Vercel recommends `www` as the primary name ([redirects](https://vercel.com/docs/domains/working-with-domains/deploying-and-redirecting)).

## B: Next.js on Cloudflare

**Adapter.** Cloudflare now recommends **vinext**, a reimplementation of the Next.js API on Vite, and calls it beta. OpenNext is for existing apps ([Next guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/), [OpenNext](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/)). vinext's README says Cache Components is only partly implemented ([README](https://github.com/cloudflare/vinext)).

**SWR.** Two main setups ([vinext caching](https://github.com/cloudflare/vinext/blob/main/docs/caching.mdx)):

- *Response Store* (vinext's recommendation): Workers Cache, backed by R2 and a Durable Object. Durable, but the most moving parts.
- *Workers Cache plus KV*: no durable backing, so eviction or a regional miss can require a render.

**Quiet period.** Depends on the setup, as above. Either way refreshes are driven by visits.

**Other limits.** The free plan allows 10 ms CPU per request ([limits](https://developers.cloudflare.com/workers/platform/limits/)); Cloudflare notes that server rendering typically uses 10 to 20 ms. Whether this page fits is unmeasured. Workers Cache purges are limited to 5 a minute, burst 25, shared across the account ([purge limits](https://developers.cloudflare.com/cache/how-to/purge-cache/)).

Cost, pushed values and DNS are as for C.

## C: Astro on Cloudflare

Chosen as the lighter alternative: static-first, zero JS by default (measured), components and content handling for a CV page, and official adapters for both Cloudflare and Vercel. Page code stays portable between hosts; the Durable Object does not.

**Design.**

1. One Durable Object ([a single, globally addressed instance](https://developers.cloudflare.com/durable-objects/)) holds a snapshot of all Signals. An alarm fetches the sources, each at its own interval, and writes the snapshot.
2. The page is rendered on demand: the Worker reads the snapshot and renders. CSS, images and the CV PDF are static assets.
3. The owner's server sends Home facts as an authenticated `POST`; the object stores value and time. If the server is offline, nothing on the page waits for it; the render hides or labels values that are too old.
4. A failed source keeps its last value. Visitors never wait on a third-party API. If the object cannot be read (for example, a free-plan limit is hit), render the page without Signals.

Astro supports a custom Worker entrypoint for exporting a Durable Object ([Astro Cloudflare adapter](https://docs.astro.build/en/guides/integrations-guide/cloudflare/)). Put the object in the `eu` jurisdiction ([data location](https://developers.cloudflare.com/durable-objects/reference/data-location/)). Catch errors in the alarm and always set the next one: automatic retries stop after 6 ([alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)).

**Free-plan arithmetic** for a 15 s alarm ([Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)):

| Resource | Use per day | Free allowance |
|---|---|---|
| Alarm invocations | 5,760, plus one per page view | 100,000 requests |
| Rows written (alarm plus snapshot) | about 11,520 | 100,000 |
| Duration, even if never idle | at most 11,060 GB-s | 13,000 GB-s |

Workers itself: 100,000 requests a day, 10 ms CPU, static asset requests free ([pricing](https://developers.cloudflare.com/workers/platform/pricing/)). The paid plan (USD 5 minimum) is within budget if CPU runs short.

**Why not rely on Workers Cache.** It offers real SWR: set `max-age` and `stale-while-revalidate` (not `s-maxage`, which disables stale serving), and hits skip the Worker ([Workers Cache](https://developers.cloudflare.com/workers/cache/), [configuration](https://developers.cloudflare.com/workers/cache/configuration/)). But with very little traffic, hits are rare: entries are evicted by popularity ([retention](https://developers.cloudflare.com/cache/concepts/retention-vs-freshness/)), every deploy starts cold by default, and there is no pre-warm API ([limitations](https://developers.cloudflare.com/workers/cache/limitations/)). With it on, static asset requests are billed too. Start without it. Astro can add it later through route caching, whose Cloudflare provider is still experimental ([route caching](https://docs.astro.build/en/guides/caching/)); measured locally it emits `Cloudflare-CDN-Cache-Control: public, max-age=15, stale-while-revalidate=86400`.

**Why not KV or the Cache API.** KV's free plan allows 1,000 writes a day, fewer than 15 s updates need, and reads lag by the `cacheTtl` (minimum 30 s, default 60 s) ([KV limits](https://developers.cloudflare.com/kv/platform/limits/), [reads](https://developers.cloudflare.com/kv/api/read-key-value-pairs/)). The Cache API is per data center and ignores `stale-while-revalidate` ([Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)). Cron Triggers go no finer than a minute ([cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/)).

**Terms.** No non-commercial clause found. Cloudflare may end free services at its discretion, and an updated agreement takes effect 2027-01-15 ([terms](https://www.cloudflare.com/terms/)).

**DNS.** A Worker custom domain needs an active Cloudflare zone ([custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)). On the free plan that means changing nameservers; keeping DNS elsewhere (CNAME setup) needs Business or higher ([partial setup](https://developers.cloudflare.com/dns/zone-setups/partial-setup/)). To keep mail working ([full setup](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)):

1. Copy every record. Cloudflare's scan is not guaranteed to find all: check MX, SPF, DKIM, DMARC and mail host names by hand.
2. Keep mail records DNS-only (not proxied).
3. If DNSSEC is on, turn it off at the registrar before switching, and re-enable it afterwards.

### Astro on Vercel (the fallback)

`@astrojs/vercel` has an `isr` option with an `expiration` in seconds, giving the same caching behavior as A with no client JS ([Astro Vercel adapter](https://docs.astro.build/en/guides/integrations-guide/vercel/#isr)). Not built or measured here.

## Other alternatives

- **Hand-written Worker**: no JS and the fewest dependencies, same Durable Object design. Rejected because templating, asset hashing and CSS handling would be hand-built.
- **SvelteKit**: `csr = false` gives no JS; the default is about 31 kB brotli. Nothing it offers here that Astro does not.

## CV PDF

Nothing found that makes either host hard if the PDF is generated in CI and deployed as a static file. Running a headless browser inside a host's own build step was not checked.

## Not verified

- No real-network timing from the Netherlands, and no 4G test. The 1 s target is unproven for every option.
- Cache hit, eviction and cold-start behavior is documented only. No cold-start durations.
- CPU time per render on Workers Free, for Astro and vinext alike.
- Latency from a Dutch visitor to an EU Durable Object.
- Whether Vercel ISR honors Next's `expire`.
- Rate limits and terms of the Signal sources, which decide whether 15 s polling around the clock is acceptable. A slower interval while there are no visitors is an easy change.
- The Cloudflare agreement taking effect 2027-01-15.
- Any payment-method requirement for R2 (only relevant to B).
- Layout shift: avoid it by reserving space for each Signal; this matters only if values are updated after load.
