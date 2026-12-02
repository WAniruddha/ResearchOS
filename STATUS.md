# Current development status

**The owner accepted R01 for merge.** They downloaded and installed Windows build `358450ea01`, reviewed the interface and confirmed they could navigate it effectively. [Tested Windows installer](https://github.com/WAniruddha/ResearchOS/actions/runs/46926955537/artifacts/15631294521)

## Session handoff · 2 December 2026

- Planning PR #1 merged into `main` at `8fab077f6f1410bf5b0d529ca6376c048906df49`. The starting tree contained no app or tests.
- The original Linux implementation was tested at `e0a891ff47865acf69c752e7219b4a8b35787272`. The Windows installer includes the packaging fix at `358450ea01dc59833ac5a173f873237b00b8ee7d`.
- The sandboxed Linux desktop and package use only disposable synthetic data. The native SQLite/FTS5 result was 101 and 103 after reopening the database. Eighty measured app launches completed with no errors or surviving observed processes.
- The Windows runner built the installer, installed it in a fresh account and launched the installed app twice. [Windows checks and installer evidence](evidence/R01-2026-12-02-attempt-2.md)
- Linux screenshots, the original timing measurements and demo instructions are in the [Linux evidence](evidence/R01-2026-12-02-attempt-1.md). Build and test commands are in [desktop commands](docs/COMMANDS.md).

The owner authorised committing the acceptance record and merging R01 into `main`. R02 begins with the [security and runtime boundary prompt](docs/plan/feature-prompts.md#r02--security-and-runtime-boundary) after verification on `main`.
