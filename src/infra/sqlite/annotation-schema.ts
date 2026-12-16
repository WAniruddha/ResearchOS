export const annotationSchemaSql = `
CREATE TABLE annotation_pages(
  version_id TEXT NOT NULL, page_index INTEGER NOT NULL, text TEXT NOT NULL, label TEXT NOT NULL,
  rotation INTEGER NOT NULL CHECK(rotation IN (0,90,180,270)), extraction TEXT NOT NULL,
  PRIMARY KEY(version_id,page_index), FOREIGN KEY(version_id,page_index) REFERENCES source_pages(version_id,page_index)
) STRICT;
CREATE TABLE annotations(
  id TEXT PRIMARY KEY NOT NULL, version_id TEXT NOT NULL REFERENCES source_versions(id), source_hash TEXT NOT NULL,
  extraction TEXT NOT NULL, created_at TEXT NOT NULL, first_page INTEGER NOT NULL, first_offset INTEGER NOT NULL,
  first_y REAL NOT NULL, first_x REAL NOT NULL, ai_eligible INTEGER NOT NULL DEFAULT 0 CHECK(ai_eligible=0)
) STRICT;
CREATE INDEX annotation_reading ON annotations(version_id,first_page,first_offset,first_y,first_x,id);
CREATE INDEX annotation_created ON annotations(version_id,created_at,id);
CREATE TABLE annotation_fragments(
  id TEXT PRIMARY KEY NOT NULL, annotation_id TEXT NOT NULL REFERENCES annotations(id) ON DELETE CASCADE,
  position INTEGER NOT NULL, page_index INTEGER NOT NULL, page_label TEXT NOT NULL, rotation INTEGER NOT NULL,
  start_offset INTEGER NOT NULL, end_offset INTEGER NOT NULL, quote TEXT NOT NULL, prefix TEXT NOT NULL, suffix TEXT NOT NULL,
  rects_json TEXT NOT NULL, UNIQUE(annotation_id,position)
) STRICT;
CREATE TABLE annotation_notes(
  annotation_id TEXT PRIMARY KEY NOT NULL REFERENCES annotations(id) ON DELETE CASCADE,
  body TEXT NOT NULL, label TEXT NOT NULL, colour TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=1),
  origin TEXT NOT NULL DEFAULT 'human' CHECK(origin='human'), updated_at TEXT NOT NULL
) STRICT;
CREATE TRIGGER immutable_annotation BEFORE UPDATE ON annotations BEGIN SELECT RAISE(ABORT,'immutable annotation'); END;
CREATE TRIGGER immutable_fragment BEFORE UPDATE ON annotation_fragments BEGIN SELECT RAISE(ABORT,'immutable fragment'); END;`;

// Keep the reader's arrangement independent of both the source and the note revision.
export const annotationOrderSchema = `
CREATE TABLE annotation_order(
  position INTEGER PRIMARY KEY CHECK(position > 0),
  annotation_id TEXT NOT NULL UNIQUE REFERENCES annotations(id) ON DELETE CASCADE
) STRICT;
INSERT INTO annotation_order(annotation_id) SELECT id FROM annotations ORDER BY created_at,id;`;
