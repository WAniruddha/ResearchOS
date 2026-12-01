---
name: debug-regression
description: Diagnose reproducible bugs without weakening tests or security.
---
# Debug Regression

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Minimise synthetic repro, add failing regression, state hypotheses, instrument without data payloads, verify root cause, fix narrowly, rerun full relevant suite. Record evidence with docs/templates/BUG.md. No speculative rewrites or deleting assertions.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
