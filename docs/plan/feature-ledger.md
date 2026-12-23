# Feature ledger
Baseline: docs only. See individual rows for implementation status. Update one row per ticket and append attempt history; link evidence with exact base/candidate SHA, state and explicit owner approval. R13a/b and R14/R15 sub-slices are optional future subdivisions of parent tickets, not additional P0.

| Ticket | Branch | Base SHA | Candidate SHA | Checks | Demo | Owner | Merge SHA / main verification |
|---|---|---|---|---|---|---|---|
| R01 | feat/R01-desktop-foundation | 8fab077f6f1410bf5b0d529ca6376c048906df49 | 358450ea01dc59833ac5a173f873237b00b8ee7d | Windows installer and Linux desktop regression passed | Verified on Linux · owner tested installed Windows app | OWNER_APPROVED · 2026-12-02 | [facf2426e1](https://github.com/WAniruddha/ResearchOS/commit/facf2426e1249a57b8930ae73965d7c4eb72416d) · MAIN_VERIFIED |
| R02 | feat/R02-security-foundation | 71c02fc939577538ab11cf63effd818bccf47ce9 | f1d9975510d45cba65644fffd4376066b34c57af | Windows and Linux checks passed | Owner tested Linux · native Windows runner | OWNER_APPROVED · Linux | ab3f9a05370c8e841dc9140fbd1895737d9b87ff · MAIN_VERIFIED |
| R03 | feat/R03-local-storage | ab3f9a05370c8e841dc9140fbd1895737d9b87ff | 724b42747839f7c82393d00d719db6696e8089d5 | Final Linux smoke, sanity and package passed · native Windows installer passed | Owner reviewed Linux | OWNER_APPROVED · 2026-12-04 | [b11ae8fbca](https://github.com/WAniruddha/ResearchOS/pull/5) · MAIN_VERIFIED |
| R04 | feat/R04-workspace-editor | 86b1f3beddba3ac5b844769c507be402ad26ae60 | d82519c0eb19d12b1a664c4cbe34fd18b6949d94 (application `852c50d34f`) | Linux regression, package, security, stress and G2 passed. Native Windows installer and offline smoke passed. | Linux desktop reviewed | OWNER_APPROVED · 2026-12-05 | [6395ff2997](https://github.com/WAniruddha/ResearchOS/pull/7) · MAIN_VERIFIED |
| R05 | feat/R05-pdf-library | fb92a2efd034636a08c248fec975f1d0ad43b6be | 2db4f3f2d12319e4900f91c223dfe66e39112b34 (application `6e90290a3b`) | Linux and Windows checks passed | Owner reviewed Linux Library | OWNER_APPROVED | [fcb9fab153](https://github.com/WAniruddha/ResearchOS/pull/9) · MAIN_VERIFIED |
| R06 | feat/R06-source-annotations | fcb9fab153ca919cf1b93a18ea7f04257b909bd2 | 0e8b60ee286c45a47c0fcb6a39483a7ac1b42e3b | Linux and native Windows source, package and offline checks passed | [Reopened saved note](../../evidence/R06-2026-12-23-attempt-3.md#owner-desktop) | OWNER_APPROVED · Linux · 2026-12-23 | [c3ad01215a](https://github.com/WAniruddha/ResearchOS/pull/10) · MAIN_VERIFIED |
| R07 | feat/R07-knowledge-graph | c3ad01215a0fbc1bf8e372daf3b209aac1168d9c | 2ae000c0d89bbaae59e3a083b68d3309bd6304cc | Linux source, package, offline, visual and stress checks passed. | [Knowledge desktop and source jump](../../evidence/R07-2026-12-24-attempt-1.md#owner-desktop) | OWNER_APPROVED · Linux · 2026-12-24 | — |
| R08 | feat/R08-thesaurus-lab | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R09 | feat/R09-manuscripts-citations | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R10 | feat/R10-portability-recovery | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R11 | feat/R11-hardening | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R12 | release/R12-windows-mvp | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R13a | feat/R13-local-semantic-search | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R13b | feat/R13-local-cited-qa | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R14a | feat/R14-tasks-calendar | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R14b | feat/R14-doi-metadata | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R14c | feat/R14-nomenclature | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R15a | feat/R15-vault-threat-model | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R15b | feat/R15-ocr-clipping | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R15c | feat/R15-import-export | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R15d | feat/R15-voice-notes | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R15e | feat/R15-advanced-workspace | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |
| R15f | feat/R15-approved-integration | TBD | TBD | NOT_STARTED | NOT_RUN | Pending | — |

## Attempt history
Use `evidence/Rxx-YYYY-MM-DD-attempt-N.md` (safe summary; template in docs/templates/FEATURE_EVIDENCE.md). Append date, ticket, head/base SHA, previous state, new state, reason, test evidence, user feedback/approval (exact SHA), remaining blockers, merge and main checks. Do not edit earlier failures out of history. No raw/private data or logs.

- 2026-12-02 · R01 attempt 1 started from the verified merge of planning PR #1. Baseline has no executable suite. Exact dependency pins and local candidate commits approved by owner.

- 2026-12-02 · R01 attempt 1 moved from IN_PROGRESS to BLOCKED. Linux checks and packaged smoke passed. The native Windows and owner review gates are outstanding. The candidate column identifies tested code before the evidence-only checkpoint. [Commands, measured results and live demo](../../evidence/R01-2026-12-02-attempt-1.md).

- 2026-12-02 · R01 attempt 2. The owner authorised the feature-branch push and installer download. The first Windows build exposed an invalid NuGet icon field. The corrected installer passed the clean-install and two-launch checks. Manual display scaling, visual baseline and owner acceptance are pending. [Windows test evidence](../../evidence/R01-2026-12-02-attempt-2.md)

- 2026-12-02 · OWNER_APPROVED for `358450ea01dc59833ac5a173f873237b00b8ee7d`. The owner installed the download, reviewed the visuals, confirmed navigation and authorised the merge. Subsequent feature-branch commits record evidence and acceptance. [Owner review](../../evidence/R01-2026-12-02-attempt-2.md#owner-review)

- 2026-12-02 · MERGED in [PR #2](https://github.com/WAniruddha/ResearchOS/pull/2). MAIN_VERIFIED at `facf2426e1249a57b8930ae73965d7c4eb72416d` after Windows installation, Linux regression and a fresh desktop launch. [Verification details](../../evidence/R01-2026-12-02-attempt-2.md#post-merge-verification)

- 2026-12-04 · R02 started after the owner resumed development. [Scope and verification](../../evidence/R02-2026-12-04-attempt-1.md)

- 2026-12-04 · R02 moved to AWAITING_OWNER_REVIEW at `f1d9975510`. The owner authorised the feature-branch push and Windows installer build. The installed executable passed under a Windows Firewall block, the separate-account checks passed, and the Linux packet capture observed zero application egress during the tested workflows. [Evidence and Windows owner steps](../../evidence/R02-2026-12-04-attempt-1.md)

- 2026-12-04 · R02 MAIN_VERIFIED after PR #4 and post-merge Windows and Linux checks. R03 began from that same verified baseline. [Post-merge verification](../../evidence/R02-2026-12-04-attempt-1.md#r02-merge-and-main-verification)

- 2026-12-04 · R03 moved to AWAITING_OWNER_REVIEW at `d711ec111c`. The owner authorised Windows CI for the feature branch. Local and installed checks passed. The Linux demo is available for owner acceptance. [Results and manual pass criteria](../../evidence/R03-2026-12-04-attempt-1.md)

- 2026-12-04 · Final R03 owner candidate `724b427478` removes trailing blank lines. It repeated the Linux suite and opened the actual desktop from the final code. The owner approval is pending. [Final verification and Windows job](../../evidence/R03-2026-12-04-attempt-1.md#owner-handoff-build)

- 2026-12-04 · The owner confirmed R03 worked on Linux and authorised the commit and merge. The final smoke, sanity and packaged checks passed at `724b427478`. [Acceptance evidence](../../evidence/R03-2026-12-04-attempt-1.md#owner-acceptance-and-final-checks)

- 2026-12-04 · R03 merged in [PR #5](https://github.com/WAniruddha/ResearchOS/pull/5) and reached MAIN_VERIFIED at `b11ae8fbca00d339c299e444e7c15f66bdf36f0c`. [Linux and Windows post-merge evidence](../../evidence/R03-2026-12-04-attempt-1.md#merge-and-main-verification)

- R04 began from the verified R03 baseline. The accumulated Linux checks and packaged launch passed before implementation.

- 2026-12-04 · R04 moved from IN_PROGRESS through CHECKS_PASSED to AWAITING_OWNER_REVIEW at `4cbb63bde2`. The exact candidate passed all applicable Linux gates, including packaged restart, conflict recovery and verified backup replay. The isolated desktop is open. Owner approval and native Windows results for this slice are outstanding. [Results and owner steps](../../evidence/R04-2026-12-04-attempt-1.md#review-the-running-desktop)

- 2026-12-04 · Owner review of `4cbb63bde2` passed nesting and links/search. R04 returned to IN_PROGRESS for the missing equation base, editing after backspace, shortcut landing and maximize behaviour, and clearer save feedback.

- 2026-12-04 · R04 returned to CHECKS_PASSED and AWAITING_OWNER_REVIEW at `852c50d34f`. The revised Linux desktop rendered and retained retyped equations, resized on maximize and kept a failed draft open for retry. The shortcut reopened on Home. All four review pages and nine blocks matched the pre-upgrade workspace after restart. [Final Linux results and owner walkthrough](../../evidence/R04-2026-12-04-attempt-2.md#review-the-running-desktop)

- 2026-12-05 · R04 reached OWNER_APPROVED at `852c50d34fc7fa745ce73b1c9d053114ae9fd0f7`. The owner authorised publishing the branch and merging it through GitHub. [Owner approval](../../evidence/R04-2026-12-04-attempt-2.md#owner-approval)

- 2026-12-05 · Two native Windows jobs exposed a race in the stale-title test. The owner approved final PR head `d82519c0eb19d12b1a664c4cbe34fd18b6949d94` conditional on passing checks. Both Windows jobs and the Linux suite passed. [Pre-merge results](../../evidence/R04-2026-12-04-attempt-2.md#windows-pre-merge-check)

- 2026-12-05 · R04 merged through PR #7 and reached MAIN_VERIFIED at `6395ff2997e667db174a992e9e3c1485b756c8a4`. The Linux and native Windows checks passed on the merged commit. [Post-merge results](../../evidence/R04-2026-12-04-attempt-2.md#merge-and-main-verification)

- 2026-12-05 · R05 started from verified R03/R04 main `fb92a2efd0`. Three baseline visual cases failed. The first implementation and independent reviews uncovered screenshot, packet-capture, import lifecycle, source integrity and schema-compatibility issues. Fixes and reruns are recorded in the [stage evidence](../../evidence/R05-2026-12-05-attempt-1.md).
- 2026-12-05 · R05 `70d1a2c3ded90e4550474889c09677e9ed40a028` reached CHECKS_PASSED and AWAITING_OWNER_REVIEW. The real Library demo and shutdown were verified on the isolated Linux desktop. Owner approval is pending. [Desktop handoff](../../evidence/R05-2026-12-05-attempt-1.md#owner-desktop)

- 2026-12-05 · The owner reported cancellation followed by a successful import on R05 `70d1a2c3de`. In a separate synthetic session, double-click and Enter produced cancellation. Clicking Open succeeded. R05 returned to IN_PROGRESS. [Previous review](../../evidence/R05-2026-12-05-attempt-1.md)
- 2026-12-05 · R05 `6e90290a3b` passed the accumulated Linux gates and the native file chooser tests in source and packaged builds. The real Library reopened with the owner’s original and both indexed pages verified. AWAITING_OWNER_REVIEW. [Second review](../../evidence/R05-2026-12-05-attempt-2.md)

- 2026-12-16 · R06 advanced from IN_PROGRESS through CHECKS_PASSED on Linux to AWAITING_OWNER_REVIEW at `4e04e920e7a21f069a9a29b774bf671229271769`, based on verified R05 `fcb9fab153`. The packaged app passed eight cases plus its native chooser check. The desktop reopened both occurrences of the same phrase and a two-page highlight with its note. Owner approval and native Windows verification are pending. [Results and owner walkthrough](../../evidence/R06-2026-12-16-attempt-1.md)

- 2026-12-23 · The owner requested zoom for the entire interface. Application `5d437dc05f` passed the Linux gates and reached AWAITING_OWNER_REVIEW. In the maximized desktop, the zoom buttons resized the open annotation study and retained its selected highlight and note. [Zoom verification and walkthrough](../../evidence/R06-2026-12-23-attempt-2.md)

- 2026-12-23 · The owner confirmed the source jumps worked and reported that the saved note was hard to find after reopening a paper. Application `0e8b60ee28` passed the Linux gates and reached AWAITING_OWNER_REVIEW. The same study reopened from Home with the saved note visible in the list and editor. [Note verification and desktop](../../evidence/R06-2026-12-23-attempt-3.md)

- 2026-12-23 · The owner approved the saved-note fix on application `0e8b60ee28` and requested the merge and the next feature. The handoff at `eca259b6fd` changed only the review records. [Owner approval](../../evidence/R06-2026-12-23-attempt-3.md#owner-approval)

- 2026-12-23 · R06 merged through PR #10 at `c3ad01215a`. The merged Linux and native Windows builds passed verification. [Main verification](../../evidence/R06-2026-12-23-attempt-3.md#merged-main)

- 2026-12-24 · R07 application `2ae000c0d8` passed the Linux gates. The review desktop followed a concept to its highlighted passage and back, reopened the owner's saved note from Library and retained the owner's 175% zoom. The local branch awaits owner review. [R07 evidence](../../evidence/R07-2026-12-24-attempt-1.md)

- 2026-12-24 · The owner accepted R07 application `2ae000c0d8` and requested the merge. Handoff commit `40cc7e0a9e` contains only the review records. [Owner approval](../../evidence/R07-2026-12-24-attempt-1.md#owner-approval)
