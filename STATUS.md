# Current development status

**R02 is in progress** on `feat/R02-security-foundation`, from accepted `main` at `71c02fc939577538ab11cf63effd818bccf47ce9`. The [R02 ticket and verification record](evidence/R02-2026-12-04-attempt-1.md) covers the synthetic review build.

**R01 is merged and verified on `main` at `facf2426e1`.** The owner installed Windows build `358450ea01`, reviewed the interface and confirmed effective navigation. The merged build passed Windows installation and Linux desktop regression. [R01 pull request](https://github.com/WAniruddha/ResearchOS/pull/2) · [Post-merge results](evidence/R01-2026-12-02-attempt-2.md#post-merge-verification) · [Owner-tested installer](https://github.com/WAniruddha/ResearchOS/actions/runs/46926955537/artifacts/15631294521)

## Session handoff · 2 December 2026

- Planning PR #1 merged into `main` at `8fab077f6f1410bf5b0d529ca6376c048906df49`. The starting tree contained no app or tests.
- The original Linux implementation was tested at `e0a891ff47865acf69c752e7219b4a8b35787272`. The Windows installer includes the packaging fix at `358450ea01dc59833ac5a173f873237b00b8ee7d`.
- The sandboxed Linux desktop and package use only disposable synthetic data. The native SQLite/FTS5 result was 101 and 103 after reopening the database. Eighty measured app launches completed with no errors or surviving observed processes.
- The Windows runner built the installer, installed it in a fresh account and launched the installed app twice. [Windows checks and installer evidence](evidence/R01-2026-12-02-attempt-2.md)
- Linux screenshots, the original timing measurements and demo instructions are in the [Linux evidence](evidence/R01-2026-12-02-attempt-1.md). Build and test commands are in [desktop commands](docs/COMMANDS.md).

The next ticket is [R02 · Security and runtime boundary](docs/plan/feature-prompts.md#r02--security-and-runtime-boundary), on `feat/R02-security-foundation` from verified `main`.
