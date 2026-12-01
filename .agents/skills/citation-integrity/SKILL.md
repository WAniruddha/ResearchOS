---
name: citation-integrity
description: Implement citation ordering, metadata verification, evidence links and bibliography exports.
---
# Citation Integrity

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Read docs/specs/WRITING_CITATIONS.md. Use stable citation instance IDs, scan actual document order, use CSL formatter. Test A/B/A reorder, removal, author-date, missing metadata and changed claim. Verify expected fixtures independently. Never invent metadata or auto-verify claim; export with warnings.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
