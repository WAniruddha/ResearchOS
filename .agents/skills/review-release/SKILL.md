---
name: review-release
description: Review changes against spec, security and test evidence; prepare release gate.
---
# Review Release

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Read prompts/REVIEW.md and docs/RELEASE.md. Independent spec/engineering review, report severity and file/line; actual checks only. Block critical/high defects and unrun security gates; verify Windows smoke, offline and restore. Owner approves merge/release; no automatic publish.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
