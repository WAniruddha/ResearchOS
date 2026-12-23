import type Database from 'better-sqlite3';
import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, isAbsolute, sep } from 'node:path';
import { type AnnotationSummary, type CreateAnnotation, type Annotation } from '../contracts/annotations';
import { annotationLimits, extractionVersion, noteFields, orderedFragments, verifiedPage, type AnnotationOrder, type NoteFields, type VerifiedPage } from '../domain/annotations';
import { PdfFault, pdfLimits } from '../domain/library';
import { fragmentsMatch, readAnnotation } from '../infra/sqlite/annotation-records';
import { selectPaper, unpack } from '../infra/sqlite/paper-records';
import { blobName, checkedBlob, type StagedPdf } from './pdf-files';
import { checkedDirectory } from './profile';

function validateNote(fields: NoteFields) {
  if (!noteFields.safeParse(fields).success) throw new PdfFault('DENIED');
}
function inside(root: string, candidate: string) {
  const part = relative(root, candidate);
  return !part || (!isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep));
}

export class AnnotationStore {
  constructor(private readonly db: Database.Database, private readonly directory: string, private readonly newId: () => string, private readonly now: () => string) { }
  private source(version: string) {
    const row = this.db.prepare(selectPaper + ' WHERE v.id=? AND s.archived_at IS NULL').get(version);
    if (!row) throw new PdfFault('STALE');
    return unpack(row);
  }
  original(version: string) {
    const paper = this.source(version);
    return { temp: join(this.directory, blobName(paper.hash)), size: paper.bytes, hash: paper.hash };
  }
  hasPages(version: string) {
    this.source(version);
    return !!this.db.prepare('SELECT 1 FROM annotation_pages WHERE version_id=? LIMIT 1').get(version);
  }
  async prepare(version: string, extract: (file: StagedPdf) => Promise<VerifiedPage[]>) {
    if (this.hasPages(version)) return;
    const file = this.original(version);
    checkedBlob(file.temp, file.size, file.hash);
    const pages = await extract(file);
    if (pages.length !== this.source(version).pages || pages.reduce((n, p) => n + p.text.length, 0) > pdfLimits.text) throw new PdfFault('ANCHOR');
    const insert = this.db.prepare('INSERT INTO annotation_pages VALUES(?,?,?,?,?,?)');
    this.db.transaction(() => {
      if (this.hasPages(version)) return;
      for (const [i, page] of pages.entries()) {
        if (!verifiedPage.safeParse(page).success) throw new PdfFault('DENIED');
        insert.run(version, i, page.text, page.label, page.rotation, extractionVersion);
      }
    }).immediate();
  }
  create(input: CreateAnnotation) {
    const { id, version, hash, note, label, colour } = input;
    validateNote({ note, label, colour });
    const source = this.original(version);
    if (hash !== source.hash) throw new PdfFault('SOURCE');
    try { checkedBlob(source.temp, source.size, hash); } catch { throw new PdfFault('SOURCE'); }
    const fragments = orderedFragments(input.fragments), first = fragments[0]!;
    return this.db.transaction(() => {
      if (!fragmentsMatch(this.db, version, fragments)) throw new PdfFault('ANCHOR');
      if (this.db.prepare('SELECT 1 FROM annotations WHERE id=?').get(id)) {
        const saved = readAnnotation(this.db, version, id);
        if (saved.hash !== hash || saved.fragments.length !== fragments.length || saved.fragments.some((f, i) => {
          const other = fragments[i]!;
          return f.pageIndex !== other.pageIndex || f.start !== other.start || f.end !== other.end || f.rotation !== other.rotation ||
            JSON.stringify(f.rects) !== JSON.stringify(other.rects);
        })) throw new PdfFault('STALE');
        return id;
      }
      const used = this.db.prepare('SELECT count(*) FROM annotation_fragments').pluck().get() as number;
      if (used + fragments.length > annotationLimits.profileFragments) throw new PdfFault('LIMIT');
      const created = this.now();
      this.db.prepare(`INSERT INTO annotations(id,version_id,source_hash,extraction,created_at,first_page,first_offset,first_y,first_x)
        VALUES(?,?,?,?,?,?,?,?,?)`).run(id, version, hash, extractionVersion, created, first.pageIndex, first.start, first.rects[0]!.y, first.rects[0]!.x);
      const insert = this.db.prepare('INSERT INTO annotation_fragments VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
      fragments.forEach((f, i) => insert.run(this.newId(), id, i, f.pageIndex, f.pageLabel, f.rotation, f.start, f.end, f.quote, f.prefix, f.suffix, JSON.stringify(f.rects)));
      this.db.prepare('INSERT INTO annotation_notes(annotation_id,body,label,colour,revision,updated_at) VALUES(?,?,?,?,1,?)').run(id, note, label, colour, created);
      this.db.prepare('INSERT INTO annotation_order(annotation_id) VALUES(?)').run(id);
      return id;
    }).immediate();
  }
  list(version: string, order: AnnotationOrder, requestedOffset: number | 'last-note' | { annotation: string }) {
    this.source(version);
    const by = { reading: 'a.first_page,a.first_offset,a.first_y,a.first_x,a.id', created: 'a.created_at,a.id', manual: 'm.position' }[order];
    let offset = 0;
    let resume: { offset: number; annotation: Annotation } | undefined;
    if (typeof requestedOffset !== 'number') {
      const target = requestedOffset === 'last-note' ? null : requestedOffset.annotation;
      const condition = target ? 'ranked.id=?' : "trim(n.body, char(9,10,13,32))<>''";
      const latest = this.db.prepare(`SELECT ranked.id,ranked.idx FROM (
        SELECT a.id,row_number() OVER (ORDER BY ${by})-1 AS idx FROM annotations a
        JOIN annotation_order m ON m.annotation_id=a.id WHERE a.version_id=?
      ) ranked JOIN annotation_notes n ON n.annotation_id=ranked.id
      WHERE ${condition} ORDER BY n.updated_at DESC,ranked.id LIMIT 1`).get(version, ...(target ? [target] : [])) as { id: string; idx: number } | undefined;
      if (target && !latest) throw new PdfFault('ANCHOR');
      if (latest) {
        offset = Math.floor(latest.idx / annotationLimits.pageSize) * annotationLimits.pageSize;
        resume = { offset, annotation: this.resolve(version, latest.id) };
      }
    } else offset = requestedOffset;
    const items = this.db.prepare(`SELECT a.id,a.created_at AS createdAt,n.label,n.colour,f.page_label AS pageLabel,m.position,
      CASE WHEN length(n.body)>@preview THEN substr(n.body,1,@preview)||'…' ELSE n.body END AS notePreview,
      substr(f.quote,1,80) AS preview,(SELECT count(*) FROM annotation_fragments WHERE annotation_id=a.id) AS count
      FROM annotations a JOIN annotation_notes n ON n.annotation_id=a.id JOIN annotation_fragments f ON f.annotation_id=a.id AND f.position=0
      JOIN annotation_order m ON m.annotation_id=a.id WHERE a.version_id=@version ORDER BY `+ by + ' LIMIT @size OFFSET @offset')
      .all({ preview: annotationLimits.notePreview, version, size: annotationLimits.pageSize, offset }) as AnnotationSummary[];
    const total = this.db.prepare('SELECT count(*) FROM annotations WHERE version_id=?').pluck().get(version) as number;
    return { items, total, ...(resume && { resume }) };
  }
  move(version: string, id: string, position: number, direction: 'earlier' | 'later') {
    this.source(version);
    const positions = 'SELECT m.position, m.annotation_id AS id FROM annotation_order m JOIN annotations a ON a.id=m.annotation_id WHERE a.version_id=?';
    return this.db.transaction(() => {
      if (!this.db.prepare(positions + ' AND a.id=? AND m.position=?').get(version, id, position)) throw new PdfFault('STALE');
      const adjacent = direction === 'earlier' ? ' AND m.position < ? ORDER BY m.position DESC' : ' AND m.position > ? ORDER BY m.position';
      const neighbour = this.db.prepare(positions + adjacent + ' LIMIT 1').get(version, position) as { position: number; id: string } | undefined;
      if (neighbour) {
        this.db.prepare('DELETE FROM annotation_order WHERE position IN (?,?)').run(position, neighbour.position);
        this.db.prepare('INSERT INTO annotation_order(position,annotation_id) VALUES(?,?),(?,?)').run(neighbour.position, id, position, neighbour.id);
      }
      return true as const;
    }).immediate();
  }
  resolve(version: string, id: string): Annotation {
    const source = this.original(version), record = readAnnotation(this.db, version, id);
    if (!existsSync(source.temp)) return { ...record, status: 'missing-original' };
    try { checkedBlob(source.temp, source.size, record.hash); } catch { return { ...record, status: 'hash-mismatch' }; }
    if (source.hash !== record.hash) return { ...record, status: 'hash-mismatch' };
    return { ...record, status: record.extraction === extractionVersion && fragmentsMatch(this.db, version, record.fragments) ? 'resolved' : 'unresolved' };
  }
  updateNote(version: string, id: string, revision: number, fields: NoteFields) {
    this.source(version); validateNote(fields);
    const changed = this.db.prepare(`UPDATE annotation_notes SET body=?,label=?,colour=?,updated_at=?,revision=revision+1
      WHERE annotation_id=? AND revision=? AND EXISTS(SELECT 1 FROM annotations WHERE id=? AND version_id=?)`)
      .run(fields.note, fields.label, fields.colour, this.now(), id, revision, id, version).changes;
    if (!changed) throw new PdfFault('STALE');
    return revision + 1;
  }
  remove(version: string, id: string, revision: number) {
    this.source(version);
    if (!this.db.prepare(`DELETE FROM annotations WHERE id=? AND version_id=? AND
      EXISTS(SELECT 1 FROM annotation_notes WHERE annotation_id=? AND revision=?)`).run(id, version, id, revision).changes) throw new PdfFault('STALE');
    return true as const;
  }
  exportTo(version: string, id: string, parent: string) {
    const annotation = this.resolve(version, id);
    if (annotation.status !== 'resolved') throw new PdfFault(annotation.status === 'unresolved' ? 'ANCHOR' : 'SOURCE');
    const destination = checkedDirectory(parent), profile = dirname(this.directory);
    const managed = basename(dirname(profile)) === 'profiles' ? dirname(dirname(profile)) : profile;
    if (inside(managed, destination) || inside(process.cwd(), destination) || /(?:^|[\W_])restricted(?:[\W_]|$)/i.test(destination)) throw new PdfFault('DENIED');
    const paper = this.source(version);
    const temp = mkdtempSync(join(destination, '.researchos-evidence-'));
    const folder = 'ResearchOS-evidence-' + id + '-' + basename(temp).slice(-6);
    try {
      checkedBlob(join(this.directory, blobName(paper.hash)), paper.bytes, paper.hash, join(temp, 'original.pdf'));
      const record = { format: 'ResearchOS annotation evidence', formatVersion: 1, source: { ...paper, file: 'original.pdf' }, annotation };
      writeFileSync(join(temp, 'evidence.json'), JSON.stringify(record, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      if (existsSync(join(destination, folder))) throw new PdfFault('UNAVAILABLE');
      renameSync(temp, join(destination, folder)); return folder;
    } finally { if (existsSync(temp)) rmSync(temp, { recursive: true }); }
  }
}
