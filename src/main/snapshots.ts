import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readSync, readdirSync, writeFileSync, type BigIntStats } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { backupInfo, pageSchema } from '../contracts/pages';
import { storageLimits, WorkspaceFault } from '../domain/pages';
import { verifyEditorSnapshot } from '../infra/sqlite/documents';
import { inspectVersion, schemaVersion } from '../infra/sqlite/migrations';
import { privateDirectory, regularFile } from './storage-paths';

import { verifyKnowledgeSnapshot } from '../infra/sqlite/knowledge-snapshot';
import { verifyAnnotationSnapshot } from '../infra/sqlite/annotation-records';
import { pdfFacts, snapshotBlobs } from './pdf-snapshot';

const manifestSchema = backupInfo.extend({
  format: z.literal(1), schema: z.int().min(1).max(schemaVersion), file: z.literal('workspace.sqlite'),
  sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.int().min(1).max(storageLimits.bytes),
  revisions: z.int().min(0).max(storageLimits.revisions),
});
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function sameFile(a: BigIntStats, b: BigIntStats) {
  return a.dev === b.dev && a.ino === b.ino && a.ctimeNs === b.ctimeNs && a.size === b.size;
}
function readManaged(file: string, limit: number) {
  const entry = lstatSync(file, { bigint: true });
  if (!entry.isFile() || entry.nlink !== 1n || entry.size > limit ||
    (process.getuid && entry.uid !== BigInt(process.getuid()))) throw new WorkspaceFault('CORRUPT');
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    if (!sameFile(entry, fstatSync(fd, { bigint: true }))) throw new WorkspaceFault('CORRUPT');
    const bytes = Buffer.alloc(Number(entry.size));
    let offset = 0;
    while (offset < bytes.length) {
      const read = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!read) throw new WorkspaceFault('CORRUPT');
      offset += read;
    }
    if (!sameFile(entry, fstatSync(fd, { bigint: true }))) throw new WorkspaceFault('CORRUPT');
    return bytes;
  } finally { closeSync(fd); }
}

function databaseFacts(bytes: Buffer) {
  const db = new Database(bytes);
  try {
    db.pragma('query_only = ON');
    const schema = inspectVersion(db);
    if (schema === 0 || db.pragma('integrity_check(1)', { simple: true }) !== 'ok' ||
      db.pragma('foreign_key_check', { simple: true }) !== undefined) throw new WorkspaceFault('CORRUPT');
    const pages = Number(db.prepare('SELECT count(*) FROM pages').pluck().get());
    const revisions = schema > 1 ? Number(db.prepare('SELECT count(*) FROM revisions').pluck().get()) : 0;
    if (pages > storageLimits.pages || revisions > storageLimits.revisions) throw new WorkspaceFault('LIMIT');
    const rows = db.prepare('SELECT id,title,parent_id AS parent,revision,sort_key AS sortKey FROM pages').all();
    if (!rows.every(row => pageSchema.safeParse(row).success)) throw new WorkspaceFault('CORRUPT');
    const reachable = db.prepare(`WITH RECURSIVE tree(id) AS (
      SELECT id FROM pages WHERE parent_id IS NULL UNION SELECT p.id FROM pages p JOIN tree t ON p.parent_id=t.id
    ) SELECT count(*) FROM tree`).pluck().get();
    if (reachable !== pages) throw new WorkspaceFault('CORRUPT');
    if (schema >= 2 && db.prepare(`SELECT 1 FROM pages p LEFT JOIN pages parent ON parent.id=p.parent_id
      WHERE (p.archived_at IS NULL AND parent.archived_at IS NOT NULL)
      OR p.revision IS NOT (SELECT max(revision) FROM revisions WHERE page_id=p.id)
      OR (SELECT r.snapshot_json FROM revisions r WHERE r.page_id=p.id AND r.revision=p.revision)
        IS NOT json_object('title',p.title,'parent',p.parent_id,'sortKey',p.sort_key,'archived',p.archived_at)
      LIMIT 1`).get()) throw new WorkspaceFault('CORRUPT');
    if (schema >= 3) verifyEditorSnapshot(db);
    if (schema >= 6) verifyAnnotationSnapshot(db, schema);
    if (schema >= 8) verifyKnowledgeSnapshot(db);
    return { schema, pages, revisions, blobs: schema >= 4 ? pdfFacts(db,schema) : [] };
  } finally { db.close(); }
}

function flushFile(path: string) {
  const fd = openSync(path, 'r+');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}
export async function writeSnapshot(db: Database.Database, directory: string, id: string) {
  const file = join(privateDirectory(directory), 'workspace.sqlite');
  if (regularFile(file, false)) throw new Error('Snapshot destination occupied.');
  if (Number(db.pragma('page_count', { simple: true })) * Number(db.pragma('page_size', { simple: true })) > storageLimits.bytes) {
    throw new WorkspaceFault('LIMIT');
  }
  await db.backup(file);
  if (regularFile(file, true)!.size > storageLimits.bytes) throw new WorkspaceFault('LIMIT');
  const copy = new Database(file, { fileMustExist: true });
  try { copy.pragma('journal_mode = DELETE'); } finally { copy.close(); }
  flushFile(file);
  const bytes = readManaged(file, storageLimits.bytes);
  const {blobs,...facts}=databaseFacts(bytes);
  snapshotBlobs(blobs,dirname(db.name),directory);
  const manifest = manifestSchema.parse({
    format: 1, id, created: new Date().toISOString(), file: 'workspace.sqlite',
    bytes: bytes.length, sha256: digest(bytes), ...facts
  });
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest), { flag: 'wx', mode: 0o600, flush: true });
  return verifySnapshot(directory, id);
}

export function readSnapshot(directory: string, id: string) {
  try {
    privateDirectory(directory);

    const metadata = readManaged(join(directory, 'manifest.json'), 2048);
    const manifest = manifestSchema.parse(JSON.parse(metadata.toString('utf8')));
    const bytes = readManaged(join(directory, manifest.file), manifest.bytes);
    if (manifest.id !== id || bytes.length !== manifest.bytes || digest(bytes) !== manifest.sha256) throw new Error('digest');
    const facts = databaseFacts(bytes);
    if (facts.schema !== manifest.schema || facts.pages !== manifest.pages || facts.revisions !== manifest.revisions) throw new Error('counts');
    const names=(facts.blobs.length ? ['blobs','manifest.json','workspace.sqlite'] : ['manifest.json','workspace.sqlite']);
    if (readdirSync(directory).sort().join('|')!==names.join('|')) throw new Error('files');
    snapshotBlobs(facts.blobs,directory,undefined,true);
    return { manifest, bytes, blobs:facts.blobs };
  } catch { throw new WorkspaceFault('CORRUPT'); }
}

export function verifySnapshot(directory: string, id: string) {
  return readSnapshot(directory, id).manifest;
}
