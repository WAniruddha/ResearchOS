# Backlog | ordered vertical slices
Status is maintained in STATUS.md. Each ticket must produce a passing demonstration, evidence and local review. Dependencies are hard unless an ADR changes them.

| ID | Depends | Acceptance (minimum) | Priority |
|---|---|---|---|
| R01 scaffold | none | app boots on Windows; strict TS; lint/test/build/pack commands documented and exercised; SQLite/FTS and desktop E2E spike | P0 |
| R02 security foundation | R01 | sandbox/preload only; deny network, arbitrary IPC/path; dev profile separated; Sensitive tab disabled; canary tests | P0 |
| R03 storage | R02 | schema migration, create/read/update/delete page, transactional save; backup/restore synthetic profile and integrity check | P0 |
| R04 editor/search | R03 | nested pages, basic blocks, slash, links, autosave/restart, FTS and keyboard; edit conflicts/errors visible | P0 |
| R05 library | R03 | import text PDF, SHA-256 dedupe, metadata status, PDF viewer, text extraction per page, scanned unsupported banner | P0 |
| R06 annotations | R05,R04 | selection anchors (multi-rect/page), exact quote, reading/created order, jump, note/edit/delete, source hash mismatch flagged | P0 |
| R07 knowledge | R06 | create concept from highlight, typed edges, backlinks/list/graph, source navigation, synthesis matrix | P0 |
| R08 thesaurus/lab | R07 | contextual word/definition with source; acronym/equation entry; experiment with parameters/commit/claim links, no code execution | P0 |
| R09 writing | R07 | stable citation instances, repeat citation dedupe, reorder/remove, numeric + author-date via CSL golden tests, verification labels | P0 |
| R10 portability | R08,R09 | Markdown/JSON/PDF/BibTeX/RIS exports; full restore integrity and rejection of malformed archive; manual metadata verification | P0 |
| R11 hardening | R02–R10 | acceptance suite, security negative tests, no internet needed, perf sample, keyboard/recovery checks, known issues | P0 |
| R12 release | R11 | install/launch/upgrade/backup/restore/offline smoke on real Windows, manifest/hash, release notes, owner approval | P0 |
| R13 AI spike | R12 or G6 plus owner | local-only retrieval on synthetic eligible docs, cited answer or abstain, leak tests and eval baseline; feature flag off by default | P1 |
| R14 optional features | R12 | simple board/calendar, DOI gateway, nomenclature improvements selected individually | P1 |
| R15 beyond month one | R12 | vault review, OCR, voice, full databases, integrations, advanced publishing as separate specs | P2 |

For each ticket expand via docs/templates/TICKET.md before coding. Do not create duplicate issue systems. If First Mate is used, refer to these IDs and use its own routing records only for dispatch status.
