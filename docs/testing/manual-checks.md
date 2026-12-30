# Manual checks

What a person still has to look at, because a test can't judge it. Each ticket adds its own lines; remove a line once it is checked.

- [ ] The LinkedIn link in `content/profile.yaml` opens Vic's profile. The address comes from the CV prototype, and LinkedIn can't be checked by a program. (#26)
- [ ] The Signals look right in every situation, in light and dark, on a laptop and a phone: run `pnpm dev` and go through `?signals=` as listed in `src/signals/made-up.ts`. (#29)
- [ ] `?hue=` from 0 to 350 gives a page that still looks good, not just a readable one. (#29)
- [ ] The CV PDF (`dist/cv-sample.pdf` after `pnpm build`, until the CV is published) looks right: the two-line name, the round photo with five rings running off the paper, the timeline with a filled dot for the current role, and green headings. (#42)
- [ ] A home printer cuts the outer edge of the CV's rings without spoiling it. (#42)
- [ ] After publishing the CV: "Read my CV" opens it on a phone and a laptop, and its email address and links work from the PDF reader. (#42)
- [ ] "Email me" opens your mail program with the address filled in, on a phone and a laptop, and the copy button's address pastes into it. (#41)
- [ ] Underlines, arrows, the focus ring, selected text and the "Copied" bubble look right, light and dark. On a phone the arrows stay put and a press shrinks slightly. (#41)
- [ ] `pnpm write` opens the side-by-side view in your browser, and both halves are comfortable to read on your screen while you type. (#43)
- [ ] `?signals=changing`, left open on a laptop and a phone: every 20 seconds something changes without a jump or a flash. (#30)
- [ ] `?signals=playing` on a real phone, light and dark: the record spins and bumps smoothly, the bird and note icons nod in step with it, and the rings pass behind the photo and text without a scroll bar. (#38)
- [ ] `?signals=changing`, left open on a phone: the record slides out and in as music starts and stops, and the bird stays on the beat after the tempo changes. (#38)
- [ ] `?signals=changing` on a laptop and a real phone, light and dark: on a new song the record whips in and springs out with its spin, thick ring and note hop, the title rises and the colour sweeps smoothly from the record; the change to Lately is calm. Compare with `prototype/touches`. (#39)
- [ ] `?signals=playing`, reloaded on a laptop and a phone: the text is there at once, and after about half a second the record comes out of its sleeve without a flash of it being out first. (#39)
- [ ] The bird on a real phone and with a mouse: a tap hops and then chirps, the beak and the three strokes look right, and pointing at it makes it hop. `?signals=changing` brings a new bird in from above. (#40)
- [ ] `?signals=playing` on a laptop and a real phone: you can tell at a glance that the record spins, and spinning it by hand is fun.
- [ ] A click or tap on the photo and on the cover feels good, on a laptop and a real phone, light and dark.
- [ ] The one-column layout on a real phone, light and dark, in every `?signals=` situation: it feels centred and calm, and the step sideways of the cover when music starts or stops is smooth.
- [ ] On the deployed site, install it from the browser's menu on a phone (Android and iPhone) and a laptop: the icon looks right, it opens in a window of its own, and links to elsewhere open in the browser.
- [ ] With music you know playing, tap the vinyl on the beat, on a real phone and with a mouse: the rings and the bump follow the music from there.
- [ ] `?signals=lately` on a real phone: a tap lets the record peek out and another puts it back. (#40)
- [ ] `?signals=playing` on a real phone, also an iPhone: the strip of record beside the cover is easy to grab and coasts nicely, and a swipe anywhere else on the Record scrolls the page. (#40)
- [ ] Once `vtvc.nl` is attached: a link sent in WhatsApp, Slack or LinkedIn shows the name, the description and the share image. (#44)
- [ ] The "V" reads well in a tab, light and dark, and in Safari. (#44)
- [ ] On a real phone on a slow connection, the first visit may keep the phone's own font instead of Hanken Grotesk, so that nothing jumps. Check that this looks acceptable, and that a reload shows Hanken. (#28)
- [ ] On a real iPhone and Android phone, light and dark, with `?signals=changing` left open: the browser's bars have the page's colour and follow each new song. Safari may take it from the page itself rather than from the theme colour, so also look during a sweep. (#47)
- [ ] On the deployed site with Spotify connected, leave a page open beside Spotify for more than 10 minutes: each new song still appears within about 20 seconds, without a refresh. (#47)
- [ ] After the deploy, the live site shows the bird that https://birb.vtvc.nl lists as heard last, and with the page left open a newer one appears within a few minutes. (#31, #32)
- [ ] The Connect page looks right on a laptop and a phone, light and dark: in a preview, open `/connect`, `/connect?connect=signed-in` and `/connect?result=refused`. (#33)
- [ ] On the deployed site, sign in at `/connect` and open the calendar reminder on your phone: it lands in your calendar, 30 days before the end date, with a working link back. (#33)
- [ ] On the deployed site with Spotify connected, on a laptop and a phone: a track you play appears on an open page within about 15 seconds, with its cover and a link that opens it in Spotify. After pausing it goes within about 3 minutes, and a podcast shows nothing. (#34)
- [ ] On the deployed site with Spotify connected: with a track you know playing, the record bumps in time with it (or at half or double), a few seconds after the track appears on an open page. (#36)
- [ ] On the deployed site with Spotify connected and nothing playing: Lately shows an album you recognise, with its cover, and the title opens it in Spotify. (#35)
- [ ] On the deployed site with Spotify connected, light and dark: play a few albums with clearly coloured, black-and-white, cream and sepia covers, and one that is mostly tan or khaki. The page takes the colour you would pick, only as strongly as the cover has it, or grey with a black record. A warm colour has to be fairly strong to count, so that cream and sepia don't. (#37)
- [ ] On a laptop and a real phone, light and dark: pointing at the photo and the cover leans them gently, a click tips them much harder, and a swipe or drag across the cover turns it over to the artist's picture with the page fading to its colour as smoothly as for a new song. A new song shows the cover again. On the deployed site with Spotify connected, check it with now playing and with Lately. (#53)
