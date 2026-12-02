# Current development status

**R01 Windows installer verification is in progress on `feat/R01-desktop-foundation`.** Linux source and packaged smoke, UI, integration, security and stress checks passed. Owner acceptance and the first visual baseline remain pending.

## Session handoff · 2 December 2026

- Planning PR #1 merged into `main` at `8fab077f6f1410bf5b0d529ca6376c048906df49`. The starting tree contained no app or tests.
- The tested implementation is `e0a891ff47865acf69c752e7219b4a8b35787272`. A local evidence-only checkpoint follows it. The exact checkout handoff is recorded in the local verification receipt.
- The sandboxed Linux desktop and package use only disposable synthetic data. The native SQLite/FTS5 result was 101 and 103 after reopening the database. Eighty measured app launches completed with no errors or surviving observed processes.
- The owner approved pushing the R01 branch and sharing its installer for Windows testing. The [Windows workflow](https://github.com/WAniruddha/ResearchOS/actions/workflows/r01-windows.yml?query=branch%3Afeat%2FR01-desktop-foundation) uploads the setup executable after the installed application passes the two-launch smoke test. Manual display-scaling review remains pending.
- [R01 evidence](evidence/R01-2026-12-02-attempt-1.md) contains commands, durations, review findings, screenshots and demo instructions. [Desktop commands](docs/COMMANDS.md) includes the native Windows verification procedure.

The owner approved dependency acquisition and local feature commits. Feature acceptance, merge and release each require separate owner authority.
