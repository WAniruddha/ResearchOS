# Product requirements | ResearchOS
## Outcome
Single-user Windows desktop workspace for doctoral research and personal notes. Capture once, retain provenance, connect ideas, reuse verified evidence. Core works offline and without any model/API. Default UK English; no cloud account. Not a Notion pixel clone, multi-user editor or certified medical system.

## Month-one release scope (P0)
- Workspace: nested pages, block editing (paragraph, headings, lists, checkbox, code, quote, equation), slash insertion, autosave, reorder, undo, light/dark, keyboard navigation, page links and local search. Simple editable table/task status; no general-purpose Notion database engine.
- Library: local PDF import, content hash/deduplication, editable bibliographic fields, reading status/tags, searchable text for text PDFs; metadata may remain unverified. Local viewer, selection highlights stored with page and position, reading order and chronological order, annotation notes, jump to source. Scanned PDF opens but OCR deferred.
- Knowledge: concept notes, backlinks, typed manual edges (supports, contradicts, implements, validates, extends, raises-question, relates-to), graph/filter/list and curated topic maps. Literature synthesis matrix with source-linked fields. No automatic claims or edge assertions.
- Writing: personal thesaurus, contextual examples with provenance, terminology/acronyms and notation; manuscript pages with stable citation references, IEEE/Vancouver numeric and one verified author-date CSL style, reference list generated in document order or style-specific sorting. BibTeX/RIS export. Human verification status separate from metadata checks.
- Lab: structured experiment/decision log with hypothesis, method, parameters, commit ID, results/limitations, source links. Attach approved non-sensitive files by explicit import; no code execution or network.
- Portability: transactional saves, validated backups/restore, Markdown + JSON + original PDFs/attachments + BibTeX/RIS export. Local data directories separate from source. Sensitive tab visible but locked/disabled, synthetic security tests only.
- Desktop: offline package, setup and recovery instructions, clear error states.

## P1 only if all P0 gates pass
Local semantic retrieval and cited Q&A over eligible normal library, reviewed edge suggestions, simple calendar/board view, DOI metadata fetch opt-in, equation nomenclature view, keyboard polish. Citation metadata fetch may be P0 only if easy and safely scoped; manual verification always available.

## Later (P2)
Full Notion databases/formulas, calendar recurring reminders, OCR/figure clipping, richer reference imports/Zotero round trip, Word plugin, PDF annotation export, advanced LaTeX, voice/Whisper, external Slack, AI providers, local model fine-tuning, collaboration, encrypted vault activation after institutional review. No patient data by default. No blanket GDPR claims.

## Primary workflow
Import a paper → read and highlight → annotate in own words → turn into concept → link evidence → add research question → log experiment → write claim → insert verified reference → export bibliography and backup. Every screen has usable empty state and no AI dependency.

## Success metrics (target, not measured)
Offline core flows pass; annotations reopen at original position after restart; reference numbers recalculate correctly; backup restores matching hashes/counts; forbidden data cannot enter indexes or requests; no known critical/high security issue. Target <=1s local search p95 on 1,000 synthetic pages / 100 PDFs excluding initial extraction on reference hardware; report hardware and actual performance. Maintain UI usability over breadth.
