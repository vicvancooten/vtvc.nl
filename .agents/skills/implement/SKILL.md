---
name: implement
description: "Implement a piece of work based on a spec or set of tickets."
disable-model-invocation: true
---

Implement the work described by the user in the spec or tickets. Issue-tracker operations: `docs/agents/issue-tracker.md`.

## Start: claim the ticket

Before writing any code, claim each ticket being implemented (the session's first write): `gh issue edit <n> --add-assignee @me`.

## During

Use /tdd at the seams in `docs/agents/testing.md`; read it before your first test.

Run typechecking and single test files as you go. Finish with `scripts/check-since.sh <base-branch>` green, where `<base-branch>` is the branch you started from.

Once done, use /code-review to review the work.

Commit your work to the current branch as you go — don't leave changes uncommitted at the end of a session. Stage only the files this session changed (parallel sessions share the working tree); no AI-attribution trailers (see AGENTS.md conventions).

## Done: close out the ticket

Always update the issue when implementation is finished — proactively, not just when asked:

1. `gh issue comment <n>` with a concrete summary: what shipped, verification done, anything not verified or deferred (including the `docs/testing/manual-checks.md` lines you added).
2. Close it or leave it open, by kind. `gh api repos/{owner}/{repo}/issues/<n>/parent` answers with the parent, or 404 when there is none:
   - **Child issue** (it has a parent — a sub-issue of a map or a ticket split): `gh issue close <n>`. Its parent gets reviewed as a whole, so the leaf doesn't need its own review gate.
   - **Standalone or parent issue** (no parent, or it has sub-issues of its own): leave it open — the user still validates it. The PR body carries `Closes #<n>`.
   - **Exception, either case — this issue blocks others**: once its own spec is fully implemented, close it, even mid-session with /code-review still running in the background. GitHub releases `blocked_by` only on close, so an open blocker keeps every blocked ticket un-startable for no reason — the review can finish and surface fixes after. Say in the closing comment that review is still in flight.
