# ResearchOS implementation playbook
A 30-day local-first desktop MVP built with one vertical branch per ticket, not a giant generated application. Existing PRODUCT.md, PLANS.md, BACKLOG.md, SECURITY.md and architecture remain authoritative. R01–R12 are P0; R13–R15 are optional and later.

Start with [feature prompts](feature-prompts.md). One prompt per implementation session. Before each branch use [branch workflow](branch-workflow.md), [quality gates](quality-gates.md) and [feature ledger](feature-ledger.md). [ASTAI reference review](astai-reference-review.md) explains which patterns were adopted. No new app code or CI has been added by this planning change; R01 owns implementation of the command contract and workflow.

Owner loop: implement branch → automated checks → launch desktop → owner tries → request changes on same branch or explicitly approve exact candidate for merge → verify main → next feature. No automatic push or merge. Keep a clean, synthetic-only development and review profile, never real research material. This planning PR must be accepted before R01; no scope/architecture approval is inferred by merely creating it.

Suggested entry: "Execute R01 in docs/plan/feature-prompts.md. Follow the branch and quality gates; launch the app and stop for my approval." Use the same for R02 onward after acceptance. R01 can report BLOCKED if Windows/toolchain unavailable. First Mate optional after R04; no new orchestration or agents required.
