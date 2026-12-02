# Vibe coding workflow
## Human interaction
Speak naturally: goal, expected behaviour, example and constraint. Agent converts to ticket and test, not an open-ended instruction to rewrite the app. Owner approves irreversible/security/cost/scope decisions only. Default reversible visual decisions recorded in handoff. Keep sessions small; fresh context per ticket.

## Roles
Captain/product owner prioritises and accepts demos. Codex is implementer (also planner when not using First Mate). Optional First Mate dispatches code-only tickets to separate worktrees, checks evidence and proposes merges. Reviewer is separate read-only session (or same harness fresh context) reviewing spec/security and tests; never self-approve sensitive changes. No autonomous release/merge/push. One migration owner; no parallel overlapping edits. No real data in any agent session.

## Loop
Discover → spec/ticket (acceptance and exclusions) → plan files and tests → red → green → refactor → targeted/full checks → review diff → demo → commit/checkpoint with owner authority → update STATUS. If blocked by dependency/network ask approval, use mock, or report. If test fails diagnose root cause, never delete assertion. If ticket grows split into independently demoable slices and update dependency graph. Evidence includes command, exit code, output excerpt, screenshot if synthetic, environment and test counts. Never fabricate results.

## Git
`main` stable, `feat/Rxx-short-name` branch/worktree. Inspect `git status`, `git diff`, `git diff --check`; review staged paths. No real data, build products, .env, private logs. Use local commits; owner approves merges after tests. Before migration checkpoint backup test profile. First Mate manual/local-only, at most two nonoverlapping tasks, no yolo. Rebase/merge only after owner and rerun full checks. Roll back via revert/new migration; do not rewrite history or destroy files without approval.

## Daily rhythm
10 min prioritise; one/two vertical slices; review and test; brief demo; update STATUS. Weekly gate based on working software. Use prompts/RESUME.md. Retrospective after each gate: one actionable improvement in workflow or test harness, not endless skill additions.

## Mandatory branch-level manual gate
Use [execution prompts](plan/feature-prompts.md), [branch workflow](plan/branch-workflow.md) and [quality gates](plan/quality-gates.md). After all applicable tests (including smoke/sanity/stress/visual), launch actual candidate desktop with synthetic profile, verify ready and stop for review. If GUI not possible, report blocker. Owner feedback stays on same branch, invalidates prior approval. Merge only with explicit exact-SHA authorization; run main verification before next stage. Do not auto-push. Ledger records each attempt.
