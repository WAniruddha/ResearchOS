# Desktop commands

## R03 storage review

ResearchOS 0.1.2 displays **R03 synthetic**. Open **Pages**, enter a synthetic title, and select **Create page**. Select a page to rename, move or archive it. **Save title** acknowledges each rename. Reopen the desktop from the same launcher to see the saved pages. In **Backup and recovery**, **Create backup** takes an SQLite snapshot. **Restore to new profile** opens a separate copy. Use **Active profile** to switch back. **Check damaged sample** runs the same integrity check on a deliberately broken fixture.

The installed app uses a private synthetic workspace under the OS account’s standard temporary directory. The source demo uses a separate workspace for each checkout. The selected profile, its pages and the managed snapshots persist when the app closes. The operating system can clear its temporary directory. This build is for synthetic review data. Each automated test receives a separate workspace. Chromium and sample grants still get a new disposable session on each launch.

The review limits are 2,000 page records per profile, 160 characters per title, 20,000 revisions per profile, 24 backups and 24 profiles including the original. A backup database is limited to 64 MiB. Archived pages and their revisions count toward these bounds. An occupied, unsupported or corrupt profile can be recovered through another profile or a verified backup when the catalog is available. A corrupt catalog or lost temporary directory requires a fresh review workspace. Export to an external backup destination is scheduled for R10.

## R02 review build (historical)

ResearchOS 0.1.1 identifies itself as **R02 synthetic**. Every launch uses a new disposable profile. The two Library checks exercise a built-in public file and a fixed restricted classification. The file and its paths stay in the main process. The locked Sensitive page accepts no records.

