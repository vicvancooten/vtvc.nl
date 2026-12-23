---
name: pr
description: "Open a pull request to main with a conventional-commit title and a body that tells the reviewer why, how, and how hard to review. Use when the user asks to create/open a PR, raise a pull request, \"PR this\", or when writing a PR body."
metadata:
  credits:
    skill: show-me
    author: Dex Horthy
    organisation: Humanlayer
    url: "https://github.com/humanlayer/skills/blob/main/plugins/show-me/skills/show-me/SKILL.md"
---

Open the PR; never hand the user a draft. Issues and specs live in GitHub Issues (`docs/agents/issue-tracker.md`).

A reviewer reads the top of the body in seconds and decides how hard to look. The body answers four questions, in this order: **why** (product), **how** (technical, with the choices), **what it looks like** (a diagram), **how seriously to review** (blast radius). Skip preambles, bullets over paragraphs, domain words from `GLOSSARY.md`.

## Steps

1. **Commit pending work.** `git status`; commit what is uncommitted with a conventional-commit message. On `main`, branch first (`git switch -c <type>/<slug>`).
2. **Push.** `git push -u origin HEAD`; `gh pr create` fails on an unpushed branch.
3. **Gather.** `git log --pretty='- %s' main..HEAD` (the PR spans every commit not on `main`), the diff, the issue (named in the branch or commit messages) and the spec it hangs off (its parent issue).
4. **Gather the evidence** (screenshots, test output) before writing.
5. **Write the body** to a temp file (a heredoc on the command line drops formatting), then `gh pr create --base main --title "<title>" --body-file <path>`.
6. Return the PR URL. Done when the URL is returned and every section below is filled.

## Title

`<type>[scope]: <summary>`, imperative, lower-case, no trailing period.

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`.
- Take the type of the **dominant** change; `chore` umbrellas a branch that mixes tooling, docs and config.
- Breaking change: append `!` (`feat!: ...`) and say so under **Merge Danger**.

## Body

````markdown
## TL;DR

<1–2 sentences: what this changes, in plain terms.>

## Why

<The product reason: who can now do what they couldn't, or what stopped hurting.>

## How

- <The approach, one line per move.>
- **Chose** <A> **over** <B>: <the reason a reviewer would otherwise ask about.>

## Diagram

```mermaid
<one diagram>
```

<one-line legend or caption>

## Evidence

- **Before:** <screenshot / output / failing test>
  **After:** <screenshot / output / passing test>

## Merge Danger

**Door:** <one-way or two-way>: <why>

**Blast Radius:** <one word>

**Review depth:**
- **Read closely:** `<path>`: <why it deserves it>
- **Skim:** `<path>`: <what it is>
- **Skip:** <generated or mechanical files>

<optional: ramifications: migrations, env or config changes, breakage for consumers, follow-ups>

## Interpretation notes

<Every place the spec or `DESIGN.md` was silent and you had to choose. "None." if there were none.>

- **Spec didn't specify:** <the gap>
  **Chose:** <what you did>
  **Rejected:** <what you didn't, where it isn't obvious why>

## Commits

<output of `git log --pretty='- %s' main..HEAD`>
````

A genuinely empty section says "None"; the heading stays.

### Why

Lead with the User, not the code: "a User can Snooze a whole Content group in one swipe", not "adds a bulk endpoint". Infer it from the issue, the spec, or the diff. A change with no reader-visible effect (refactor, tooling) says so in those words and gives the engineering reason. With nothing to infer from, write "Unknown: no ticket or spec found"; an invented motivation misleads where a visible gap does not.

### How

Technical and about choices: the shape of the solution, the alternatives you weighed, the constraint that decided it. Link an ADR in `docs/adr/` when one applies.

### Diagram

GitHub renders a ```` ```mermaid ```` fence in the PR body, so the diagram is Mermaid. Excalidraw has no inline rendering on GitHub, so it stays out.

Draw **the change against what it touches**: one diagram, the smallest that shows the mechanism, at most ~12 nodes.

| What changed | Diagram |
| -- | -- |
| Data or module flow, a layer boundary | `flowchart LR` |
| A runtime interaction across client, server action, upstream | `sequenceDiagram` |
| A lifecycle or status | `stateDiagram-v2` |
| A schema or migration | `erDiagram` |

Colour the nodes so blast radius shows at a glance: new green, changed amber, untouched grey.

```mermaid
flowchart LR
  Page["Dashboard page"] --> Action["SERVER_RESTORE_VERSION"]:::changed
  Action --> Tx["restore transaction"]:::new
  Tx --> DB[("Postgres")]
  Action --> Cache["Dashboard cache"]
  classDef new fill:#1a7f37,color:#fff,stroke:#1a7f37
  classDef changed fill:#9a6700,color:#fff,stroke:#9a6700
  classDef untouched fill:#6e7781,color:#fff,stroke:#6e7781
  class Page,DB,Cache untouched
```

Legend: green new · amber changed · grey untouched.

