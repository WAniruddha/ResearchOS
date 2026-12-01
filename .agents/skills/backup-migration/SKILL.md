---
name: backup-migration
description: Safely change schema, persist data and verify recoverable backups/exports.
---
# Backup Migration

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
Read DATA_MODEL.md and RELEASE.md. Use migration version/checksum, transactions, SQLite backup API, manifest/hashes, fresh profile restore. Test corrupted archive/path traversal, interrupted save and backwards compatibility. Never overwrite real profile or destructive migrate without approved verified backup.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
