# 30-day execution plan
Assumes regular owner feedback and coding sessions, working Windows toolchain; 30 calendar days is a timebox, not a guarantee. Work in dependency order; cut P1 immediately if late; never cut security/data recovery.

| Days | Deliverable | Gate |
|---|---|---|
| 1–2 | R01/R02: scaffold, test harness, package spike, typed IPC, dev isolation, locked Sensitive tab | G1 boot/install and denied paths |
| 3–7 | R03/R04: SQLite, migrations, workspace CRUD/editor, FTS, backup slice | G2 save/restart/search/restore on synthetic fixture |
| 8–12 | R05/R06: library, viewer, text extraction, anchored ordered annotations | G3 reopen highlights across restart, multi-page, dedupe |
| 13–17 | R07/R08: concept graph, backlinks, synthesis matrix, thesaurus and lab | G4 trace evidence end to end |
| 18–22 | R09/R10: manuscript, CSL ordering, export, metadata verification UX | G5 reorder citations, valid exports, human checks |
| 23–26 | R11: integration, accessibility, backup/restore, security review, performance | G6 all P0 acceptance/security tests pass |
| 27–30 | R12: Windows package, offline smoke, recovery drill, docs; optional R13 only if green and time | G7 owner signoff, no unresolved high/critical risk |

Daily: pick one ticket, implement/test/review, checkpoint and status. Day 7/12/17/22/26 owner demonstrates a complete workflow, not screenshots alone. If behind, defer rich editor details/graph polish/metadata fetch, not persistence/provenance or data separation. Optional AI may move to month two without harming MVP. No real sensitive vault release in this timebox.
