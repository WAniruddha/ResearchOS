---
name: bootstrap
description: Scaffold the desktop project, verify Windows compatibility and establish reproducible build/test commands.
---
# Bootstrap

Follow root AGENTS.md and SECURITY.md. Resolve paths from repository root.

## Procedure
R01; read ARCHITECTURE.md and docs/COMMANDS.md. Inspect environment; approve dependency fetch; scaffold strict TS app, lockfile, synthetic test profile, narrow preload and disabled Sensitive tab. Verify SQLite FTS and desktop packaging spike. Implement target scripts, execute actual checks and record versions/OS. If native build fails, diagnose and propose ADR rather than switching stacks silently.

## Completion
Record exact checks, exit codes, evidence, limitations and next action in STATUS.md or the ticket. Do not report unrun tests as passed. Use synthetic data only.
