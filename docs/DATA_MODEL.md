# Data model and invariants
SQLite normal store only; schema defined by versioned SQL migration, UUID text PK, UTC ISO timestamp, FK ON, indexed foreign keys; soft tombstone if evidence referenced. Never store restricted records here. Each content entity has eligibility default false; only explicitly approved normal material may enter AI. Search eligibility independent of AI eligibility.

| Table | Important fields / constraints |
|---|---|
| pages | id, parent_id FK, title, sort_key, created_at, updated_at, revision; reject cycles |
| blocks | id, page_id, order_key, type, content_json, revision; unique page/order; schema validation |
| blobs | hash PK, size, mime, relative managed path; no user path; ref count derived |
| sources | id, blob_hash FK nullable, title, authors_json (ordered), year, journal, volume, issue, pages, DOI_normalized nullable unique, URL, metadata_status, rights_status, reading_status, ai_eligible=false, revision |
| source_versions | id, source_id, blob_hash, page_count, imported_at; immutable original versions |
| source_pages | version_id, page_index zero-based, text, extraction_status; unique version/page |
| annotations | id, source_version_id, page_index, exact_quote, prefix, suffix, normalized_rects_json, text_offsets, order_in_page, created_at, anchor_status; immutable evidence snapshot |
| annotation_notes | id, annotation_id, body, origin human/AI, revision, created_at |
| concepts | id, title, definition, origin, verification_status, created_at |
| nodes | id, entity_kind, entity_id, unique kind/entity; validated target |
| edges | id, from_node, to_node, relation, evidence_annotation_id nullable, origin, status proposed/accepted/rejected, created_at; unique accepted edge triple; reject invalid endpoints |
| terms | id, term, kind synonym/definition/acronym/notation, definition, alternatives_json, context, annotation_id nullable, unit, verification_status |
| synthesis | id, source_id, theme, method, assumptions, findings, limitations, relevance, evidence_ids_json (validated references) |
| experiments | id, title, hypothesis, method, parameters_json, commit_sha, results, limitations, status, timestamps; source links via nodes/edges |
| manuscripts | id, page_id, style_id, style_version, updated_at |
| citation_instances | id, manuscript_id, block_id, occurrence_key, source_id, locator, prefix, suffix; stable inline token IDs; resolve document order from editor tree, not create time |
| claim_evidence | id, block_id, claim_text_snapshot, annotation_id, relation, reviewed_at, verification_status; stale if claim changes |
| revisions | id, entity_kind, entity_id, revision, snapshot_json, origin, created_at; retention documented |
| settings | key, validated value; no secrets |
| schema_migrations | version, checksum, applied_at |
| search_fts | normal pages/notes/paper pages/terms; stable doc_id, source kind, text; maintain transactionally or rebuild from committed records |

Optional P1: chunks(id, source_version_id, page_index, offsets, text_hash, eligibility_revision, parser_version); embeddings(chunk_id, model_id, model_digest, dimensions, vector, created_at) with uniqueness and cache invalidation; never mix model dimensions. AI output suggestions in separate table with retrieved evidence IDs and provider/version, reviewed status; not published claims. No sensitive tables, no cross-partition ID. Citeproc formatting computed, not stored as authoritative number.

Deletion: referenced source archive/tombstone with explicit warning; hard purge only after confirmation, delete blobs if unreferenced, FTS and embeddings immediately invalidated; backups handled per retention separately. Transactions and migration tests mandatory. Export format manifest version and file hashes; preserve stable IDs and original source order. SQL injection and duplicate/foreign key tests.
