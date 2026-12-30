# Testing

A good test describes what someone outside the code can notice: a page, a value, a PDF or an error. It keeps working when the code inside is rearranged. There are no separate tests for internal parts.

## Three places to test from

| Place | Folder | Runs | Example |
|---|---|---|---|
| **The running site**: requests go in, pages and values come out | `tests/site/*.test.ts` | the built Worker of the live build, in Cloudflare's own runtime (Vitest) | `page.test.ts` |
| **A real browser**: layout, colour, behaviour | `tests/browser/*.spec.ts` | the build with made-up values, in Chromium (Playwright) | `page.spec.ts` |
| **The build command**: content goes in, a site or a clear error comes out | `tests/build/*.test.ts` | `astro build` in a throwaway copy of the site (Vitest) | `content.test.ts` |

The live build shows no made-up values. `pnpm dev` and `pnpm build:made-up` do, and the web address picks the situation, such as `/?signals=no-birds`. The situations are listed in `src/signals/made-up.ts`. The Connect page has its own, such as `/connect?connect=signed-in`, listed in `src/connect/made-up.ts`.

How something looks and moves is judged by eye. Write what a person still has to look at in `docs/testing/manual-checks.md`.

## Speed

`tests/browser/speed.spec.ts` holds what a release has to meet, on a phone:

| Blocks a release | Limit |
|---|---|
| Name, role and intro are visible | within 1 second on Lighthouse's standard mobile profile, the middle of 5 runs |
| Nothing shifts while loading | no layout shift at all, also when the font and the pictures arrive late |
| JavaScript sent to the browser | 6 KB compressed, all scripts together |

When the photo and cover are visible and Lighthouse's overall score are only reported, in the output and on the run's page in GitHub Actions.

The font loads with `font-display: optional`, which never swaps it in late: swapping made phones jump. Don't change it without a look at the layout shift test.

The speed tests run after the other browser tests. `pnpm build:made-up && pnpm playwright test speed --no-deps` runs only them.

## Replacing a service and the clock

Replace only two things: responses from outside services, and the clock. Never our own code.

The one exception: `tests/site/birds.test.ts` makes `SignalStore.getByName` throw, to show the page while the Durable Object is out of reach. Nothing from outside can cause that.

- **Tests never reach a real service.** In `tests/site`, a request that a test didn't replace fails. In the browser, only the site itself is contacted.
- **Write sample responses by hand** in the service's real format, with made-up values. Never record them.
- **A service**, in `tests/site`: the Worker runs next to the test, so replacing `fetch` works for both. See `isolation.test.ts`.

  ```ts
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ made: 'up' }));
  afterEach(() => vi.restoreAllMocks());
  ```

- **The clock**, in `tests/site`: `vi.useFakeTimers()` with `vi.setSystemTime(...)`, and `vi.useRealTimers()` afterwards. It doesn't fire Durable Object alarms, so call `runDurableObjectAlarm()` from `cloudflare:test`. It doesn't change SQLite's clock either, so pass the time in from code. To let time pass with checks running when they are due, use `pass()` or `keepOpen()` from `tests/site/clock.ts`. A made-up Spotify is in `tests/site/spotify.ts`, and the made-up covers it can show are drawn in `tests/site/covers.ts`.
  Pick a date years ahead, so that a planned check never runs by itself. `birds.test.ts` shows how.
- **The clock**, in the browser: Playwright's `page.clock`.

## Commands

| Command | Does |
|---|---|
| `pnpm check` | The whole gate: lint, type check, build, tests. Must be green before a ticket is done. GitHub Actions runs the same, on our own runner |
| `scripts/check-since.sh <ref>` | The same as `pnpm check`; the build skills call it |
| `scripts/with-slot.sh <command>` | Runs another heavy command under the same waiting rule |
| `pnpm build && pnpm vitest run --project site` | Only the running site |
| `pnpm build:made-up && pnpm playwright test` | Only the browser |
| `pnpm vitest run --project build` | Only the build command |

- `tests/site` and `tests/browser` test the last build, so **build again after changing the site**, with the command of that row. `pnpm test` builds both and leaves the live one behind.
- Checks started at the same time wait for each other, across all checkouts on the machine. "Waiting for it to finish" is normal.
- Once per machine: `pnpm exec playwright install chromium-headless-shell`. The build needs it too: it prints the CV.