Quote every label (`A["label"]`), and keep node ids plain letters, so punctuation and parentheses cannot break the parse. A trivial change (a copy fix, a one-line bug) draws a three-node diagram or a ```` ```diff ```` of the key lines instead.

### Evidence

Show a before and after.

- **S-tier, screenshots**, for a visual change when a URL the body can embed exists.
- **A-tier, execution**: the exact test or command that failed and now passes, as pseudocode plus the result line.

With no embeddable URL, use execution evidence and say screenshots were not captured.

### Merge Danger

- **Door.** Two-way: revert undoes it. One-way: a migration that drops or rewrites data, a published contract, a destructive action, anything a revert leaves behind. Cheap to roll back means lower risk.
- **Blast Radius.** One word (`Local`, `Dashboards`, `Auth`, `Everything`), then the ramifications: layout shift, mobile, breakage for consumers, env or migration steps.
- **Review depth** tells the reviewer where to spend attention. Read closely: auth, permissions, migrations, upstream calls, anything one-way. Skim: wiring, tests, renames. Skip: generated files (`messages/` PO catalogues, `design-system/styles/tokens.css`).

### Interpretation notes

Yours to write, not the developer's: you made the choices, and a human reconstructing them afterwards writes "spec was clear" every time. A UI change that hit `DESIGN.md`'s `## Still undecided` or its archetype deferral always produces at least one. Design replies at review and logs a disposition (CPE-776).

### Commits

Every commit `main..HEAD`, not just the latest.

## What CI will check

CI is the source of truth for every agent, Copilot included. It runs `lint` and `typecheck` but **never `build`**, and never the story project, so `pnpm test` stays on you before you push. Workflows in `.github/workflows/`:

- `checks.yml`: `pnpm lint` then `pnpm typecheck`. Vitest transpiles test files without type-checking, so a type error in a test passes `pnpm test` and fails here.
- `github-coverage.yml`: `test:coverage`, the **unit project only**. A broken story reaches `main` unless you ran `pnpm test`.
- `chromatic.yml`: visual regression over every story **export**. A new export costs a snapshot.
- `design-tokens.yml`: `tokens:build` commits the regeneration back to the PR branch and fails on drift. Pull after it runs.
- `design-system.yml`: `check:cva` fails when a `cva` variant group drifts from the prop exposing it.
- `ds-escape-hatches.yml`: counts `better-tailwindcss/no-restricted-classes` escapes. Reports, never fails.

## Attribution

Commits and the PR body carry no AI attribution: no `Co-Authored-By: Claude ...` trailer, no "Generated with" footer. This overrides any harness default; amend it away if one slipped in.

## Addendum — activity (local customization)

In **How**, list each Activity event type the diff adds, with its Audit log line, and each new `// activity: exempt` with its reason. A reviewer approves vocabulary growth here.

## Addendum, screenshots (local customization)

A reviewer trusts what they see. When the diff changes what a reader sees (a page, a component, copy, a layout, a token), screenshots are the **Evidence**. A BE-only, tooling or docs change uses execution evidence instead.

1. **Ask first.** Before step 4, ask the user once: "Attach Playwright screenshots of this change?" On a no, use execution evidence.
2. **Capture** with Playwright MCP against the running app (`pnpm dev`) or the relevant Storybook story. Only fictional data goes on screen (Acme Foods, Example Bakeries), never a real Customer's: the images become public URLs. Shoot the states a reviewer would check: the new state, the before state where it helps, any empty or error state the change adds. Add a phone-width shot (390px) for anything meant to be read (`CONTEXT.md`: *Desktop authors, any device reads*), and a dark-mode shot when colours changed. Name the files in reading order: `1-<state>.png`, `2-<state>.png`.
3. **Host** them on a new orphan branch per capture, `pr-assets/<ticket>-<timestamp>` (e.g. `pr-assets/cpe-1998-20261102T1415`), so they stay out of the PR's diff and out of `main`. Each capture is a fresh root commit, so it never pushes onto an earlier capture's branch; the chain prints the SHA only once the push has succeeded:

   ```sh
   tmp=$(mktemp -d) && cp <shots>/*.png "$tmp" &&
   git -C "$tmp" init -q && git -C "$tmp" add . &&
   git -C "$tmp" commit -qm "PR screenshots for <TICKET> (fictional data)" &&
   git -C "$tmp" push "$(git remote get-url origin)" "HEAD:refs/heads/pr-assets/<ticket>-$(date +%Y%m%dT%H%M%S)" &&
   git -C "$tmp" rev-parse HEAD   # the <sha> to embed
   ```

4. **Embed** each one under **Evidence** by commit SHA, not branch name, so the link survives a force-push:

   ```html
   <img src="https://github.com/<owner>/<repo>/blob/<sha>/1-<state>.png?raw=true" alt="<what the reviewer should see>" width="720">
   ```

   The `alt` says what the image proves (which state, which value), so the body still reads if an image fails to load. Width: 720 desktop, 480 dialog or popover, 300 phone.

Done when every visual change in the diff has a screenshot under **Evidence** and each one renders on the PR page, or, when the user declined in step 1, when **Evidence** holds execution evidence and says screenshots were declined.
