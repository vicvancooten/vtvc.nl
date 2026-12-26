---
name: assembly-line
description: "Run a group of ready implementation tickets to Done unattended — one dependency order, N workers in flight, each in its own worktree, merged into trunk the moment it lands."
disable-model-invocation: true
---

# Assembly line

A **line** runs a group of implementation tickets — already sharp, already blocking-wired, typically what `/wayfinder` and `/to-tickets` left behind — to Done with no human driving, and hands back a **feature** — merged, reviewed, pushed as a PR, and checked out in the user's own checkout, ready to try.

You are the **scheduler**. Settle the run once, then loop: dispatch every takeable ticket, merge each the moment it lands, dispatch whatever that unblocked. You write no feature code; **workers** do, each in a clean context window. The line optimises three things, in this order: wall-clock, your own context window, human interruptions.

- **Trunk** — one branch and worktree for the whole feature. Every ticket merges here; it is the deliverable.
- **Order** — all tickets in one dependency-sorted list. There are no batches: list position plus blocker state decides who flies next.
- **Frontier** — the tickets takeable right now: every blocker merged, not stalled, not in flight.
- **Tick** — one worker returning. Every tick lands its ticket, then refills the frontier up to N.
- **Worker** — one `claude` process on one ticket, in its own worktree, with its own model and effort.
- **Manifest** — the run state, one comment on the parent issue: settings, order, statuses. What a later session resumes from.
- **Stall** — one ticket waiting on a human. A stall holds the ticket, never the line.
- **Budget** — your context window, measured, never guessed. Soft line 120k tokens, hard line 250k.
- **Dispatch mode** — *herdr* or *headless*, read from the environment before anything is dispatched. Every worktree and worker the line creates, planner included, goes through it.

Issue-tracker operations: `docs/agents/issue-tracker.md`. HITL/AFK labels: `docs/agents/triage-labels.md`. Test seams and the per-ticket gate: `docs/agents/testing.md`.

## 1. Pin the ticket set

The line needs a **clear group**: a parent issue's sub-issues, a milestone, a project, or an explicit list of identifiers. If the ask doesn't resolve to one, ask for it and go no further.

The parent issue is the deliverable: children go straight to Done, the parent carries the review gate. No parent → propose one (title, description, the children it adopts) and get an explicit yes before creating or re-parenting anything. A manifest already on the parent → jump to Resume.

## 2. Settle the run

First, the dispatch mode: run `echo "HERDR_ENV=$HERDR_ENV"`. `1` → *herdr*: the user is watching, and every dispatch follows [`herdr.md`](herdr.md). Anything else → *headless*. Read it from that output, never from memory or the conversation — being told "you're in herdr" means this check was skipped.

Then one `AskUserQuestion` call, four questions, then nothing more is asked of the user until a round-off:

1. **Trunk branch** — propose `feat/<slug>` from the parent title, or the branch the parent names as its trunk.
2. **Output** — a PR on close-out (default), or the branch only.
3. **N** — workers in flight at once (default K + 1, Test budget).
4. **Budget mode** — *ask* at the soft line (default), or *run* to the hard line.

Done when you hold the dispatch mode and all four answers; the five become the manifest header.

## 3. Plan the order

Cut the trunk first: `git worktree add .claude/worktrees/<trunk-slug> -b <trunk> main`. A trunk branch that already exists (say, one holding the spec) is reused, not recut: `git worktree add .claude/worktrees/<trunk-slug> <trunk>`. Git refuses while the user's checkout has that branch checked out, so ask them to switch off it at settle time. The line runs entirely in worktrees; the user's checkout stays untouched.

Then dispatch a **planner** (sonnet · medium, mechanics under Workers) instead of reading ticket bodies yourself — bodies are the largest thing you could put in your window. Its prompt is the group plus a pointer to this file's §3, §4 and Model policy; it fetches every ticket with its labels and `blocked_by` edges (`docs/agents/issue-tracker.md`, Wayfinding operations) and returns the manifest table, nothing else:

- **Order**: topological over blocking edges; ties → the ticket that unblocks the most first, then map order.
- **Model · effort** per ticket, by the policy under Workers, with a one-clause reason for anything above the default.
- **Two hard gates**:
  - Two tickets that both add a Drizzle migration never fly together — the later one goes `after` the earlier. Other file overlap only orders; it never gates. Conflicts are payable, waiting is not.
  - While `scripts/check-since.sh` is missing from trunk, the ticket that creates it flies alone and every other ticket goes `after` it: it is every later worker's gate.
