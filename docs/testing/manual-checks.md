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
- [ ] `?signals=lately` on a real phone: a tap lets the record peek out and another puts it back. (#40)
- [ ] `?signals=playing` on a real phone, also an iPhone: the strip of record beside the cover is easy to grab and coasts nicely, and a swipe anywhere else on the Record scrolls the page. (#40)
- [ ] Once `vtvc.nl` is attached: a link sent in WhatsApp, Slack or LinkedIn shows the name, the description and the share image. (#44)
- [ ] The "V" reads well in a tab, light and dark, and in Safari. (#44)
- [ ] On a real phone on a slow connection, the first visit may keep the phone's own font instead of Hanken Grotesk, so that nothing jumps. Check that this looks acceptable, and that a reload shows Hanken. (#28)
