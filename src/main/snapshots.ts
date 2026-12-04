import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { backupInfo } from '../contracts/pages';
import { storageLimits, WorkspaceFault } from '../domain/pages';
import { inspectVersion, schemaVersion } from '../infra/sqlite/migrations';
import { privateDirectory, regularFile } from './storage-paths';

const manifestSchema = backupInfo.extend({
  format: z.literal(1), schema: z.int().min(1).max(schemaVersion), file: z.literal('workspace.sqlite'),
  sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.int().min(1).max(storageLimits.bytes),
  revisions: z.int().min(0).max(storageLimits.revisions),
});
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

function databaseFacts(file: string) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const schema = inspectVersion(db);
    if (schema === 0 || db.pragma('integrity_check(1)', { simple: true }) !== 'ok' || db.pragma('foreign_key_check', { simple: true }) !== undefined) throw new Error('integrity');
    const pages = Number(db.prepare('SELECT count(*) FROM pages').pluck().get());
    const revisions = schema > 1 ? Number(db.prepare('SELECT count(*) FROM revisions').pluck().get()) : 0;
    return { schema, pages, revisions };
  } finally { db.close(); }
}
export function flushFile(path: string) {
  const fd = openSync(path, 'r+');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}
export async function writeSnapshot(db: Database.Database, directory: string, id: string) {
  const file = join(privateDirectory(directory), 'workspace.sqlite');
  if (regularFile(file, false)) throw new Error('Snapshot destination occupied.');
  await db.backup(file);
  const size = regularFile(file, true)!.size;
  if (size > storageLimits.bytes) throw new WorkspaceFault('LIMIT');
  const copy = new Database(file, { fileMustExist: true });
  try { copy.pragma('journal_mode = DELETE'); } finally { copy.close(); }
  flushFile(file);
  const manifest = manifestSchema.parse({ format: 1, id, created: new Date().toISOString(), file: 'workspace.sqlite',
    bytes: regularFile(file, true)!.size, sha256: hash(file), ...databaseFacts(file) });
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest), { flag: 'wx', mode: 0o600, flush: true });
  return verifySnapshot(directory, id);
}
export function verifySnapshot(directory: string, id: string) {
  try {
    privateDirectory(directory);
    if (readdirSync(directory).sort().join('|') !== 'manifest.json|workspace.sqlite') throw new Error('files');
    const manifestFile = join(directory, 'manifest.json');
    if (regularFile(manifestFile, true)!.size > 2048) throw new Error('manifest');
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(manifestFile, 'utf8')));
    const file = join(directory, manifest.file);
    if (manifest.id !== id || regularFile(file, true)!.size !== manifest.bytes || hash(file) !== manifest.sha256) throw new Error('digest');
    const facts = databaseFacts(file);
    if (facts.schema !== manifest.schema || facts.pages !== manifest.pages || facts.revisions !== manifest.revisions) throw new Error('counts');
    return manifest;
  } catch { throw new WorkspaceFault('CORRUPT'); }
}