`npm run check` runs the IPC, path, grant-expiry, replay, restricted-marker and navigation checks, including 1,000 invalid calls in an in-memory contract harness. `npm run test:package` runs the two-launch smoke and the sample checks against the unpacked or installed executable. The hosted Windows workflow tests directory permissions with a temporary second account and runs the installed executable under an outbound firewall block. See the [R02 owner checklist](../evidence/R02-2026-12-04-attempt-1.md#windows-owner-check) for the offline review.

The app allocates its profile under the local account’s standard temporary directory. The launcher supplies a validated private parent to its child process and removes the whole tree after Chromium exits. A directly launched installed app handles its own cleanup. Startup refuses an unrecognised review parent, a linked directory or an unavailable standard temp location.

## Foundation toolchain

Use Git and a dedicated synthetic-only development account or VM. Run these commands in the candidate checkout. The toolchain is Node 24.23.0 LTS and its bundled npm 11.21.3. Source rebuilding needs Python 3 and a C++ toolchain. On Windows x64 use Visual Studio 2022 Build Tools with Desktop development with C++ and the Windows SDK. The Windows workflow records actual compatibility when run.

## Install and launch

```sh
npm ci --no-audit --no-fund
npm run bootstrap
npm run demo
```

The first two commands need approved dependency access. Bootstrap downloads the pinned Electron runtime, verifies the Electron headers against the SHA-256 in the script, and recompiles SQLite. The header archive is supplied as a file to node-gyp because its streaming extractor is incompatible with the patched tar 8 API. The lockfile pins the reviewed dev-only override. npm skips the implicit host-ABI SQLite build and permits the pinned Squirrel vendor script that selects the Windows packaging tools. The application, build and desktop tests work offline after setup on the verified platform.

The demo opens Home and prints `R01_NATIVE` and `R01_WINDOW_READY` with the runtime versions, synthetic fixture result, build identity, profile alias and process ID. It uses two nested disposable OS temp directories. Electron owns the inner application profile. The launcher removes the outer directory after Chromium finishes flushing preferences. Direct execution of an unpacked binary also isolates its data but can leave Chromium preference files in OS temp after exit. In R03 the separate synthetic pages workspace reopens on each demo launch. Close the review window to end the demo. On native Windows the equivalent PowerShell command is `(Get-Process -Id <R01_WINDOW_READY_PID>).CloseMainWindow()`. On Linux use `kill -TERM <R01_WINDOW_READY_PID>`.

## Checks

| Command | Behaviour |
|---|---|
| `npm run dev` or `npm run demo` | Build strict desktop modules and bundled frontend, then launch the real app with an isolated temporary directory. |
| `npm run lint` / `npm run typecheck` | Lint with zero warnings allowed / check the whole TypeScript project with strict mode. |
| `npm run test:unit` | Vitest domain/configuration and Testing Library navigation, locked state and identity retry. |
| `npm run build` | Compile main, bundle preload and renderer, and stamp the Git revision. A dirty app tree also gets an input digest. |
| `npm run test:integration` | Real on-disk SQLite/FTS reopen plus the actual named preload call in Electron. |
| `npm run test:security` | Check sandbox and renderer isolation, the public bridge, blocked connections and popups. |
| `npm run check` | Lint, typecheck, unit, build, integration and security in order. |
| `npm run test:e2e` / `npm run test:sanity` | Keyboard navigation, theme switching and the locked status view in Electron. |
| `npm run test:smoke` | Cold launch, navigate, close the window cleanly, remove the disposable profile and repeat. |
| `npm run test:stress` | R03 checks 1,000 pages, 500 edits, competing writes and ten verified recovery cycles. The desktop then runs twenty launches, four route and four theme changes per launch, source readiness timings, resource samples and child-process exit checks. Five-minute bound. |
| `npm run test:visual` | Compare repeated renders, test focus and viewport bounds. Write candidate PNGs under `test-results/visual/<platform>`. Only the revision label is masked in the comparison copies. If a matching approved image exists in `tests/desktop/baselines/<platform>`, compare it byte for byte. |
| `npm run package` / `npm run test:package` | Create the current platform's unpacked Forge app / run launch, sample and page recovery tests against that actual executable. |
| `npm run make` | Native Windows only. Build the Squirrel installer under `out/make/squirrel.windows/x64/`. |
| `git diff --check` | Check the candidate diff for whitespace errors. |

Run `npm run build` before invoking individual desktop tests. The runner rejects a stale build. Playwright uses local debugger endpoints only in its disposable test processes. The owner demo starts directly without a debugging port or a web server. Linux tests require a sandbox-capable desktop or Xvfb. The source-only Linux validation VM uses an isolated network namespace and a 1920 × 1080, 96-DPI virtual display. Native Windows tests use the runner's desktop.

For manual Windows acceptance, use the same checkout and approved setup, then run `npm run check`, the individual E2E/smoke/sanity/stress/visual suites, `npm run make`, `npm run test:package` and `npm run demo`. Check a clean install, both themes and 100/125/150% display scaling in the synthetic profile. The Actions workflow additionally installs the generated installer silently in its disposable Windows account and smoke-tests the installed executable. Record the candidate SHA, Windows version and results in the R01 evidence.

## Dependency record

`package.json` contains exact direct pins. `package-lock.json` records transitive versions, registry URLs, integrity and licence metadata. Electron 45.6.0, Forge 8.0.1 and its Squirrel maker package the app. React 19.3.1, Vite 8.4.1, TypeScript 6.0.3, Zod 4.6.7 and better-sqlite3 13.2.0 implement the shell and local probe. The selected tools use MIT or Apache-2.0 licences. Results and unverified platforms are recorded in the [R01 evidence](../evidence/R01-2026-12-02-attempt-1.md).

Node 24 is an LTS line. Electron's native-module ABI must be exercised in its own runtime. The Forge plugin unpacks the native binding from ASAR. [Node releases](https://nodejs.org/en/about/previous-releases) · [Electron native modules](https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules) · [Forge native unpacking](https://www.electronforge.io/config/plugins/auto-unpack-natives)

## R04 workspace editor

`npm run demo` opens **Home** in the isolated R04 synthetic workspace. Open **Pages → Field notebook** to see the sample checklist item **Repeat the reference reading**. An empty checkbox means the task is still to do. Page bodies autosave, and **Save title** appears when a page title changes. Edits survive closing and reopening the demo in the same checkout. To test recovery, place the cursor at the end of a paragraph, click **Review tools → Simulate next write failure**, then type a space followed by `retry proof`. The editor restores the cursor when you arm the test. **Autosave** should show **Error** with your text still visible. Click **Retry save** and wait for **Saved**. The ordinary application and fresh test profiles reject this review-only request. Close the window to flush edits and exit. If saving fails, the window stays open and shows recovery controls.

For a Linux desktop shortcut that uses a private Xephyr display, the host launcher runs `perl scripts/linux-review-display.pl /path/to/Xephyr :N /path/to/private.xauth` with a fresh display number and a private authority file. This source-only helper uses the host’s existing `xauth` and the system Perl modules `X11::Protocol` and `X11::Auth`. The host owns the title bar and keyboard shortcuts. Resizing fits the app to the window and keeps native dialog buttons within the private display. Closing the title bar asks Electron to flush edits. A failed write keeps the draft and window open for retry. A standard desktop launch uses its own window manager. To exercise the private display on a disposable X server, run `xvfb-run -a perl tests/linux/review-display.t /usr/bin/Xephyr`.

`npm run test:stress` also measures 100 individual committed edit/search cycles after seeding 1,000 normal pages and 10,000 blocks, repeated three times. `npm run test:visual` exercises the long editor page in both themes at Electron scale factors 1, 1.25 and 1.5. `npm run test:package` includes nested editing, links, search and native restart against the packaged executable.

The R04 renderer bundles Tiptap Core and its ProseMirror adapter at 3.35.1 and KaTeX at 0.19.1, with MIT-licensed JavaScript. The included KaTeX font files use the SIL Open Font License 1.1. Equations use KaTeX’s bundled local fonts for the visible formula and MathML for assistive technology. Trusted commands stay disabled. The lockfile records the exact transitive packages and integrity hashes. [Tiptap editor](https://tiptap.dev/docs/editor/getting-started/install/vanilla-javascript) · [KaTeX options](https://katex.org/docs/options.html) · [Bundled font notice](../src/renderer/public/KATEX-FONTS-LICENSE.txt) · [SIL Open Font License](https://openfontlicense.org/open-font-license-official-text/)

## R05 PDF library

Run `npm run demo` in the synthetic review environment and open **Library → Import PDF**. The picker starts in the disposable fixture directory. Choose **01 Field observations.pdf** and **02 Same observations.pdf** to see the duplicate receipt. Open the paper, expand **Paper metadata**, edit the fields and save. **Next page** opens the estuary census. Search for **estuary** in Library or with **Ctrl K**, then change **PDF zoom**. Import **03 Scanned plate.pdf** for the raster-only page and **04 Damaged file.pdf** for the error case.

On Linux, use the desktop file chooser portal with its desktop backend. Provision a Debian 13 review VM with `apt-get install --no-install-recommends xdg-desktop-portal xdg-desktop-portal-gtk` and start the demo in its graphical D-Bus session. Electron’s GTK fallback in 45.6.0 reports a double-click or Enter as Cancel. On a minimal Linux desktop using that fallback, select the PDF once and click **Open**. [Chromium file chooser issue](https://issues.chromium.org/issues/562509446)

On the Linux review VM, run `npm run build` and `npm run test:linux-picker`. For the native test, the Debian runner also needs `xvfb`, `xauth`, `dbus-daemon`, `dbus-bin`, `xdotool`, `at-spi2-core`, `python3-gi` and `gir1.2-atspi-2.0`. On a private display and D-Bus session, the test locates the generated file rows using accessibility, confirms them with Enter and double-click, cancels the next chooser with Escape and verifies all three portal calls.

The import limits are 16 MiB per original, 512 pages, 65,536 extracted characters per page and 2 Mi characters per document. Embedded rasters are limited to 40 million pixels each and checked during import. Reimporting an archived PDF reports its archived state. The normal profile holds up to 500 originals and 256 MiB of PDF data. A backup includes the verified originals, page index and timestamped metadata revisions. Metadata history stays in the normal profile for its lifetime, subject to the existing 64 MiB SQLite limit. The user-selected PDF stays in place. Reading and verification status are independent, and new papers start unread and unverified. The standard regression commands above include the R05 tests. The PDF stress case runs three independent profiles, each containing 100 synthetic ten-page PDFs.

## R06 PDF highlights and notes

**App zoom** in the top bar changes the whole window in 25-point steps from 75% to 300%. Click **−** or **+**, or press **Ctrl+−** or **Ctrl++**. **Ctrl+=** also zooms in. Click the percentage or press **Ctrl+0** to return to 100%. The workspace remembers the setting after restart. **PDF zoom** changes only the document inside the reader.

Run `npm run demo`. In **Library → Import PDF**, choose **05 Annotation study.pdf** and open the paper. Both pages contain “Same tide marker”. The second page is rotated in the original.

1. Select the phrase on each page and choose **Save highlight** each time. Switch **Order** between **Source reading order** and **Creation order**. In **Manual order**, select a highlight and use **Move earlier** or **Move later**.
2. Enable **Show next page** and select from the last lines on page i into page ii. For nonadjacent passages, use **Add selection to group** before selecting the next one. **Keyboard selection** also supports Shift+Arrow and Tab to **Save highlight**.
3. Edit **Your note**, its label or its colour and choose **Save note**. **Note saved.** appears beside the button and **Highlights and notes** shows a preview under the source passage. Go to **Home**, return to **Library**, and reopen the paper. Its most recently saved note opens in full. Click another highlight to read its note. Each **Jump to page** button opens the corresponding passage. Rotate or zoom to inspect its position. **Notes pane width** adjusts the split on a wide screen.
4. **Export evidence** creates a new folder in the selected destination. It contains the verified original PDF and an unencrypted JSON file with source metadata, the exact quotes and locators, and the human note.

One highlight can hold 32 fragments and 16,384 UTF-16 units of selected text. Each fragment can hold 128 rectangles and 8,192 UTF-16 units. A profile supports 20,000 fragments. A missing or changed original and an unresolved passage have distinct messages. Backup and restore preserve fragment IDs and manual order.

## Knowledge, maps and literature synthesis

Open **Knowledge** to browse papers and concepts. In **Library**, select a saved highlight and choose **Create concept from highlight**. **Save concept** keeps your interpretation alongside a link to the original. **Open source highlight** returns to that exact passage. An archived paper or deleted highlight keeps its citation and shows its status.

Use **Add relationship** on a node to choose its target, type, reason, evidence and status. The default view shows accepted connections. **Show relationships** switches to proposals or rejections. **List only** exposes the same directed connections with keyboard controls. **Maps of content** orders selected papers and concepts. **Synthesis matrix** compares source-linked entries and supports topic filtering.

The synthetic `npm run demo` includes **Shared tide marker** and two linked concepts from **05 Annotation study**. Open **Shared tide marker** to inspect the reasons and source passage. `npm run test:stress` includes the 1,000-node, 5,000-edge workload.
