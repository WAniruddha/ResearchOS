# IPC contracts
Only named contextBridge methods; no exposed ipcRenderer, eval, generic query, shell or path. Main validates trusted frame and origin, schema, capability, profile and entity existence. Typed result `{ok:true,data}` or `{ok:false,code,message}` with sanitized messages; not stack paths. Bounds on string length, arrays, page ranges and file size.

| API namespace | Example methods |
|---|---|
| workspace | listTree, createPage, updateBlocks(expectedRevision), movePage, archivePage |
| library | chooseImport (native dialog), list, updateMetadata, readPageBytes(scoped document handle), getPageText |
| annotations | create(anchor, quote), list(sourceVersion, order), updateNote, remove |
| knowledge | createConcept, addEdge, acceptSuggestion, getBacklinks, listGraph |
| writing | insertCitation, formatBibliography, verifyClaim, exportReferences |
| search | query(text, filters, limit) normal only |
| lab | saveExperiment, linkEvidence |
| backup | chooseDestination, create, validate, restoreToNewProfile |
| settings | getSafeSettings, setAllowedSetting |
| sensitive | status only; always disabled |
| ai (P1) | searchEligible, answerEligible (no arbitrary URL or model tool), cancel |

No caller-controlled filesystem paths or arbitrary SQL. Dialog grants one-use scoped handles with expiry, main rechecks symlink/size. PDF bytes transferred with bounded ranges; never render remote pages. Export opens explicit dialog, no auto-upload. Prevent normal renderer from claiming restricted authorization. Test unknown channel, wrong sender, malformed payload, invalid UUID, oversize, stale revision, path escape and disabled-sensitive calls.

## R02 implementation

The installed desktop's top frame exposes `getInfo()`, `requestSample('public' | 'restricted')` and `inspectSample(handle)`. A public grant belongs to that window, expires after 30 seconds, and is invalidated by inspection, navigation or another selection. Inspection rechecks the directory and opened file, reads at most 65,537 bytes including an overflow check, and returns only the byte count. Restricted selection returns `RESTRICTED` before any file lookup. Invalid inputs, stale handles and unavailable operations return `DENIED`. The only sample file is generated in the disposable profile. R05 owns selecting real PDFs.

## R03 workspace

The normal synthetic window exposes eight named methods under `researchOS.workspace`. `listTree` returns pages, profile IDs, backup summaries and recovery status. `createPage` accepts a stable UUID, title and optional parent. `renamePage`, `movePage` and `archivePage` require the revision opened by the editor. Each write checks the active profile. `createBackup`, `restoreBackup` and `selectProfile` use managed IDs. A restore always opens a new profile. The damaged sample passes through the same validator as a real snapshot.

The main process checks each sender, top frame and argument schema. Preload checks requests and replies. A stale write returns `STALE` and leaves the draft available for explicit reload and review. A failed backup integrity check returns `CORRUPT`. The renderer never receives a database path, backup file, SQL interface or arbitrary IPC method.

## R04 editor

The trusted top frame can read one active normal page, save a validated ordered block list against its expected revision, and query its profile's local FTS index. Results contain page UUIDs and titles. An archived target renders as a broken link. Revisions, links and search update in the same SQLite transaction. The preference API accepts the light/dark theme and four app zoom actions (`get`, `in`, `out`, `reset`). The main process saves the bounded percentage in the local preferences catalogue and applies it to the workspace window. The native close request waits for the renderer to flush, and the main process accepts the reply only from the original frame for its pending request.

## R05 local library

The desktop frame can list papers, request a native PDF chooser, poll or cancel its operation UUID, update metadata at an expected revision, archive a paper, search text, or read a 64 KiB range of a known active source version. Each call validates the active normal profile and schema. An import consumes the chooser result in main. A second request with the same operation UUID shares the receipt until top-frame navigation or window closure. A window retains up to 4,096 import receipts. The separate sandboxed parser can read its verified staged input once, sequentially in 64 KiB ranges and report sequential pages only. Neither bridge accepts a file path or URL. Workers, fonts and character maps ship with the application. The parser and reader have no PDF scripting or annotation-action interface.

## R06 annotated evidence

The desktop's `annotations` API lists one source version in reading, creation or manual order. List entries contain separate previews of the source quote and the saved human note. On opening a paper the reader requests the `last-note` offset. For a paper with a saved note, main returns its list page and the most recently edited nonempty note with the usual source and anchor verification. Numeric offsets page through the list. Creation requires a stable annotation UUID, the original's SHA-256, page-level fragments and their exact UTF-16 offsets and context. Main checks the original and the sandboxed parser checks the selected text and rectangles. Resolve reports the original and anchor status. Updating a note or deleting a highlight requires its current note revision. Moving a highlight in manual order requires its current position. Each call is scoped to the active profile.

Export uses the native directory chooser. Main verifies the selected annotation against the original again, then writes the PDF and the JSON record into a new folder. Cancelling the chooser returns a cancellation result.

R07 exposes bounded, profile-scoped `knowledge.nodes`, `graph`, `backlinks`, `maps` and `matrix` reads. Named writes save a concept, add or review a directed edge, archive a concept, save a curated map or save a synthesis entry. Writes use stable IDs and revision checks. The main process resolves evidence from an immutable source version and annotation ID. The reader's annotation listing also accepts an exact annotation target for source jumps.
