# Prototype: the CV (throwaway)

Question: what does the CV look like as a PDF? (#15)

Outcome: layout B (Skills first), rings running off the page, timeline dots in fixed green.

Run: `pnpm install`, `pnpm exec playwright install chromium-headless-shell`, then `pnpm start` and open
<http://localhost:4325/?variant=B>. The bar switches layout, content length, ring style and the text a parser reads.

The committed `content.sample.json` uses made-up earlier roles. The build reads a `content.local.json`
instead when one exists; that file is ignored by git.
