# Page colour from an album cover

Research for [#21](https://github.com/vicvancooten/vtvc.nl/issues/21), dated 2026-12-24. The colour rules come from [#9](https://github.com/vicvancooten/vtvc.nl/issues/9) (only hue from the cover), the refresh rules from [#14](https://github.com/vicvancooten/vtvc.nl/issues/14).

## Recommendation

**Work the hue out ourselves, in the Durable Object, from Spotify's smallest cover.**

1. When the record to show belongs to a new album, fetch its 64 px image, decode it with [jpeg-js](https://github.com/jpeg-js/jpeg-js) and run the hue histogram below. The answer is a hue or "neutral".
2. Save the answer with the record and publish both together, so the first response already has it. The page does no image work.
3. Set `--album` to `oklch(.6 .16 H)`, or `oklch(.6 0 0)` for neutral. The existing CSS then works unchanged.

**Fallback: the neutral page** (chroma 0). Use it when the cover has no real colour, and also when the fetch or decode fails. Never carry the previous record's colour over to a new one.

This rests on two things that are **not settled**. Read them before building:

- **Spotify's terms are ambiguous** about deriving a colour. The design guidelines tell partners to do it in playback views, while the policy forbids analysing Spotify content. See [Terms](#4-do-spotifys-terms-allow-it).
- **Cloudflare's documentation contradicts itself** about the CPU limit of a Durable Object on the free plan. See [CPU](#1-does-it-fit-the-free-plan).

If the Durable Object turns out to get too little CPU, swap the decoder for [@jsquash/jpeg](https://github.com/jamsinclair/jsquash/tree/main/packages/jpeg) (WASM). If that does not fit either, ship the neutral page. If the terms risk is not acceptable, use one fixed colour and derive nothing.

## 1. Does it fit the free plan?

### Documented limits

| Where the code runs | CPU on the free plan | Source |
| --- | --- | --- |
| Worker, HTTP request | 10 ms | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time) |
| Worker, Cron Trigger | 10 ms | same |
| Durable Object, request or alarm | **Unclear.** 30 s by one reading, 10 ms by another | [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/) |

The Durable Objects page lists "30 seconds (default)" per request with no free or paid split, and says the default applies to "HTTP request, WebSocket message, or Alarm". The same answer also says Durable Objects "have the same per invocation CPU limits as any Workers do" and links to the plan table, where free is 10 ms. An [open issue on Cloudflare's docs](https://github.com/cloudflare/cloudflare-docs/issues/35901) (2026-12-01, no answer yet) asks exactly this. Alarm handlers also have a wall time limit of 15 minutes, which is not the issue here.

The Workers page also says each isolate "has some built-in flexibility" for a Worker that "infrequently runs over the configured limit". A cover is decoded only when the album changes, but I would not design around that flexibility.

So the design should be cheap enough for 10 ms and simply benefit if the object gets more.

### What Spotify serves

The API describes album images only as "The cover art for the album in various sizes, widest first" ([get album](https://developer.spotify.com/documentation/web-api/reference/get-an-album)). All 44 albums I looked up with client credentials returned 640, 300 and 64 px, all baseline JPEG. Currently playing tracks carry the same album image list ([OpenAPI schema](https://developer.spotify.com/reference/web-api/open-api-schema.yaml)). The sizes are not promised, so pick the narrowest image and do not assume 64.

| Size | Median bytes | Largest |
| --- | --- | --- |
| 640 | 87,778 | 332,805 |
| 300 | 24,433 | 70,723 |
| 64 | 2,235 | 5,112 |

### Measured cost

**A local timing is only a proxy.** Node 22.24.0 on a laptop (i9-13900H), decoding the 44 Spotify files. Cloudflare's hardware and runtime will differ, and I deployed nothing. "Cold" is the first run in a fresh process, "warm" is after the code has been optimised. Both times are decode plus histogram, in ms. Loading the decoder is left out.

| Size | Decoder | Warm, median | Cold, median |
| --- | --- | --- | --- |
| 64 | jpeg-js (pure JS) | about 0.6 | about 11 |
| 64 | @jsquash/jpeg (WASM) | about 0.3 | about 7 |
| 300 | jpeg-js | about 11 | about 55 |
| 300 | @jsquash/jpeg | about 6 | about 24 |
| 640 | jpeg-js | about 50 | about 113 |
| 640 | @jsquash/jpeg | about 30 | about 58 |

The cold figures are sums of separate medians for decode and pick, so read them as rough.

- **Only 64 px is realistic under 10 ms.** Warm it is far below. A cold first run is at about the limit on a fast laptop.
- **The same alarm does other work** (reading Spotify's JSON, storing plays, the nightly choice). That shares the budget and was not measured.
- **The bundled Worker runs in local workerd** 1.20261217.1 on all 46 test covers. Local workerd does not enforce the CPU limit.
- **Measure early in the build**: deploy, then read the CPU time of the alarm in Workers Logs.

jsquash needs the `.wasm` file imported and initialised by hand in a Worker ([example](https://github.com/jamsinclair/jsquash/blob/main/examples/cloudflare-worker-esm-format/README.md)). That is why jpeg-js is first choice.

Not needed: [Cloudflare Images](https://developers.cloudflare.com/images/optimization/binding/) can resize inside a Worker (5,000 free transformations a month, [pricing](https://developers.cloudflare.com/images/pricing/)), but its documented [output formats](https://developers.cloudflare.com/images/get-started/limits/#output-formats) are image files, so something still has to decode.

## 2. Does a source give the colour already?

**Not Spotify, not in anything it documents.**

| Source | Colour of a cover? |
| --- | --- |
| Spotify Web API | No. An image is `url`, `height`, `width`. `primary_color` exists only on playlists and playlist entries ([schema](https://developer.spotify.com/reference/web-api/open-api-schema.yaml)) |
| Spotify oEmbed | No. Title, embed code and thumbnail ([guide](https://developer.spotify.com/documentation/embeds/tutorials/using-the-oembed-api), and one live call) |
| Spotify iFrame API | No. The only colour option is `theme: dark` ([reference](https://developer.spotify.com/documentation/embeds/references/iframe-api)) |
| Apple Music API | Yes, `bgColor`, "The average background color of the image" ([Artwork](https://developer.apple.com/documentation/applemusicapi/artwork)). Needs the [Apple Developer Program](https://developer.apple.com/programs/whats-included/) (99 USD a year, [developer tokens](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens)), so not free. An average is also the weakest method below |
| iTunes Search API, Deezer search | No colour field in live responses |
| TIDAL API | The spec has `selectedPaletteColor`, "Selected color from the extracted artwork palette" ([OpenAPI](https://tidal-music.github.io/tidal-api-reference/tidal-api-oas.json)). Needs a developer account and matching each album across services. Not tested, terms not reviewed for this use |

The embed player visibly colours itself, but no documented API hands that colour out. I did not inspect its internals.

## 3. Which method picks what a person would pick?

### Test

46 real covers from the [Cover Art Archive](https://musicbrainz.org/doc/Cover_Art_Archive/API), scaled to 64 px, run through five methods and drawn as the page would look, light and dark. The covers are not from Spotify because its terms forbid putting Spotify content into AI tools (see below). They are copyrighted and are not in the repo. The judgements are mine from looking at them, **not a user test**.

| Method | Cost of picking at 64 px, cold unless noted | Verdict |
| --- | --- | --- |
| Average colour | under 1 ms warm, not timed cold | Muddy or neutral. Loses accents: the red sticker on *Yeezus*, the Velvet Underground banana |
| Most common colour (MMCQ) | about 1 ms warm, not timed cold | Picks the background. Loses the same accents, and calls the mostly red *Modal Soul* blue |
| [node-vibrant](https://github.com/Vibrant-Colors/node-vibrant) 4.0.4 "Vibrant" | about 7 ms | **Invents colour.** Teal for Metallica's black album, *Back in Black* and *Unknown Pleasures*, blue for *AM* and Adele's *21*, red for *Closer*, green for *Sound of Silver* |
| [Material Color Utilities](https://github.com/material-foundation/material-color-utilities) | about 60 ms (13 ms warm) | Mostly sensible, some faint odd tints (olive for *21*). Far too expensive |
| **Hue histogram with a neutral answer** | about 4 ms | Best. See below |

Spotify's guidelines name Android Palette. node-vibrant is a JavaScript relative of it, and its failure comes partly from making up missing swatches. I did not test Android's own library.

### Hue histogram results

- **Neutral for 17 of 46**, all black, white, grey or nearly so: *Mezzanine*, *The Joshua Tree*, *xx*, *To Pimp a Butterfly*, *Born to Run*, *Vespertine* and the like. Cream and sepia covers (*Rumours*, a sepia Beatles photo) also come out neutral. A person might call those warm.
- **Small vivid accents are found**: *Yeezus* red, the banana yellow, *London Calling* green, *OK Computer* blue.
- **Where it fails: skin.** *Blonde* comes out orange from skin, although a person would say green (the hair) or nothing. *Thriller* comes out orange-brown, although the cover reads as black and white.
- **Debatable**: *The Dark Side of the Moon* (orange, out of a whole rainbow on black), *Discovery* (amber from 1% coloured pixels), *Lonerism*, *Visions*, *Wish You Were Here*.
- **Stability**: the thresholds were chosen beforehand and not tuned. Changing them, or using 300 px, altered at most 3 of 46 answers per change, nearly all on borderline covers like *Discovery*.

### When the page should be neutral

When fewer than 1% of pixels are clearly coloured. A near-grey pixel has a hue number too, but it is noise. Forcing a hue from it is what makes node-vibrant turn black covers teal.

### The method

Pixels are converted to [OKLab](https://bottosson.github.io/posts/oklab/). Keep those with chroma of at least 0.045 and lightness from 0.25 to 0.97. Under 1% kept means neutral. Otherwise build a 36-bin hue histogram weighted by chroma, take the smoothed peak, and average the hues within 30 degrees of it.

```js
const LIN = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** RGBA bytes to a hue in degrees, or null for a neutral page. */
export function coverHue(px) {
  const bins = new Array(36).fill(0);
  const kept = [];
  for (let i = 0; i < px.length; i += 4) {
    const r = LIN[px[i]], g = LIN[px[i + 1]], b = LIN[px[i + 2]];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const C = Math.hypot(A, B);
    if (C < 0.045 || L < 0.25 || L > 0.97) continue;
    const h = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
    bins[Math.floor(h / 10) % 36] += C;
    kept.push([h, A, B]);
  }
  if (kept.length < 0.01 * (px.length / 4)) return null;

  const at = (i) => bins[(i + 36) % 36];
  const score = bins.map((_, i) => 3 * at(i) + 2 * (at(i + 1) + at(i - 1)) + at(i + 2) + at(i - 2));
  const peak = score.indexOf(Math.max(...score)) * 10 + 5;
  let a = 0, b = 0;
  for (const [h, A, B] of kept) {
    if (Math.abs(((h - peak + 540) % 360) - 180) <= 30) { a += A; b += B; }
  }
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}
```

Call `jpeg.decode(bytes, { useTArray: true }).data` to get the input.

`--album` has a fixed lightness of .6 because the prototype also uses it directly, for the rings and the record label. The chroma of .16 is the highest cap in #9, so muted covers get the same strength of tint as vivid ones. That follows "only the hue comes from the cover".

## 4. Do Spotify's terms allow it?

**Ambiguous.** These are quotes and my reading, not legal advice. Two versions matter: the one in force (15 May 2025) and the new [Terms](https://developer.spotify.com/terms) and [Policy](https://developer.spotify.com/policy), which apply to existing developers from 7 January 2027 ([announcement](https://developer.spotify.com/blog/2026-12-08-updates-to-spotify-for-developers)). Links go to the new pages. Unless noted, the wording below is also in the old ones, checked in archived copies of the [terms](https://web.archive.org/web/20260925140751/https://developer.spotify.com/terms), [policy](https://web.archive.org/web/20260925140752/https://developer.spotify.com/policy) and [design guidelines](https://web.archive.org/web/20260925140751/https://developer.spotify.com/documentation/design).

### For

[Design guidelines](https://developer.spotify.com/documentation/design#playing-views), under "Playing views", listed as a **DO**:

> Extract artwork color for background (Android Palette). If not possible, use Spotify color #191414.

It applies "In all playback views where content from Spotify is playing (fullscreen views, widgets, bars, skipped song notifications)". The page calls itself guidance for "any external developer integrating Spotify into their product".

### Against

[Policy III](https://developer.spotify.com/policy#iii-some-prohibited-applications):

> Do not analyze the Spotify Content or the Spotify Service for any purpose, including without limitation, creating new or derived listenership metrics, benchmarking, functionality, usage statistics, user metrics, or building profiles of users, ...

[Terms IV](https://developer.spotify.com/terms#section-iv-restrictions) forbids "modifying, editing, altering, creating derivative works" of Spotify Content, then allows: "You may adjust the size of metadata or cover art as necessary". "Spotify Content" includes cover art.

### How they fit together

The design guidelines are part of the agreement ("Documentation"), but: "If there is an irreconcilable conflict between these Developer Terms and any other document(s) comprising the Developer Agreement, these Developer Terms shall govern." The Policy is part of the Terms.

- A narrow instruction to take a colour is strong evidence that Spotify does not mean colour extraction by "analyze". That is the reading I would act on.
- It is written for playback views. A personal page showing what its owner is playing, or the album of the week, is not clearly one. The album of the week is not playing at all.
- **Nothing I read expressly permits a web page to take its colour from a cover**, and nothing names it as forbidden.
- Keep the hue only with the record it belongs to. A growing album-to-colour table would run into "you may not create persistent copies of, store, aggregate or create compilations or databases of Spotify Content" ([Terms](https://developer.spotify.com/terms#section-iv-restrictions), new wording; the old terms also forbid compilations and databases beyond what is strictly necessary).

The other rules on showing covers (unaltered, rounded corners, logo, link back) are unaffected by the page colour. The new policy also says the app must not adopt a "color scheme" (among other things) that would make a reasonable user believe it is a Spotify product.

### A wider rule this turned up

The new [Terms](https://developer.spotify.com/terms#section-iv-restrictions), about AI coding tools (new wording):

> you are strictly prohibited from inputting, or directing the AI-Assisted Development Tool to input, any other Spotify Content into any AI-Assisted Development Tool for any purpose.

Documentation and the APIs themselves are allowed. The version in force already forbids "otherwise ingesting Spotify Content into a machine learning or AI model". **While building this site, coding agents must not be shown real API responses or Spotify covers.** Test data needs to be made up.

## 5. Fallback

| Case | Page |
| --- | --- |
| Black, white or grey cover | Neutral. This is the right answer, not a failure |
| Image missing, fetch or decode fails | Neutral, retried at a later refresh |
| Over the CPU limit | The run is terminated ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)), so do not count on a `try` to catch it. Save the record as neutral **before** computing the colour, then update it, and do not retry the same cover endlessly |
| CPU limit too low in general | Try @jsquash/jpeg, then drop derivation |
| Terms risk not accepted | One fixed colour, for example the CV's green (`#2c5a48`) |

## Choices left open

- Accept the terms ambiguity, ask Spotify first, or use a fixed colour.
- Neutral or the CV's green when there is no colour. I recommend neutral.
- Full-strength tint for muted covers (as above), or let the page follow how strong the cover's colour is.
- Whether cream and sepia covers should get a warm tint. Lowering the chroma threshold to 0.035 did that for the sepia one.

## Not verified

- The CPU limit of a free plan Durable Object, and real CPU time on Cloudflare.
- The CPU cost of everything else the alarm does.
- How Spotify's own 64 px images differ in result. The method comparison used Cover Art Archive images scaled by me.
- Whether people agree with the picks. No user test.
- Android Palette itself.
- The legal reading of the Spotify clauses, and whether #191414 is required when extraction is not used.
- Terms of the Apple and TIDAL colour fields for this use.
