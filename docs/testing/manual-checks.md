# Manual checks

What a person still has to look at, because a test can't judge it. Each ticket adds its own lines; remove a line once it is checked.

- [ ] The LinkedIn link in `content/profile.yaml` opens Vic's profile. The address comes from the CV prototype, and LinkedIn can't be checked by a program. (#26)
- [ ] The Signals look right in every situation, in light and dark, on a laptop and a phone: run `pnpm dev` and go through `?signals=` as listed in `src/signals/made-up.ts`. (#29)
- [ ] `?hue=` from 0 to 350 gives a page that still looks good, not just a readable one. (#29)
