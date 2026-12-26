# vtvc.nl

Vic's personal website and CV. Terms are in [`GLOSSARY.md`](GLOSSARY.md), decisions in [`docs/adr/`](docs/adr/).

Needs Node 24 or newer and pnpm: `pnpm install`, then once `pnpm exec playwright install chromium-headless-shell`.

## Editing

- **Change text:** run `pnpm write` to see the page and the CV side by side while you type. The words are in `content/profile.yaml` (page and CV) and in the CV file.
- **Publish the CV:** write it in `content/cv.local.yaml` (start from a copy of `src/cv/sample.yaml`), then rename it to `content/cv.yaml` and commit. Committing that file is what publishes it, and it may not hold a phone number.
- **Make a tailored CV:** copy the CV to `content/cv.<name>.local.yaml`, change it (such a copy may also have a `phone:` line), and run `pnpm pdf content/cv.<name>.local.yaml`. The PDF lands in `dist/`. Git ignores both.
- **Swap the photo:** `pnpm photo <file>` with a square photo, then commit `content/photo.jpg`.

`pnpm check` runs everything that has to pass before a change goes live.