- `ready-for-human` tickets start stalled.

Post the manifest. Done when every ticket has a row, a model and an `after` column you can schedule from without touching the tracker again.

## 4. The manifest

```markdown
## Assembly line manifest

Trunk `feat/<slug>` at `<path>` · dispatch: herdr · output: PR · N=3 · tests: K=2 slots, J=2 · gated: `<sha>` · budget: ask at 120k

| # | Ticket | Model | After | Status |
|---|--------|-------|-------|--------|
| 1 | [<title>](url) | sonnet·medium | — | merged |
| 2 | [<title>](url) | sonnet·high | 1 | in flight — `<branch>`, worker `<name>` |
| 3 | [<title>](url) | sonnet·medium | 1 | stalled — <exactly what the human must do> |
| 4 | [<title>](url) | sonnet·medium | 2, 3 | queued |

Sessions: 1 — landed #1, rounded off at soft line · 2 — …
```

Edited in place after every tick. `After` names rows, so the frontier is computable from this table alone.

## 5. Run the line

Open by dispatching the whole frontier, up to N. From then on you run on ticks — handle each worker return the moment it arrives, never waiting for its siblings:

1. **Land.** Report says `done` and `git log <trunk>..<branch>` is non-empty → from the trunk worktree `git merge --no-ff <branch>`, then `git worktree remove` and `git branch -d`. A conflict → **Conflicts**. While a conflict or fix worker holds trunk, further landings queue behind it — refilling continues. Any other report → Failures and stalls.
2. **Gate trunk** in the background: `set -o pipefail; MAIL_APP_SLOT_PRIORITY=low scripts/check-since.sh <gated> 2>&1 | tail -40` from the trunk worktree with `run_in_background`, where `<gated>` is the manifest header's last green trunk sha (the trunk's starting commit before the first gate). Low priority: workers' gates are on the critical path, this one is not. A merge of a branch gated on the trunk it lands on passes at once (green trees, `docs/agents/testing.md`); otherwise it tests what landed since the newest green merge. One gate at a time; a merge landing during a gate is covered by the next one. Green → `gated` becomes the sha that gate ran on. Red → a fix worker on trunk carrying the tail, and `gated` stays put.
3. **Refill.** Recompute the frontier from the manifest and dispatch until N are in flight. A ticket this merge unblocked flies now.
4. **Manifest.** Edit the comment.
5. **Budget.** Measure your window (Budget and round-off); past a line → round off.

Done when the frontier is empty and nothing is in flight. Stalls remaining → round off; none → Close out.

## Workers

### Model policy

**Sonnet · medium is the worker.** Wayfinder did the thinking; a sharp vertical slice with tests is squarely sonnet work. Escalate one step at a time, for a reason you can write in the manifest:

- **sonnet · high** — the ticket crosses three layers (schema, data, UI), its body leaves a design choice open, or it is a retry.
- **opus · medium** — a novel architectural seam, a cross-cutting refactor, or a second retry. Exceptional: pick it only when it is plainly cheaper than another sonnet pass.
- Planner, conflict and fix workers: sonnet · medium.

### Test budget

The full suite (every package, Gradle `check`, and the Playwright e2e suite on the Compose stack) runs **once**, at Close out. Everything before that checks only what changed: **`scripts/check-since.sh <ref>`** lints the changed files and typechecks and tests the packages the diff reaches, Android included when it is reached. `docs/agents/testing.md` (The gate) owns the mechanics: slots, green trees, retries, `J`.

