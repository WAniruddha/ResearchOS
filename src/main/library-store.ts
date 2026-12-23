import { KnowledgeStore } from './knowledge-store';
import { AnnotationStore } from './annotation-store';
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readdirSync, renameSync } from 'node:fs';
import { basename, join } from 'node:path';
import { type ImportProgress, type PaperHit } from '../contracts/library';
import { metadata, PdfFault, pdfLimits, titleFromFile, type Metadata, restrictedPdfMarkers } from '../domain/library';
import { aborted, blobDirectory, blobName, checkedBlob, readBlobRange, removeManaged, stagePdf, type StagedPdf } from './pdf-files';
import { unpack, selectPaper } from '../infra/sqlite/paper-records';
import { regularFile } from './storage-paths';

export type ExtractPdf = (staged: StagedPdf, signal: AbortSignal, progress: (page: number, total: number) => void) => Promise<string[]>;
export class LibraryStore {
  readonly annotations: AnnotationStore;
  readonly knowledge: KnowledgeStore;
  private readonly directory: string;
  private verified = new Map<string, ReturnType<typeof checkedBlob>>();
  constructor(private readonly db: Database.Database, profile: string,
    private readonly newId: () => string = randomUUID, private readonly now: () => string = () => new Date().toISOString()) {
    this.directory = blobDirectory(profile);
    this.annotations = new AnnotationStore(db,this.directory,newId,now);
    this.knowledge = new KnowledgeStore(db,this.annotations,now);
    if (db.pragma('quick_check(1)', { simple: true }) !== 'ok' || db.pragma('foreign_key_check', { simple: true }) !== undefined) throw new PdfFault('UNAVAILABLE');
    for (const name of readdirSync(this.directory)) {
      if (/^stage-[0-9a-f-]{36}$/.test(name)) removeManaged(join(this.directory, name));
    }
  }
  list() { return this.db.prepare(selectPaper + ' WHERE s.archived_at IS NULL ORDER BY s.title COLLATE NOCASE,s.id').all().map(unpack); }
  private byId(id: string) {
    const row = this.db.prepare(selectPaper + ' WHERE s.id=? AND s.archived_at IS NULL').get(id);
    if (!row) throw new PdfFault('STALE'); return unpack(row);
  }
  private recordRevision(id: string, origin: 'import' | 'human' = 'human') {
    this.db.prepare(`INSERT INTO source_revisions SELECT id,revision,json_object('title',title,'authors',json(authors_json),
      'year',year,'doi',doi,'reading',reading,'verification',verification,'archived',archived_at),?,? FROM sources WHERE id=?`)
      .run(origin, this.now(), id);
  }
  private index(version: string) {
    this.db.prepare('INSERT INTO pdf_fts(rowid,body) SELECT rowid,text FROM source_pages WHERE version_id=?').run(version);
  }
  async import(path: string, signal: AbortSignal, extract: ExtractPdf, progress: (p: ImportProgress) => void) {
    const staged = await stagePdf(path, this.directory, signal, (done, total) => progress({ phase: 'copying', done, total }));
    const final = join(this.directory, blobName(staged.hash));
    let published = false;
    try {
      aborted(signal);
      const old = this.db.prepare('SELECT v.source_id AS id,v.id AS version,s.archived_at AS archived FROM source_versions v JOIN sources s ON s.id=v.source_id WHERE blob_hash=?').get(staged.hash) as { id: string; version: string; archived: string | null } | undefined;
      if (old) {
        checkedBlob(final, staged.size, staged.hash);
        if (old.archived) throw new PdfFault('ARCHIVED');
        return { paper: this.byId(old.id), duplicate: true };
      }
      // Orphans from an interrupted publish still occupy profile capacity.
      const files = readdirSync(this.directory).filter(name => /^[a-f0-9]{64}\.pdf$/.test(name));
      const exists = files.includes(blobName(staged.hash));
      const bytes = files.reduce((sum, name) => sum + regularFile(join(this.directory, name), true)!.size, 0);
      if (files.length + Number(!exists) > pdfLimits.sources || bytes + (exists ? 0 : staged.size) > pdfLimits.storage) {
        throw new PdfFault('LIMIT');
      }
      progress({ phase: 'extracting', done: 0, total: 0 });
      const pages = await extract(staged, signal, (done, total) => progress({ phase: 'extracting', done, total }));
      aborted(signal);
      if (!pages.length || pages.length > pdfLimits.pages || pages.some(p => typeof p !== 'string' || p.length > pdfLimits.pageText) ||
        pages.reduce((n, p) => n + p.length, 0) > pdfLimits.text) throw new PdfFault('LIMIT');
      if (pages.some(p => restrictedPdfMarkers.some(marker => p.includes(marker)))) throw new PdfFault('DENIED');
      const id = this.newId(), version = this.newId();
      this.db.transaction(() => {
        // A crash may have published the original just before the SQLite transaction committed.
        if (!exists) { renameSync(staged.temp, final); published = true; }
        checkedBlob(final, staged.size, staged.hash);
        if (process.platform !== 'win32') { const fd = openSync(this.directory, 'r'); try { fsyncSync(fd); } finally { closeSync(fd); } }
        this.db.prepare("INSERT INTO blobs VALUES(?,?,'application/pdf',?)").run(staged.hash, staged.size, 'blobs/' + blobName(staged.hash));
        this.db.prepare("INSERT INTO sources(id,title,authors_json,reading,verification) VALUES(?,?,'[]','unread','unverified')").run(id, titleFromFile(basename(path)));
        this.db.prepare('INSERT INTO source_versions VALUES(?,?,?,?,?)').run(version, id, staged.hash, pages.length, this.now());
        const insert = this.db.prepare('INSERT INTO source_pages VALUES(?,?,?,?)');
        pages.forEach((p, i) => insert.run(version, i, p, p ? 'text' : 'no-text'));
        this.recordRevision(id, 'import');
        this.index(version);
      }).immediate();
      published = false;
      return { paper: this.byId(id), duplicate: false };
    } finally { if (published) removeManaged(final); removeManaged(staged.temp); }
  }
  update(id: string, revision: number, input: Metadata) {
    const m = metadata.parse(input);
    try {
      this.db.transaction(() => {
        if (!this.db.prepare('UPDATE sources SET title=?,authors_json=?,year=?,doi=?,reading=?,verification=?,revision=revision+1 WHERE id=? AND revision=? AND archived_at IS NULL')
          .run(m.title, JSON.stringify(m.authors), m.year, m.doi, m.reading, m.verification, id, revision).changes) throw new PdfFault('STALE');
        this.recordRevision(id);
      }).immediate();
    } catch (e) { if (e instanceof Database.SqliteError && e.code === 'SQLITE_CONSTRAINT_UNIQUE') throw new PdfFault('CONFLICT'); throw e; }
    return this.byId(id);
  }
  archive(id: string, revision: number) {
    this.db.transaction(() => {
      const source = this.byId(id);
      if (revision !== source.revision) throw new PdfFault('STALE');
      this.db.prepare('DELETE FROM pdf_fts WHERE rowid IN (SELECT rowid FROM source_pages WHERE version_id=?)').run(source.version);
      this.db.prepare('UPDATE sources SET archived_at=?,revision=revision+1 WHERE id=?').run(this.now(), id);
      this.recordRevision(id);
    }).immediate(); return true as const;
  }
  search(query: string): PaperHit[] {
    const words = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 16);
    if (!words?.length) return [];
    const phrase = words.map(w => '"' + w + '"*').join(' AND ');
    return this.db.prepare(`SELECT id,title,page FROM (
      SELECT s.id,s.title,1 AS page,0 AS priority FROM sources s WHERE s.archived_at IS NULL AND instr(lower(s.title),lower(?))>0
      UNION ALL SELECT s.id,s.title,p.page_index+1,1 FROM pdf_fts f JOIN source_pages p ON p.rowid=f.rowid
      JOIN source_versions v ON v.id=p.version_id JOIN sources s ON s.id=v.source_id
      WHERE pdf_fts MATCH ? AND s.archived_at IS NULL) GROUP BY id,page ORDER BY min(priority),title,id,page LIMIT ?`)
      .all(query.trim(), phrase, pdfLimits.hits) as PaperHit[];
  }
  read(version: string, offset: number) {
    const result = this.db.prepare(selectPaper + ' WHERE v.id=? AND s.archived_at IS NULL').get(version);
    if (!result) throw new PdfFault('STALE');
    const record = unpack(result), path = join(this.directory, blobName(record.hash));
    if (!offset || !this.verified.has(record.hash)) this.verified.set(record.hash, checkedBlob(path, record.bytes, record.hash));
    return readBlobRange(path, offset, record.bytes, this.verified.get(record.hash)!);
  }
}
