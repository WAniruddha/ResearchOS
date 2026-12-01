# Release acceptance matrix
All P0 rows must pass on actual Windows package or clearly specified test layer plus manual smoke; evidence in `evidence/`. Status initially NOT RUN.

| ID | Scenario | Expected |
|---|---|---|
| A01 | cold launch offline, create nested page and blocks, restart | state, order, links persist |
| A02 | autosave failure and stale revision | visible recoverable error; no silent overwrite |
| A03 | import same PDF twice | one blob; duplicate warning; metadata retained |
| A04 | highlight repeated phrase across pages/rotated page, restart | exact quote, right page/rect and deterministic reading order; unresolved flagged |
| A05 | search text and notes; delete/archive source | correct matches, no stale deleted records |
| A06 | concept from annotation, typed edge, backlink | trace to original PDF, manual acceptance |
| A07 | term context and experiment commit/source link | persisted; no automatic code run |
| A08 | cite A/B/A; move B first then remove A | numeric order B=1,A=2 then B only; author-date style correct |
| A09 | metadata missing or unverified; claim edited | warnings; verification not falsely retained |
| A10 | backup, corrupt copy, restore valid to new profile | corrupted rejected, hashes/record counts match valid |
| A11 | export normal Markdown/JSON/BibTeX/RIS and originals | parseable, stable IDs, no secret/restricted fixture |
| S01 | unknown IPC/sender/oversize/path/junction/SQL injection | denied, no unintended file access or query |
| S02 | Sensitive tab, synthetic restricted import and sink canary | disabled; no data in normal search, graph, AI, logs, exports, backups |
| S03 | offline package and network capture | no unapproved egress; no cloud fallback |
| S04 | untrusted PDF with malicious instructions | inert content, no tool/remote script actions |
| S05 | separate dev OS user attempts read synthetic real-profile canary | denied; document OS ACL and mounts |
| A12 | keyboard navigation/contrast/error states | basic accessible flows usable |
| A13 | install, upgrade, restore and uninstall policy | no silent data loss; setup/recovery documented |
| AI01 (optional) | eligible query, unsupported query, injection, excluded doc | cited answer/abstention, no leakage, no remote call |
