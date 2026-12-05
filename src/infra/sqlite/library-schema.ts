export const librarySchema = `CREATE TABLE blobs(
  hash TEXT PRIMARY KEY NOT NULL CHECK(length(hash)=64 AND hash NOT GLOB '*[^0-9a-f]*'),
  size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 16777216), mime TEXT NOT NULL CHECK(mime='application/pdf'),
  path TEXT NOT NULL UNIQUE CHECK(path='blobs/'||hash||'.pdf')) STRICT;
CREATE TABLE sources(
  id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, authors_json TEXT NOT NULL, year INTEGER, doi TEXT UNIQUE,
  reading TEXT NOT NULL, verification TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT, ai_eligible INTEGER NOT NULL DEFAULT 0 CHECK(ai_eligible=0)) STRICT;
CREATE TABLE source_versions(
  id TEXT PRIMARY KEY NOT NULL, source_id TEXT NOT NULL UNIQUE REFERENCES sources(id),
  blob_hash TEXT NOT NULL UNIQUE REFERENCES blobs(hash), page_count INTEGER NOT NULL CHECK(page_count BETWEEN 1 AND 512),
  imported_at TEXT NOT NULL) STRICT;
CREATE TABLE source_pages(
  version_id TEXT NOT NULL REFERENCES source_versions(id), page_index INTEGER NOT NULL CHECK(page_index>=0),
  text TEXT NOT NULL, extraction_status TEXT NOT NULL CHECK(extraction_status IN ('text','no-text')),
  UNIQUE(version_id,page_index)) STRICT;
CREATE VIRTUAL TABLE pdf_fts USING fts5(body,tokenize='unicode61');
CREATE TRIGGER immutable_source_version BEFORE UPDATE ON source_versions BEGIN SELECT RAISE(ABORT,'immutable version'); END;
CREATE TRIGGER immutable_blob BEFORE UPDATE ON blobs BEGIN SELECT RAISE(ABORT,'immutable blob'); END;`;

// Draft R05 databases can already contain edits. Preserve the oldest snapshot actually available.
export const libraryHistorySchema = `CREATE TABLE source_revisions(source_id TEXT NOT NULL REFERENCES sources(id),revision INTEGER NOT NULL,
  metadata_json TEXT NOT NULL,origin TEXT NOT NULL CHECK(origin IN ('import','human','migration')),created_at TEXT NOT NULL,
  PRIMARY KEY(source_id,revision)) STRICT;
INSERT INTO source_revisions SELECT id,revision,json_object('title',title,'authors',json(authors_json),'year',year,'doi',doi,
  'reading',reading,'verification',verification,'archived',archived_at),'migration',strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM sources;`;
