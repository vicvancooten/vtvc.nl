# Turning shared content and styling into a CV PDF

Research for [#6](https://github.com/vicvancooten/vtvc.nl/issues/6). Versions and sources checked on 2026-12-23.

**[tested]** means reproduced in a throwaway prototype for this note. **[read]** means taken from the linked source. **[unverified]** means neither.

## Recommendation

**Print a dedicated CV page to PDF with headless Chromium (Playwright), from a single script.** The page is built from the same components, CSS tokens and content as the website, with a small print stylesheet on top. It is the only option in which styling is shared rather than copied, and with the three settings below its text extracted cleanly.

1. Launch Chromium with `--font-render-hinting=none`. Without it, headings letter-spaced at `0.08em` extracted as `P ROFIL E` and `EXP ERIENCE` **[tested]**.
2. Give the CV page static font files with TrueType outlines (`.woff2` is fine), not the variable font. Variable and CFF fonts are embedded as Type 3 **[read]** ([Skia source](https://github.com/google/skia/blob/main/src/pdf/SkPDFFont.cpp), `SkPDFFont::FontType`); the variable version of the test CV was twice the size **[tested]**.
3. Use a single column. Right-aligned dates are fine; side-by-side blocks are not.

Run it wherever the site is built, as long as that machine can run Chromium. GitHub Actions works with any host and is the safe default. A Vercel build will probably work too. Do not count on a Cloudflare build. Details under [Build environments](#build-environments).

**Runner-up: Typst.** It is the best typesetter here and the easiest to run in any build, but the CV template would be a second design, written in another language, sharing only values and font families with the site. Choose it if the CV is meant to look like its own document.

## Comparison

| Criterion | (a) HTML + Chromium | (b) @react-pdf/renderer | (c) Typst | (d) WeasyPrint |
| --- | --- | --- | --- | --- |
| Typography and A4 page breaks | Good. Web CSS and OpenType; standard break rules. Needs the hinting flag | Fair. No variable fonts; one orphaned role header in 15 layouts | Very good. Sticky and unbreakable blocks, OpenType settings | Good for paged CSS; limited flex and grid |
| Selectable text, reading order | Correct in one column. Tagged | Correct in one column, after turning hyphenation off. Not tagged | Correct in one column. Tagged, PDF/UA-1 available | Correct in one column. Tagged on request |
| Styling shared with the site | Components, CSS, tokens, font families, photo | Token values, photo, TTF/WOFF files. No CSS | Token values (via JSON), photo, TTF/OTF files. No CSS | HTML and CSS in name; a different engine reads them |
| Edit and see the result | Hot reload on the page; PDF in about 0.5 s. Page breaks show only in the PDF | PDF in about 0.5 s; a second layout to maintain | `typst watch`, about 0.03 s | About 4 s per run |
| Static file at build time | Yes, with a Chromium download (about 290 MB); host caveats below | Yes, pure Node | Yes, one static binary | Yes, with Python 3.10+ and Pango |

## What was tested

One invented two-page CV per tool, all reading the same `content.json` and `tokens.json`: a header with a photo, role headers with right-aligned dates, bullet lists crossing the page break, a two-column block at the end, and Source Serif 4 plus Inter (both variable, then static). Text was extracted with `pdftotext` 24.02 (default and `-raw`), pypdf 7.4.2, pdfminer.six 20260107 and pdfjs-dist 6.5.438.

Versions: Playwright 1.66.1 (Chromium 161 headless shell), @react-pdf/renderer 4.9.2, Typst 0.15.1, WeasyPrint 70.0. These were the latest releases on the day.

| Measured **[tested]** | Chromium | react-pdf | Typst | WeasyPrint |
| --- | --- | --- | --- | --- |
| Wall time, whole process, 3 runs | 0.50 to 0.55 s | 0.39 to 0.51 s | 0.03 s | 3.8 to 4.3 s |
| File size | 71 KB (150 KB with variable fonts) | 32 KB | 65 KB | 43 KB |
| Fonts embedded and subset | Yes (CID TrueType) | Yes (CID TrueType) | Yes (CID TrueType) | Yes (CID TrueType) |
| Tagged PDF | Yes | No | Yes | Yes |

The times come from one developer machine and are only useful relative to each other.

### Text extraction, all tools **[tested]**

- No tool wrote ligature code points. Words such as *efficient*, *office*, *affiliate* and *fluffy* came out whole.
- Bullets came out in order, and each role's title and date came before its bullets, with every extractor.
- The **two-column block** was the weak spot in every tool. At least one extractor grouped the two headings together, away from their lists (pdfminer for Chromium and WeasyPrint; `pdftotext` for Typst; both for react-pdf).
- A list split over two pages stayed clean in all four: no bullet was cut in half.

### (a) HTML printed by headless Chromium

- `page.pdf()` uses print CSS, with options for tagged output, outline, CSS page size and backgrounds **[read]** ([Playwright](https://playwright.dev/docs/api/class-page#page-pdf)).
- Chrome shipped its current fragmentation engine for printing in Chrome 108 ([Chrome](https://developer.chrome.com/docs/chromium/renderingng-fragmentation)) and `@page` margin boxes, for page numbers and the like, in Chrome 131 ([Chrome](https://developer.chrome.com/blog/print-margins)) **[read]**. No Paged.js or similar is needed for a two-page CV.
- No orphaned headings in 15 variations of list length, using `break-inside: avoid` and `break-after: avoid` **[tested]**.
- Headless font hinting differs from headed Chrome. `--font-render-hinting=none` is the long-standing fix ([puppeteer#2410](https://github.com/puppeteer/puppeteer/issues/2410), [playwright#39509](https://github.com/microsoft/playwright/issues/39509)) **[read]**. It also repaired the broken headings, with both static and variable fonts **[tested]**.
- `.woff2` loads natively. Static `.woff2` files were embedded as normal TrueType subsets **[tested]**.
- The output differs byte for byte between runs **[tested]**, so a committed PDF changes on every regeneration.

### (b) @react-pdf/renderer

- Only TTF and WOFF are supported, and variable fonts do not work properly ([font docs](https://github.com/diegomura/react-pdf/blob/master/apps/site/content/docs/v4/fonts.mdx), [#1745](https://github.com/diegomura/react-pdf/issues/1745)) **[read]**. A `.woff2` file crashed with `RangeError: Offset is outside the bounds of the DataView` ([#3042](https://github.com/diegomura/react-pdf/issues/3042)). A variable TTF rendered at its default weight, so bold headings came out regular **[tested]**.
- It hyphenates by default, so extraction returned `compo-` / `nents`. A callback that returns each word whole fixes this ([docs](https://github.com/diegomura/react-pdf/blob/master/apps/site/content/docs/v4/advanced/hyphenation.mdx)) **[tested]**.
- One role header stayed at the foot of page 1 while its bullets moved on, despite `minPresenceAhead` (tried 30, 45 and 70) **[tested]**. See the open report [#3586](https://github.com/diegomura/react-pdf/issues/3586). Wrapping the header with its first bullet in an unbreakable view is the likely workaround **[unverified]**.
- No tagged PDF ([#1288](https://github.com/diegomura/react-pdf/issues/1288), open) **[read]**, confirmed with `pdfinfo` **[tested]**.

### (c) Typst

- Variable fonts are supported since 0.15.0 ([release notes](https://github.com/typst/typst/releases/tag/v0.15.0)) **[read]**, and weights rendered correctly **[tested]**.
- WOFF2 is not supported: the files were ignored with `unknown font family` **[tested]** ([typst#9164](https://github.com/typst/typst/issues/9164), open). The repo would need TTF or OTF copies.
- Tagged PDF by default and PDF/UA-1 on request ([docs](https://typst.app/docs/reference/pdf/)); ligatures, figure width and stylistic sets are settable ([docs](https://typst.app/docs/reference/text/text/)) **[read]**. A PDF/UA-1 export of the test CV succeeded **[tested]**.
- Reads JSON directly ([docs](https://typst.app/docs/reference/data-loading/json/)), and with a fixed `--creation-timestamp` two builds were byte-identical **[tested]**.
- Typst's HTML export is still behind a feature flag ([release notes](https://github.com/typst/typst/releases/tag/v0.15.0)) **[read]**, so it cannot be the source of the web page.

### (d) WeasyPrint

Included because it is the one serious way to turn HTML and CSS into a PDF without a browser.

- It accepts `font-weight` only in steps of 100 ([source](https://github.com/Kozea/WeasyPrint/blob/v70.0/weasyprint/css/validation/properties.py)) **[read]**. Weights 650 and 530, and `@font-face` weight ranges, were dropped with only a warning, and the headings fell back to the wrong font **[tested]**.
- Its docs describe flex and grid support as working for simple cases ([API reference](https://doc.courtbouillon.org/weasyprint/stable/api_reference.html)) **[read]**.
- CSS written for the website cannot be assumed to work, which removes the reason to share it, and it adds Python to a JavaScript project.

Not tested: LaTeX (heavy toolchain, shares nothing), pdfmake and PDFKit (lower-level than react-pdf), Vivliostyle and Paged.js (still need a browser).

## Applicant tracking systems

What vendors say **[read]**:

- Greenhouse lists among causes of a failed parse: spaces between letters; graphics, photos or word art; tables, headers and footers; contact details in a header, footer or text box; columns; unclear sections. It cannot parse files over 2.5 MB ([Greenhouse](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse)).
- Textkernel, which sells a parser to ATS builders, flags columns (code 433) and date ranges broken over several lines (code 418) as fatal problems ([Textkernel](https://developer.textkernel.com/tx-platform/v10/resume-parser/overview/parser-output/)). It also says most parsing problems come from conversion to plain text, and that avoiding PDF minimises them, although many PDFs parse fine ([Textkernel](https://developer.textkernel.com/tx-platform/v9/resume-parser/overview/getting-started/)).
- Workable advises against tables, images and charts, and calls Word or plain text better than PDF ([Workable](https://resources.workable.com/career-center/how-to-optimize-your-resume-for-an-ats/)).

What follows for this CV: one column, contact details in the body, ordinary headings (Experience, Education, Skills), dates that do not wrap, a small resized photo, and a check of the extracted text. The photo is a known risk, since the CV is required to have one.

No real ATS was tried **[unverified]**. The extraction libraries above are a stand-in.

## Build environments

| Where | Chromium | react-pdf / Typst |
| --- | --- | --- |
| GitHub Actions (Ubuntu) | Supported by Playwright ([requirements](https://playwright.dev/docs/intro#system-requirements)) **[read]**. Free on standard runners for public repositories ([GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)) **[read]** | Yes |
| Vercel build | Worked in an `amazonlinux:2023` container with Vercel's documented packages **[tested]**. Not run on Vercel itself **[unverified]** | Yes, same container **[tested]** |
| Cloudflare Workers Builds | Stock Playwright Chromium failed to start in `ubuntu:24.04` with the documented packages **[tested]**. Real image **[unverified]** | Typst ran in that container **[tested]**; react-pdf is pure Node |

- **Vercel** builds on Amazon Linux 2023 and allows extra packages with `dnf` ([build image](https://vercel.com/docs/builds/build-image)) **[read]**. Playwright does not list Amazon Linux as supported, so a future browser release could break it.
- **Cloudflare** builds on Ubuntu 24.04; its page does not say whether a build may run `apt-get` ([build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)) **[read]**. Nine libraries were missing in the test, among them `libatk`, `libasound` and `libxkbcommon`.
- [`@sparticuz/chromium`](https://github.com/Sparticuz/chromium), a self-contained Chromium made for serverless functions, rendered the CV in both containers **[tested]**. It is a fallback for either host, though build-time use is not its stated purpose.
- Cloudflare's hosted [`/pdf` endpoint](https://developers.cloudflare.com/browser-run/quick-actions/pdf-endpoint/) takes raw HTML, with 10 free browser minutes a day ([limits](https://developers.cloudflare.com/browser-run/limits/)) **[read]**. It adds a token and a network dependency; not tested.
- Last resort: generate locally and commit the PDF. It works everywhere but can go stale.
- WeasyPrint in the Amazon Linux container failed to install on the default Python 3.9 and worked after installing Python 3.12 **[tested]** (it needs [3.10+ and Pango](https://doc.courtbouillon.org/weasyprint/stable/first_steps.html)).

## Sketch of the recommended setup

```js
const browser = await chromium.launch({ args: ['--font-render-hinting=none'] })
const page = await browser.newPage()
await page.goto(cvPageUrl)
await page.evaluate(() => document.fonts.ready)
await page.pdf({ path: 'cv.pdf', preferCSSPageSize: true, printBackground: true, tagged: true, outline: true })
await browser.close()
```

```css
@page { size: A4; margin: 16mm 18mm }
h2, .role-head { break-after: avoid }
.role-head, li { break-inside: avoid }
```

The build should fail if the PDF has more than two pages, if expected headings are missing from the extracted text, or if anything that looks like a phone number appears.

`cvPageUrl` needs the page to be rendered already: a local server after the site build, or a static export. Which of the two, and how the file then reaches the deployed assets, depends on the framework and host and was not tested **[unverified]**.

## What this constrains

**Content format:** open. Anything the site can render will do. It should be structured (role, organisation, dates, bullets), able to mark what appears only on the CV, and contain no phone number or address, since the repo is public. Choosing Typst instead would favour plain JSON, YAML or TOML.

**Host and stack:** the build needs a step that can run a headless browser. Vercel can probably do it in its own build; with Cloudflare, plan to build and deploy from GitHub Actions. The stack has to render a CV page that shares components and tokens with the home page.

**CV shape and visual style:**

- One column. A sidebar or two-column layout is out.
- Choose a typeface that has static TrueType files, including every weight and italic the CV uses, so Chromium does not fake them.
- Keep full font files if small caps, old-style figures or stylistic sets are wanted. The Latin `.woff2` subsets tested (from Fontsource) lacked features such as `smcp`, `onum` and `ss01`, which the full fonts have **[tested]**.
- Define tokens as CSS custom properties, with a separate base size in `pt` for print.
- Letter-spaced small capitals or capitals in headings are safe only with the hinting flag; keep the check on extracted text.
