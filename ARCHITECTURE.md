# Architecture
## ADR-001 choice: modular desktop monolith
Electron + React + TypeScript + Vite, single repo/npm lockfile, Electron Forge packaging (verify compatible versions in R01). Earlier Tauri proposal is superseded provisionally: one language across main/preload/renderer reduces month-one complexity. Electron is larger and requires security hardening. Do not mix Tauri and Electron. Use Tiptap open-source core for editable blocks; PDF.js for PDF view/text layer (implement anchor capture); SQLite (better-sqlite3 with native rebuild/packaging spike; fallback only via ADR) + FTS5; Zod for IPC validation; citeproc-js + pinned CSL styles/locales; Cytoscape.js graph; KaTeX for equations; Vitest, React Testing Library, Playwright Electron support subject to version spike. No cloud service, Docker, Python backend, microservices, LangChain, external vector DB or Redis in MVP. Verify licenses, platform support, lock versions. If native module packaging fails day 2, decide a supported SQLite binding or revise packaging via ADR.

## Runtime boundaries
```text
Sandboxed renderer (React, editor, PDF.js, graph, no Node)
          | narrow typed preload methods (not generic IPC)
          v
Electron main: validation + policy + application services
          | domain repositories + transaction coordinator
          v
Normal SQLite/FTS + content-addressed file store + backups
          |
          +-- optional local retrieval worker (normal only, off by default)
          +-- optional metadata gateway (explicit DOI only)

Sensitive tab -> disabled placeholder in v0.1
Future independent vault process/OS identity/store: no normal bridge or AI.
```
Renderer is not a trusted security boundary by itself. Main validates sender/frame/origin and payload on every call; denies navigation/new windows/permissions; CSP; no webview or remote code. PDF worker receives only approved normal document bytes through scoped IPC or safe local protocol, no arbitrary path. Disable PDF scripting and external fetch, sanitize markup, no arbitrary local links.

## Intended source tree (R01 creates actual code)
```text
src/main/            bootstrap, IPC, security policy, normal services
src/preload/         narrow contextBridge API
src/renderer/        workspace, library, reader, knowledge, writing, settings
src/domain/          models, use cases, repository ports (no Electron)
src/contracts/       Zod schemas and DTOs
src/infra/sqlite/    migrations, repositories, FTS
src/infra/files/     managed imports and backups
src/infra/ai/        optional normal-only provider interfaces (P1)
tests/{unit,integration,e2e,security,fixtures}/
```
Keep real runtime data in OS user data directory outside Git and any agent-accessible account, e.g. separate normal profile `%LOCALAPPDATA%/ResearchOS/Data` (verify at startup; no synced folder). Dev/test use disposable profile and synthetic paths; never fall back to real profile. One app instance per profile; SQLite WAL, foreign keys, busy timeout, migrations with version and transaction, atomic backup API, no copying live WAL DB naively. File blobs by SHA-256, staged temp then atomic rename and transaction; orphan cleanup after consistency check. Path canonicalization, deny symlinks/junctions and traversal outside managed root; limits for input size and decompression. No arbitrary path RPC.

## Domain modules
Workspace owns page/block CRUD and revision; Library owns sources/files/annotations; Knowledge owns nodes/typed links; Writing owns manuscripts/citation instances and thesaurus; Lab owns experiments; Search owns FTS projection from committed normal data; Backup owns export/restore manifests; Policy owns capability and data eligibility; optional AI only through retrieval port. Cross-module references by stable UUID, not mutable names. Prefer explicit service calls over event-bus complexity. No direct renderer SQL. Deletion invalidates links/index/citations via transactional policy (tombstones for referenced evidence), user confirms irreversible removal.

## Design seams
`DocumentRepository`, `AnnotationRepository`, `CitationFormatter`, `SearchIndex`, `BlobStore`, `BackupService`, `EligibilityPolicy`, optional `EmbeddingProvider`, `GenerationProvider`. Interfaces introduced when a second implementation/test seam is useful. Time, IDs and file dialogs injectable. Define errors in contracts, no sensitive strings in error messages. Read docs/DATA_MODEL.md and docs/IPC.md.
