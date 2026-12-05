# Current development status

**R05 is awaiting owner review** on `feat/R05-pdf-library`. The tested Linux desktop is `0.1.4` at `70d1a2c3de`. All applicable local gates passed. Each of three trials indexed 100 PDFs and 1,000 pages. The slowest trial’s search p95 was 4.44 ms. The live **Library** window uses the **R05 synthetic** profile, PID 108972 at handoff. The real native-picker walkthrough and clean shutdown with a picker open passed. Remote CI and native Windows packaging are unverified for this local branch. [Evidence and owner walkthrough](evidence/R05-2026-12-05-attempt-1.md)

**R04, the workspace editor and search, is merged and verified on `main` at `6395ff2997`.** The owner approved application build `852c50d34f` and the final PR head `d82519c0eb`, which added one test assertion and review documentation. Linux passed the editor, package and recovery suites. Native Windows installed the merged build and reopened Home offline from the Start menu. [Merged PR #7](https://github.com/WAniruddha/ResearchOS/pull/7) · [Post-merge evidence](evidence/R04-2026-12-04-attempt-2.md#merge-and-main-verification)

**R03 is merged and verified on `main` at `b11ae8fbca`.** The owner approved the Linux desktop at `724b427478`. The merged Linux and native Windows builds passed the smoke, sanity and recovery checks. [Merged PR](https://github.com/WAniruddha/ResearchOS/pull/5) · [Post-merge evidence](evidence/R03-2026-12-04-attempt-1.md#merge-and-main-verification)

**R02 is merged and verified on `main` at `ab3f9a0537`.** The owner tested the Linux UI. Native Windows runners verified the installed app offline, its Start menu shortcut, keyboard navigation and account access. [Merged PR](https://github.com/WAniruddha/ResearchOS/pull/4) · [Post-merge checks](evidence/R02-2026-12-04-attempt-1.md#r02-merge-and-main-verification)

**R01 is merged and verified on `main` at `facf2426e1`.** The owner installed Windows build `358450ea01`, reviewed the interface and confirmed effective navigation. The merged build passed Windows installation and Linux desktop regression. [R01 pull request](https://github.com/WAniruddha/ResearchOS/pull/2) · [Post-merge results](evidence/R01-2026-12-02-attempt-2.md#post-merge-verification) · [Owner-tested installer](https://github.com/WAniruddha/ResearchOS/actions/runs/46926955537/artifacts/15631294521)

## Session handoff · 2 December 2026

- Planning PR #1 merged into `main` at `8fab077f6f1410bf5b0d529ca6376c048906df49`. The starting tree contained no app or tests.
- The original Linux implementation was tested at `e0a891ff47865acf69c752e7219b4a8b35787272`. The Windows installer includes the packaging fix at `358450ea01dc59833ac5a173f873237b00b8ee7d`.
- The sandboxed Linux desktop and package use only disposable synthetic data. The native SQLite/FTS5 result was 101 and 103 after reopening the database. Eighty measured app launches completed with no errors or surviving observed processes.
- The Windows runner built the installer, installed it in a fresh account and launched the installed app twice. [Windows checks and installer evidence](evidence/R01-2026-12-02-attempt-2.md)
- Linux screenshots, the original timing measurements and demo instructions are in the [Linux evidence](evidence/R01-2026-12-02-attempt-1.md). Build and test commands are in [desktop commands](docs/COMMANDS.md).

The feature ledger records each stage and the exact candidate awaiting approval. [Feature ledger](docs/plan/feature-ledger.md)
