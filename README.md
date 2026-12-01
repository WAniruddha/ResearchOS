# ResearchOS | Agent-ready engineering starter
Version 0.1 specification baseline · 1 December 2026

This is a documentation and agent-workflow starter, not a working app. Target: a single-user, offline-first Windows desktop MVP within 30 calendar days. Full Notion parity and validated regulated-data handling are not commitments. Product owner approves scope, security and release gates.

## Start here
1. Extract this folder into a dedicated source-only directory, e.g. `C:\dev\researchos`. Never put your real research library inside it. Use a separate low-privilege development OS account or VM with no access to research data. Keep the Git remote absent initially.
2. Install Git, a supported Node LTS, npm and Codex CLI using the official instructions in `docs/SOURCES.md`. Check versions and Codex sign-in. Windows development is the baseline; optional First Mate orchestration is a separate WSL environment (do not mount live research storage there).
3. Run `git init -b main`, `git add .`, `git commit -m "docs: baseline ResearchOS specification"` (review staged files first). Launch `codex` in the root. Use workspace-write, restricted network and interactive approvals. Do not select full access.
4. Paste `prompts/BOOTSTRAP.md` into Codex. It should implement only ticket R01 and validate actual versions, commands and Windows packaging feasibility. No live PDFs, credentials or sensitive data.
5. Follow `PLANS.md`, `BACKLOG.md`, `STATUS.md` and `docs/WORKFLOW.md`. Resume with `prompts/RESUME.md` each session. Use one task at a time until the first vertical slice works.
6. Optional after day 7: follow `docs/TOOLCHAIN.md` to enable First Mate or reviewed upstream skills. Do not install every skill or grant automatic merges.

## Reading order
AGENTS.md (binding repo policy) → PRODUCT.md → ARCHITECTURE.md → SECURITY.md → PLANS.md → BACKLOG.md. Then load the relevant module spec and skill. The prompts are copy/paste entrypoints, not automatically executed agents. `.agents/skills/` is the canonical local skill directory. `MASTER.md` is an index, not a second conflicting system prompt.

## Release promise
Offline notes, searchable paper library, ordered anchored PDF annotations, manual knowledge graph, thesaurus, verifiable metadata and citation ordering, research log, portable backup, a locked/disabled Sensitive tab and Windows package. Optional local AI only after all core gates. No patient data until independent institutional approval and security validation.

## GitHub handoff (1 December 2026)
The original starter is now in this repository. For a fresh checkout, use `git clone https://github.com/WAniruddha/ResearchOS.git` inside the isolated source-only development environment, then enter ResearchOS; skip the git init and baseline commit steps above. The remote currently is public; do not commit any real research or personal data, and do not auto-push agent changes. Review repository visibility before future development. Read [the project discovery record](docs/reference/PROJECT_DISCUSSION.md) and [frontend proposal](docs/frontend/FRONTEND_DESIGN.md) as supplementary design references; binding scope remains PRODUCT.md, SECURITY.md and approved tickets. Start with R01 only. No app or test suite exists yet.

## Branch-by-branch implementation
Use [the execution prompt pack](docs/plan/feature-prompts.md) after accepting the planning PR. Paste one prompt (or tell Codex to execute R01), not the entire pack. Every branch runs baseline and all applicable automated gates, stress/visual tests, then launches the actual desktop for owner review. Request changes on the same branch or explicitly approve exact SHA to merge; verify main before next stage. See [plan index](docs/plan/README.md) and [feature ledger](docs/plan/feature-ledger.md). No app/test run has occurred at this documentation stage.