- **Memory is metered by slots, not by luck.** A gate holds one of K machine-wide slots (`scripts/with-slot.sh`, one per 4 GB of RAM) for its heavy steps, so parallel workers queue rather than swap WSL into a freeze. Wrap any other heavy command you or a worker run (a full `pnpm test`, a lone `pnpm typecheck`) the same way. A queued run waits; it never kills the holder.
- **Workers gate once, last.** Single test files while iterating; then `git merge <trunk-branch>` and `scripts/check-since.sh <trunk-branch>` green before reporting. Gating on the merged trunk is what makes the trunk gate free when the branch lands.
- **Trunk:** step 5.2, low priority, against the last green gate.
- **Size at settle time**, before the `AskUserQuestion`: read `free -g`. K follows from RAM (2 on the laptop's 8 GB VM); `J` is 2. Propose `N = K + 1` (3 on the laptop): a worker holds a slot only for its gate, a few minutes of a ticket that takes tens, so one worker more than K keeps both slots busy without a standing queue. Memory pressure → `J=1` for later dispatches. Put K, `J` and `N` in the manifest header.
- **Slow gates mean a long queue, not slow tests.** A gate stuck behind `with-slot: all K slots busy` for more than ten minutes → look at who holds the slots (`fuser /tmp/mail-app-slots/slot-*.lock`). Keep slot-hungry runs of your own (`scripts/load-run.sh`, `scripts/e2e.sh`, a full suite) for Close out, and hold the next refill until the queue drains; landing and merging continue.
- **A queued worker reads as paused.** `idle` or `done` without its own `STATUS:` line is a pause, not a tick; judge by the report.

### Dispatch

Dispatch mode *herdr* → dispatch per [`herdr.md`](herdr.md), and skip the rest of this subsection. *Headless* → as below.

Write the prompt to a file in a temp dir (an inline multi-line prompt breaks quoting), then one `run_in_background` command that cuts the worktree, gives it dependencies and env, and chains the worker — you never wait on any of it:

```bash
git worktree add .claude/worktrees/<id> -b <gitBranchName> <trunk> \
  && { cp .env .claude/worktrees/<id>/ 2>/dev/null; true; } \
  && ( cd .claude/worktrees/<id> \
       && pnpm install --prefer-offline >/dev/null \
       && claude -p --model sonnet --effort medium --permission-mode auto \
            "$(cat <tmp>/<id>.prompt)" ) 2>&1 | tail -30
```

The completion notification carries the worker's report. `--permission-mode auto` has a classifier approve routine tool calls, so nothing prompts and nothing waits on a human. Planner, conflict and fix workers run the same way from the trunk worktree, without the `git worktree add`.

### Prompt

The worker starts with a clean context window, so everything it needs rides in the prompt:

<dispatch-prompt>

Implement <ticket id> — <ticket title>: <URL>

Your worktree: <absolute path>, on branch `<ticket-branch>` off `<trunk-branch>`. Work only there; that path is yours alone.

Read `.agents/skills/implement/SKILL.md` and follow it, with these changes:

- Skip `/code-review`. The whole feature is reviewed once, after every ticket has landed.
- Close the ticket when you finish. It is a child issue; the parent carries the review gate.
- Decide routine calls yourself and record them in your closing comment. Report `stalled` only when every assumption you could make would waste the ticket.

Before you report: `git merge <trunk-branch>` into your branch and resolve what it raises — regenerate generated files (Drizzle migrations, the `packages/contracts` outputs) with their generators rather than hand-merging them — then `J=<J> scripts/check-since.sh <trunk-branch>` green, and all work committed to `<ticket-branch>`. That script is your whole gate: lint, typecheck and the tests your diff can reach, in one machine-wide memory slot; run it once, after the merge. While iterating, run single test files; wrap any other heavy command in `scripts/with-slot.sh`. A test outside your diff that fails the gate and passes alone is a load flake: make it poll (`docs/agents/testing.md`, Load flakes) when the fix is plain, else name it in `Verified`, and rerun the gate.

Report in exactly this shape, ten lines at most:

STATUS: done | stalled | failed
Shipped: …
Verified: …
Deferred: …
Question: <only what a human must answer, else omit>

</dispatch-prompt>

## Conflicts

A conflict is mechanical work, so it gets the cheapest fresh context, never the ticket's own worker (a loaded window, often opus).

1. `git merge --abort`, then `git diff --name-only --diff-filter=U` from the dry run: that list is all the conflict worker is told.
2. Dispatch a fresh **sonnet · medium conflict worker** in the ticket's worktree, then end the ticket's own worker (`herdr agent exit <name>` in herdr). Prompt: merge `<trunk>` into the branch, the conflicted files, regenerate generated files (Drizzle migrations, the `packages/contracts` outputs) with their generators rather than hand-merging, keep both sides' intent, `scripts/check-since.sh <trunk>` green, commit, report `STATUS: done` in three lines. It reads no ticket body.
3. Land again on its `done`. Trunk moved meanwhile → merge once more; a second conflict on the same branch means land it before its siblings, not another round.

Merge the cheapest-to-conflict branches first: when several tickets are ready at once, land the ones touching the fewest shared files before the broad ones.

## Failures and stalls

**Failed** — report says `failed`, or the worker exits without closing its ticket: redispatch on the same branch (its worktree stays), the failed report in the prompt, one escalation step up: medium → high → opus · medium → stall. Three strikes is a stall.

**Stalled** — report says `stalled`, or the ticket is `ready-for-human`: manifest row → stalled with the exact human action, branch kept, tickets `after` it stay queued, everything else keeps flying. Stalls are collected for the round-off message, never announced one by one.

## Budget and round-off

Measure your window every tick with `python3 .claude/skills/assembly-line/window.py` — it prints the size of your last turn, the whole window, from the session transcript. Your felt sense of it runs low: it leaves out the ~70k of system prompt, instructions and tool schemas that were loaded before your first turn, and past lines have run to 260k while feeling well under the soft line. The script's number is the budget; no script output (outside Claude Code) → count 70k plus 15k per tick.

- **Soft line (120k), mode ask** → stop refilling, land what is in flight (headless, a worker dies with your session; in herdr it survives — record its name and round off at once), then round off.
- **Soft line, mode run** → keep going.
- **Hard line (250k)** → round off whatever the mode.

Round off = manifest brought to reality (statuses, stalls with their human action, a `Sessions` entry), then one message:

> Landed #…; in flight/queued …; stalled … (what to do). Continue with `/clear` then `/assembly-line <parent>` — or say "keep iterating" and I carry on in this window.

"keep iterating" → refill and run to the hard line.

## Close out

1. **The full suite, once.** From the trunk worktree, with nothing else in flight: `set -o pipefail; NODE_OPTIONS=--max-old-space-size=4096 scripts/with-slot.sh bash -c 'pnpm lint && pnpm typecheck && pnpm test && (cd apps/android && ./gradlew check)' 2>&1 | tail -60` (`pipefail`, or `tail` reports success over a red run), then the Playwright e2e suite on the Compose stack: `scripts/with-slot.sh scripts/e2e.sh`. No retries here: a test that passed the gates only on its retry fails here and gets fixed. Every package and both Android apps, so the tests no ticket's diff reached run here for the first time; the heap flag is for tsc, which outgrows V8's default ceiling on an 8 GB VM. Red with no obvious culprit → a fix worker that runs `git bisect run` over trunk's first-parent merges with the failing file. Trunk is one `--no-ff` merge per ticket, so the culprit is a handful of steps away.
2. `/code-review` over the whole feature diff — fixed point `main`, from the trunk worktree, spec source the parent and its children. One review over everything is why the workers skipped theirs.
3. Fix workers on trunk for the findings that hold, one per file area, in parallel. Gate again with `scripts/check-since.sh <sha step 1 passed on>`; the PR's CI re-runs the full suite, e2e included.
4. Parent stays open; post its closing comment: what shipped, what was verified, what was deferred.
5. Output as settled in step 2: PR → `/pr`, with `Closes #<parent>` in the body; branch → report its name. Push the trunk first, so the branch outlives its worktree.
6. **Hand over a working checkout.** Remove every worktree the line made (each ticket's, then the trunk's — `herdr worktree remove` in herdr, else `git worktree remove`), their stale branches, and any idle worker panes. Then check the trunk branch out in the user's main checkout and run `pnpm install --prefer-offline` there, so `pnpm dev` runs the feature as-is. A main checkout with uncommitted changes, or one another session is using, is the user's to move: leave it and give the exact `git checkout <trunk>` instead.
7. **Final message — an invitation to try it, never a gate.** The PR link; the branch now live in their checkout; a short "try it" list of what to click through, one line per ticket's visible change, plus anything unverified by workers: the lines this line's tickets added to `docs/testing/manual-checks.md` (a real phone or watch, Gmail OAuth, visuals and motion). The PR proceeds whether or not they look.

## Resume

A manifest exists → its header is your settings; ask nothing. The dispatch mode is the exception: re-run the step 2 check, since this session may sit somewhere the last one did not. Reconcile before trusting a word of it: the children's issue states (open or closed), `git worktree list`, `git log <trunk>` for what actually merged, `herdr agent list` in herdr. Reality wins; rewrite the manifest, then dispatch the frontier.
