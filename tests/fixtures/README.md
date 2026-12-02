# R01 synthetic probe

Fixture R01-101-v1 was authored for this repository on 2 December 2026. The generator in `src/domain/workspace.ts` starts row IDs at 101. Its three original strings are “quartz sample”, “basalt sample”, and “quartz comparison”. The token “quartz” occurs only in the first and third rows. A sorted FTS5 query after closing and reopening the file must return IDs 101 and 103. The SQLite integration test also reads the file independently.

Each launch gets a fresh OS temporary directory with the same fixture contents. The workspace screens start empty. This fixture contains no research records and exercises neither editing nor document persistence.
