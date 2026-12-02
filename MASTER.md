# Master context index
AGENTS.md is the sole root agent policy; this index is for humans and discovery. Do not paste every doc into every prompt.

| Question | Authority |
|---|---|
| What are we building? | PRODUCT.md |
| How does it work? | ARCHITECTURE.md; docs/DATA_MODEL.md; docs/IPC.md |
| What is forbidden? | SECURITY.md; docs/THREAT_MODEL.md |
| What do we build next? | PLANS.md; BACKLOG.md; STATUS.md |
| How do we work? | docs/WORKFLOW.md; docs/TOOLCHAIN.md; .agents/skills/ |
| How do we verify? | docs/TESTING.md; docs/ACCEPTANCE.md; docs/RELEASE.md |
| How do research features behave? | docs/specs/ |
| How is AI introduced? | docs/RAG.md; docs/AI_EVALS.md |
| How do we decide changes? | docs/adr/; docs/templates/ |

When docs disagree: obey security constraints, then obtain owner resolution; record ADR and update dependent specs. Do not mark an unimplemented item as shipped. Read STATUS.md at session start and update it at handoff.

## Historical design references
- [Project discussion](docs/reference/PROJECT_DISCUSSION.md): full sequence of project discovery topics, owner prompts and consolidated assistant proposals. Read for intent, not as binding scope.
- [Frontend design proposal](docs/frontend/FRONTEND_DESIGN.md): visual direction, shell, screens, tokens, component and testing guidance. Consult with UX spec before frontend work; resolve proposed additions with owner.

## Execution playbook
- [Plan index](docs/plan/README.md) and [feature prompts](docs/plan/feature-prompts.md): one branch per accepted ticket, R01–R12 core and optional R13–R15.
- [Branch workflow](docs/plan/branch-workflow.md), [quality gates](docs/plan/quality-gates.md), [feature ledger](docs/plan/feature-ledger.md): mandatory testing and live desktop owner review.
- [Evidence template](docs/templates/FEATURE_EVIDENCE.md), [feedback prompt](prompts/REQUEST_CHANGES.md), [review prompt](prompts/REVIEW_BRANCH.md), [explicit merge prompt](prompts/MERGE_APPROVED.md) and [main verification](prompts/POST_MERGE.md).
