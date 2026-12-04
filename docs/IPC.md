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
