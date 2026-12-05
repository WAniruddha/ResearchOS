import type Database from 'better-sqlite3';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { selectPaper, unpack } from '../infra/sqlite/paper-records';
import { pdfLimits } from '../domain/library';
import { WorkspaceFault } from '../domain/pages';
import { blobName, checkedBlob } from './pdf-files';
import { privateDirectory } from './storage-paths';

export type BlobFact = { hash: string; size: number };
export function pdfFacts(db: Database.Database, schema: number): BlobFact[] {
  const rows = db.prepare(selectPaper).all().map(unpack);
  if (rows.length > pdfLimits.sources || rows.reduce((n, r) => n + r.bytes, 0) > pdfLimits.storage ||
    rows.length !== db.prepare('SELECT count(*) FROM blobs').pluck().get() || rows.length !== db.prepare('SELECT count(*) FROM sources').pluck().get()) throw new WorkspaceFault('CORRUPT');
  if (schema >= 5 && db.prepare(`SELECT 1 FROM sources s WHERE s.revision IS NOT (SELECT max(revision) FROM source_revisions WHERE source_id=s.id)
    OR (SELECT metadata_json FROM source_revisions WHERE source_id=s.id AND revision=s.revision) IS NOT
      json_object('title',s.title,'authors',json(s.authors_json),'year',s.year,'doi',s.doi,'reading',s.reading,'verification',s.verification,'archived',s.archived_at)
    OR (SELECT max(revision)-min(revision)+1<>count(*) FROM source_revisions WHERE source_id=s.id)
    OR (SELECT min(revision) FROM source_revisions WHERE source_id=s.id)>1 AND (SELECT origin FROM source_revisions WHERE source_id=s.id ORDER BY revision LIMIT 1)<>'migration' LIMIT 1`).get()) throw new WorkspaceFault('CORRUPT');
  if (db.prepare(`SELECT 1 FROM source_versions v LEFT JOIN source_pages p ON p.version_id=v.id GROUP BY v.id
    HAVING count(p.rowid)<>v.page_count OR min(p.page_index)<>0 OR max(p.page_index)<>v.page_count-1 OR max(length(p.text))>?
    OR sum(length(p.text))>? LIMIT 1`).get(pdfLimits.pageText, pdfLimits.text) ||
    db.prepare(`SELECT 1 FROM source_pages p JOIN source_versions v ON v.id=p.version_id JOIN sources s ON s.id=v.source_id
    LEFT JOIN pdf_fts f ON f.rowid=p.rowid WHERE (p.text='' AND p.extraction_status<>'no-text') OR (p.text<>'' AND p.extraction_status<>'text')
    OR (s.archived_at IS NULL AND f.body IS NOT p.text) OR (s.archived_at IS NOT NULL AND f.rowid IS NOT NULL) LIMIT 1`).get() ||
    db.prepare('SELECT 1 FROM pdf_fts f LEFT JOIN source_pages p ON p.rowid=f.rowid WHERE p.rowid IS NULL LIMIT 1').get()) throw new WorkspaceFault('CORRUPT');
  return rows.map(r => ({ hash: r.hash, size: r.bytes }));
}
export function snapshotBlobs(rows: BlobFact[], source: string, destination?: string, strict = false) {
  if (!rows.length) return;
  const dir = privateDirectory(join(privateDirectory(source), 'blobs'));
  const out = destination ? privateDirectory(join(privateDirectory(destination), 'blobs'), true) : undefined;
  if (strict && readdirSync(dir).length !== rows.length) throw new WorkspaceFault('CORRUPT');
  for (const { hash, size } of rows) {
    const name = blobName(hash);
    checkedBlob(join(dir, name), size, hash, out ? join(out, name) : undefined);
  }
}
