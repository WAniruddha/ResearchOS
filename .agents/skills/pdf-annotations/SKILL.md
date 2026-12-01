---
name: pdf-annotations
description: Implement PDF reading, text selection, source anchors and ordered annotation workflows.
---
# Pdf Annotations

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Read docs/specs/PDF_READER.md and SECURITY.md. Use immutable hash/version, page/rect/offset anchors, exact quote and notes separate; verify normalized rotations and multi-page fragments, ordering and restart. Test repeated quote, scan, zoom, malformed file and malicious content. No remote fetch or OCR by default.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
