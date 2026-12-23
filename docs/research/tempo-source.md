# Tempo source for the record

Research for [#4](https://github.com/vicvancooten/vtvc.nl/issues/4), dated 2026-12-23. Constraints come from [#3](https://github.com/vicvancooten/vtvc.nl/issues/3). The research itself used no Spotify key; the key test below was run afterwards.

## Key test result

Run on 2026-12-23 with the existing app (Personal tier), client credentials flow. The token request and `GET /v1/tracks/{id}` returned 200; `GET /v1/audio-features/{id}` returned 403 for both test tracks. **Spotify does not give this app tempo, so the "No" row applies: ReccoBeats, with GetSongBPM as fallback.**

## Recommendation

| Does the existing Spotify app return tempo? | Source | Fallback |
| --- | --- | --- |
| Yes | Spotify Audio Features | ReccoBeats |
| No | ReccoBeats, looked up by Spotify track ID | GetSongBPM (coverage still to be tested) |

- **If Spotify works**, it needs no second service and no ID matching. It is also fragile: the endpoint is documented only for the Business tier, marked deprecated, and Business is meant for registered businesses (see below). Keep ReccoBeats wired as the fallback.
- **If it does not**, ReccoBeats returned a tempo for all 16 test tracks, needs no key and is free. It is run by what reads as one maintainer, offers no uptime guarantee and can shut down without notice ([terms](https://reccobeats.com/docs/documentation/terms-of-service)).
- **Why GetSongBPM as fallback:** it is independent of ReccoBeats, free, and its conditions are simple (a backlink). It was not tested, because it needs a key. If the backlink or the sign-up is unwelcome, the fallback is no tempo at all, which the record must handle anyway.

Two Spotify rules affect the record itself, whichever source wins. See "Rules that affect the record".

### How to read the key test

In the Developer Dashboard the app overview shows its "Web API tier" ([access tiers](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers)). Then call `GET /v1/audio-features/{id}` and look for `tempo`. A Personal tier app should not be expected to work: the endpoint is in the [Business reference](https://developer.spotify.com/business/documentation/web-api/reference/get-audio-features) and the Personal reference page for it does not exist.

## Spotify

### The November 2024 restriction

On 2024-11-27 Spotify closed these to new use cases: Related Artists, Recommendations, Audio Features, Audio Analysis, Get Featured Playlists, Get Category's Playlists, 30-second preview URLs in multi-get responses, and algorithmic and Spotify-owned editorial playlists ([announcement](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api)).

- Affected: apps registered from that day, and existing development mode apps without a pending extension request.
- Exempt: "Applications with existing extended mode Web API access that were relying on these endpoints".

So an old key is not enough. The app must have had extended access and been using the endpoint.

### Later changes that matter for an existing app

| Date | Change | Source |
| --- | --- | --- |
| 2025-05-15 | New extended access only for larger, established apps. Apps already granted it and actively used within the terms were unaffected. | [blog](https://developer.spotify.com/blog/2025-04-15-updating-the-criteria-for-web-api-extended-access) |
| 2026-03-09 | Development mode, existing apps included: owner needs Premium, at most 5 authorised users. The one-Client-ID limit was later raised to 25. The cut in endpoints was postponed for existing apps. | [blog](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security) |
| 2026-03 | The removal of `external_ids` (which holds the ISRC) was reverted. The reference still marks the field deprecated. | [changelog](https://developer.spotify.com/documentation/web-api/references/changes/march-2026), [reference](https://developer.spotify.com/personal/documentation/web-api/reference/get-track) |
| 2026-07-20 | **Refresh tokens expire 6 months after the user authorised**, for existing apps too. Refreshing does not extend this. The site owner must sign in again twice a year, and the site must survive `invalid_grant`. | [blog](https://developer.spotify.com/blog/2026-06-18-refresh-token-expiration) |
| 2026-07-23 | Request quota counted per developer account. Numbers are not published. | [blog](https://developer.spotify.com/blog/2026-07-23-web-api-quota-updates), [quotas](https://developer.spotify.com/documentation/web-api/concepts/quota-modes) |
| 2026-12-08 | Development mode renamed Personal, extended quota renamed Business. Business needs a registered business, verification and approval. Pending extension requests must be filed again. | [blog](https://developer.spotify.com/blog/2026-12-08-updates-to-spotify-for-developers), [changelog](https://developer.spotify.com/documentation/web-api/references/changes/december-2026) |
| 2027-01-07 | New Developer Terms and Policy apply to existing developers. | same blog |

Also in force:

- **Inactivity:** Spotify may end access, or individual permissions, not used within 90 days ([terms](https://developer.spotify.com/terms)).
- **Revocation:** extended access may be revoked or downgraded if the app no longer meets the eligibility criteria ([terms](https://developer.spotify.com/terms)). Those criteria now describe businesses.

### Rules that affect the record

These are quotes plus my reading of them. This is not legal advice.

- **Artwork:** "Artwork must be kept in its original form. Don't animate or distort it in any way." Also "Don't crop the artwork in any way" ([design guidelines](https://developer.spotify.com/documentation/design)). A spinning, round record made from the album art breaks both. A square, still cover next to or behind a spinning plain record would not.
- **Synchronisation:** "Do not synchronize any sound recordings with any visual media" ([policy III](https://developer.spotify.com/policy)). The site plays no audio, so a bump timed to the owner's own playback is arguably outside this. That is not confirmed.
- **Other services:** "Do not create any product or service which is integrated with streams or any other content from another service" (same). Joining Spotify's now playing with a third-party tempo could be read as this.
- **Analysis:** the policy forbids analysing Spotify Content, including to create derived functionality (same). This rules out computing tempo from Spotify previews.
- **Transfer:** the terms restrict passing Spotify Content to third parties other than data processors ([terms](https://developer.spotify.com/terms)). Sending a track ID or ISRC to a tempo service is a grey area.
- **Caching:** only temporary caching of metadata and cover art, no databases, nothing stored indefinitely (same). Keeping the last known track for a fast first response fits if it is replaced and expires. A growing table of tracks and Spotify tempos does not.
- **Attribution:** show the Spotify logo and link each track or album back to Spotify ([policy II](https://developer.spotify.com/policy), design guidelines).
- **Commercial use:** the Personal tier is for personal, non-commercial projects. I read a CV site without ads or sales as that, but Spotify does not say.

## Other sources

| Source | Matched by | Price and limits | Terms | Alive? |
| --- | --- | --- | --- | --- |
| ReccoBeats | Spotify ID or ISRC | Free, no key, unpublished rate limit (429 with `Retry-After`) | Personal and commercial use; no attribution or caching rule stated | Yes, changelog 2026-07-22 |
| GetSongBPM | Artist and title search | Free with key, 3000 requests an hour | Backlink to getsongbpm.com mandatory | Site and API page listed |
| Deezer | ISRC or search | Free, no key | Non-commercial; no database; "shall not combine any Content with visual or audiovisual images" | Yes |
| AcousticBrainz | MusicBrainz ID | Free, no key | CC0 data | Frozen: no new data since 2022 |
| TIDAL | ISRC filter | Needs credentials | Non-commercial; temporary caching only | Yes, not tested |
| Soundcharts | ISRC or platform ID | From $50 a month | Paid | Yes, over budget |
| Own analysis of previews | n/a | Free compute | Preview terms forbid it | n/a |

- **ReccoBeats:** [introduction](https://reccobeats.com/docs/documentation/introduction), [terms](https://reccobeats.com/docs/documentation/terms-of-service), [rate limiting](https://reccobeats.com/docs/documentation/rate-limiting), [changelog](https://reccobeats.com/docs/changelog). Its terms say track metadata is aggregated from Spotify and the audio features are its own analysis. I could not check the second claim. It adds a risk that Spotify acts against it.
- **GetSongBPM:** [API page](https://getsongbpm.com/api). The page refused an automated fetch, so these details come from search result extracts of it. Read it before building. The API base is `api.getsong.co`.
- **Deezer:** [terms](https://developers.deezer.com/termsofuse). The clause on visuals sits badly with an animated record, which is why it is not the fallback.
- **AcousticBrainz:** [notice](https://acousticbrainz.org/) says data collection stopped and the API stays "for now". It also needs a MusicBrainz lookup first, which answered several of my calls with 503.
- **TIDAL:** the [OpenAPI spec](https://tidal-music.github.io/tidal-api-reference/tidal-api-oas.json) has a `bpm` track attribute and `filter[isrc]` on `/tracks`. [Developer terms](https://developer.tidal.com/documentation/guidelines/guidelines-developer-terms) read through search extracts only.
- **Soundcharts:** [pricing](https://developers.soundcharts.com/pricing).
- **Own analysis:** Apple says previews are streamed only, not downloaded or cached, and only to promote the content ([Search API](https://performance-partners.apple.com/search-api)). Deezer forbids local copies and allows excerpts only through its widget. Spotify forbids analysis. So I did not download any preview to test this. Libraries such as [Essentia](https://github.com/mtg/essentia.js/) (AGPL-3.0) exist, but lawful audio is the missing part. ReccoBeats also has an [upload endpoint](https://reccobeats.com/docs/documentation/Analysis/audio-features-extraction) with the same problem.
- **Not evaluated:** smaller paid or freemium vendors (FreqBlog, SonoVault, MeloData) turned up in search. I did not check their claims.

## Test results

Live calls on 2026-12-23. "Usual" is the commonly quoted tempo from general knowledge, not a measured or sourced value. Several values in one cell are different releases or submissions of the same song.

| Track | Usual | ReccoBeats | Deezer | AcousticBrainz |
| --- | --- | --- | --- | --- |
| Daft Punk, Get Lucky | 116 | 116 | 116 | 116 |
| The Weeknd, Blinding Lights | 171 | 171 | 171 | not checked |
| Bee Gees, Stayin' Alive | 104 | 104 | 104 | 104 to 108 |
| Queen, Another One Bites the Dust | 110 | 110 | none | 110 to 118 |
| OutKast, Hey Ya! | 159 | 80 | none | 80 |
| Kendrick Lamar, HUMBLE. | 150 | 150 | 150 | 150 |
| Dave Brubeck, Take Five | 174 | 169 to 174 | 172 | 98 |
| Massive Attack, Teardrop | 77 | 77 | 154 | 77, one 154 |
| Eefje de Visser, Bitterzoet | ? | 133 | none | none |
| Spinvis, Voor ik vergeet | ? | 212 | none | 106 |
| De Staat, Witch Doctor | ? | 145 | none | not checked |
| Goldband, Noodgeval | ? | 139 | none | none |
| Personal Trainer, The Lazer | ? | 176 | none | none |
| Sef, De leven | ? | 93 | 93 | 93 |
| Nils Frahm, Says | ? | 150 to 154 | 112 | 112, one 154 |
| Floating Points, LesAlpx | ? | 130 | none | 130 |
| **Tracks with a value** | | **16 of 16** | **8 of 16** | **11 of 14 checked** |

- **Half and double tempo happens** in all three: Hey Ya, Teardrop, Voor ik vergeet.
- **Some values are plainly unreliable:** sources disagree on Says by about 4:3, and AcousticBrainz has 98 for Take Five.
- **Matching:** ReccoBeats took a Spotify ID directly (checked with two) and ISRCs (all 16). An unknown ID gives an empty list with status 200. ISRCs for the test came from Deezer and MusicBrainz, where strict artist and title search missed some tracks. Expect the same from GetSongBPM.
- **Deezer** reports unknown tempo as `0`.

## When there is no known tempo

Spin the record at its normal steady speed and do not bump. Never guess a default tempo: a bump that is off the beat looks broken, while a record that only spins looks intended. Treat `0`, an empty result, an error and a timeout the same way, and let visitors see no difference in loading.

Also:

- Fold tempo into about 70 to 140 BPM by halving or doubling. The bump then stays on a musical pulse whichever octave the source chose.
- Fetch tempo in the background with the now playing refresh, so it never delays the page. Cache it for third-party sources.
- Tempo gives the rate, not where the first beat falls. Beat positions come from Spotify Audio Analysis, so with any other source the bump matches the pace but is not locked to the beat.
- Stop spin and bump for visitors who prefer reduced motion.

## Not verified

- Whether a previously extended app owned by an individual keeps Business access for good.
- GetSongBPM coverage, accuracy and current terms first hand.
- Coverage of the owner's usual music by any source. The test set is small and was not taken from real listening history.
- How ReccoBeats produces its values, its rate limit and its longevity.
- TIDAL coverage and limits.
- The previous Spotify Policy text. I read the version effective 2027-01-07.
- The legal reading of the Spotify, Deezer and Apple clauses above.
