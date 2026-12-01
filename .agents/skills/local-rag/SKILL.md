---
name: local-rag
description: Build or evaluate optional local-only eligible-library retrieval and cited generation after core gates.
---
# Local Rag

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Read docs/RAG.md and AI_EVALS.md; check R13 approval and gates. Baseline FTS; mock provider; local embedding benchmark, hybrid ranking, policy checks before retrieval/payload, validated source IDs, abstain. No model tools/remote fallback; verify offline config and firewall. Evaluate holdout; feature off if fails.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
