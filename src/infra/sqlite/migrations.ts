import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { WorkspaceFault } from '../../domain/pages';

import { knowledgeSchema } from './knowledge-schema';
import { annotationOrderSchema, annotationSchemaSql } from './annotation-schema';
import { libraryHistorySchema, librarySchema } from './library-schema';

const applicationId = 0x52534f53;
export const migrations = [
  `CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);
   CREATE TABLE pages(
     id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36),
     parent_id TEXT REFERENCES pages(id), title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
     sort_key INTEGER NOT NULL CHECK(sort_key>=0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
     revision INTEGER NOT NULL CHECK(revision>=1), CHECK(parent_id IS NULL OR parent_id<>id)
   ) STRICT;
   CREATE INDEX pages_parent_order ON pages(parent_id,sort_key,id);`,
  `ALTER TABLE pages ADD COLUMN archived_at TEXT;
   ALTER TABLE pages ADD COLUMN ai_eligible INTEGER NOT NULL DEFAULT 0 CHECK(ai_eligible IN (0,1));
   CREATE TABLE revisions(
     id TEXT PRIMARY KEY NOT NULL, page_id TEXT NOT NULL REFERENCES pages(id), revision INTEGER NOT NULL,
     snapshot_json TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(page_id,revision)
   ) STRICT;
   INSERT INTO revisions SELECT id,id,revision,json_object('title',title,'parent',parent_id,'sortKey',sort_key,'archived',NULL),updated_at FROM pages;`,
  `CREATE TABLE blocks(id TEXT PRIMARY KEY NOT NULL,page_id TEXT NOT NULL REFERENCES pages(id),
     order_key INTEGER NOT NULL CHECK(order_key>=0),content_json TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),
     UNIQUE(page_id,order_key)) STRICT;
   CREATE TABLE page_links(block_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
     target TEXT NOT NULL REFERENCES pages(id), PRIMARY KEY(block_id,target)) STRICT;
   CREATE INDEX backlinks_target ON page_links(target);
   CREATE TABLE document_revisions(page_id TEXT NOT NULL REFERENCES pages(id),revision INTEGER NOT NULL,
     blocks_json TEXT NOT NULL,PRIMARY KEY(page_id,revision)) STRICT;
   CREATE VIRTUAL TABLE search_fts USING fts5(title,body,tokenize='unicode61');
   INSERT INTO search_fts(rowid,title,body) SELECT rowid,title,'' FROM pages WHERE archived_at IS NULL;`,
  librarySchema,
  libraryHistorySchema,
  annotationSchemaSql,
  annotationOrderSchema,
  knowledgeSchema,
] as const;
export const schemaVersion = migrations.length;
const checksum = (sql: string) => createHash('sha256').update(sql).digest('hex');
const layout = (db: Database.Database) =>
  JSON.stringify(db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY type,name").all());
const expectedLayouts = new Map<number, string>();

export function inspectVersion(db: Database.Database): number {
  db.pragma('trusted_schema = OFF');
  const version = Number(db.pragma('user_version', { simple: true }));
  if (!Number.isInteger(version) || version < 0 || version > schemaVersion) throw new WorkspaceFault('CORRUPT');
  if (version === 0) {
    if (layout(db) !== '[]' || db.pragma('application_id', { simple: true }) !== 0) throw new WorkspaceFault('CORRUPT');
    return 0;
  }
  if (db.pragma('application_id', { simple: true }) !== applicationId) throw new WorkspaceFault('CORRUPT');
  if (!expectedLayouts.has(version)) {
    const reference = new Database(':memory:');
    try {
      for (const sql of migrations.slice(0, version)) reference.exec(sql);
      expectedLayouts.set(version, layout(reference));
    } finally { reference.close(); }
  }
  if (layout(db) !== expectedLayouts.get(version)) throw new WorkspaceFault('CORRUPT');
  const entries = db.prepare('SELECT version,checksum FROM schema_migrations ORDER BY version').all() as { version: number; checksum: string }[];
  if (entries.length !== version || entries.some((row, i) => row.version !== i + 1 || row.checksum !== checksum(migrations[i]!))) {
    throw new WorkspaceFault('CORRUPT');
  }
  return version;
}

export function migrate(db: Database.Database, target: number = schemaVersion) {
  db.pragma('foreign_keys = ON');
  db.transaction(() => {
    const version = inspectVersion(db);
    if (target < version || target > schemaVersion || target < 1) throw new WorkspaceFault('CORRUPT');
    for (let i = version; i < target; i++) {
      const sql = migrations[i]!;
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(i + 1, checksum(sql), new Date().toISOString());
      db.pragma('application_id = ' + applicationId);
      db.pragma('user_version = ' + (i + 1));
    }
  }).immediate();
}
