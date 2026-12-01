---
name: implement-slice
description: Implement a small approved ticket with red-green-refactor, verification and handoff.
---
# Implement Slice

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Read ticket and relevant module spec. Write failing behaviour test; run and observe intended failure. Implement smallest slice across domain/storage/UI, then refactor. Run targeted + full checks, inspect diff, verify synthetic demo. Update docs/STATUS/evidence; no automatic merge. Use specialist skill when needed.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
