import Database from 'better-sqlite3';
import { lstatSync, type BigIntStats } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pageSchema, pageTitle, uuid, type Page } from '../../contracts/pages';
import { storageLimits, WorkspaceFault } from '../../domain/pages';
import { pageDocument, reindex, searchPages, writeBlocks } from './documents';
import { blocksSchema, type Block } from '../../domain/document';
import { inspectVersion, migrate } from './migrations';

export class PageStore {
  readonly db: Database.Database;
  private readonly identity?: BigIntStats;
  constructor(private readonly file: string, existing = false) {
    this.db = new Database(file, { fileMustExist: existing, timeout: 2000 });
    try {
      if (file !== ':memory:') this.identity = lstatSync(file, { bigint: true });
      if (existing && inspectVersion(this.db) === 0) throw new WorkspaceFault('CORRUPT');
      migrate(this.db);
      const maxPages = Math.floor(storageLimits.bytes / Number(this.db.pragma('page_size', { simple: true })));
      if (Number(this.db.pragma('max_page_count = ' + maxPages, { simple: true })) > maxPages) throw new WorkspaceFault('LIMIT');
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = FULL');
    } catch (error) { this.db.close(); throw error; }
  }
  checkIdentity() {
    if (!this.identity) return;
    const current = lstatSync(this.file, { bigint: true });
    if (!current.isFile() || current.dev !== this.identity.dev || current.ino !== this.identity.ino) throw new WorkspaceFault('UNAVAILABLE');
  }
  close() { this.db.close(); }
  list(): Page[] {
    const rows = this.db.prepare(`SELECT id,title,parent_id AS parent,revision,sort_key AS sortKey
      FROM pages WHERE archived_at IS NULL ORDER BY parent_id,sort_key,id LIMIT ?`).all(storageLimits.pages + 1);
    if (rows.length > storageLimits.pages) throw new WorkspaceFault('CORRUPT');
    const pages = rows.map(row => pageSchema.parse(row));
    const children = new Map<string | null, string[]>();
    for (const page of pages) {
      const group = children.get(page.parent) ?? [];
      group.push(page.id);
      children.set(page.parent, group);
    }
    const reachable = [...children.get(null) ?? []];
    for (let i = 0; i < reachable.length; i++) reachable.push(...children.get(reachable[i]!) ?? []);
    if (reachable.length !== pages.length) throw new WorkspaceFault('CORRUPT');
    return pages;
  }
  private checkParent(parent: string | null) {
    if (parent !== null && (!uuid.safeParse(parent).success ||
      !this.db.prepare('SELECT 1 FROM pages WHERE id=? AND archived_at IS NULL').get(parent))) throw new WorkspaceFault('STALE');
  }
  private position(parent: string | null) {
    return this.db.prepare('SELECT coalesce(max(sort_key)+1,0) FROM pages WHERE parent_id IS ?').pluck().get(parent) as number;
  }
  private record(id: string) {
    if (Number(this.db.prepare('SELECT count(*) FROM revisions').pluck().get()) >= storageLimits.revisions) throw new WorkspaceFault('LIMIT');
    reindex(this.db, id);
    this.db.prepare(`INSERT INTO revisions SELECT ?,id,revision,
      json_object('title',title,'parent',parent_id,'sortKey',sort_key,'archived',archived_at),updated_at FROM pages WHERE id=?`).run(randomUUID(), id);
  }
  create(id: string, title: string, parent: string | null) {
    title = pageTitle.parse(title);
    uuid.parse(id);
    this.db.transaction(() => {
      const known = this.db.prepare('SELECT title,parent_id,revision,archived_at FROM pages WHERE id=?').get(id) as
        { title: string; parent_id: string | null; revision: number; archived_at: string | null } | undefined;
      if (known) {
        if (known.title === title && known.parent_id === parent && known.revision === 1 && known.archived_at === null) return;
        throw new WorkspaceFault('STALE');
      }
      this.checkParent(parent);
      if (Number(this.db.prepare('SELECT count(*) FROM pages').pluck().get()) >= storageLimits.pages) throw new WorkspaceFault('LIMIT');
      const now = new Date().toISOString();
      this.db.prepare(`INSERT INTO pages(id,parent_id,title,sort_key,created_at,updated_at,revision)
        VALUES(?,?,?,?,?,?,1)`).run(id, parent, title, this.position(parent), now, now);
      this.record(id);
    }).immediate();
  }
  private change(id: string, expected: number, edit: () => void) {
    this.db.transaction(() => {
      const result = this.db.prepare(`UPDATE pages SET revision=revision+1,updated_at=?
        WHERE id=? AND revision=? AND archived_at IS NULL`).run(new Date().toISOString(), id, expected);
      if (result.changes !== 1) throw new WorkspaceFault('STALE');
      edit();
      this.record(id);
    }).immediate();
  }
  readDocument(id: string) { return pageDocument(this.db, id); }
  search(query: string) { return searchPages(this.db, query); }
  saveDocument(id: string, revision: number, blocks: Block[], simulateFailure = false) {
    return this.db.transaction(() => {
      const current = this.readDocument(id);
      if (current.revision === revision + 1 && JSON.stringify(blocksSchema.parse(blocks)) === JSON.stringify(current.blocks)) return current.revision;
      this.change(id, revision, () => {
        writeBlocks(this.db, id, revision + 1, blocks);
        if (simulateFailure) throw new WorkspaceFault('UNAVAILABLE');
      });
      return revision + 1;
    }).immediate();
  }
  rename(id: string, revision: number, title: string) {
    const validated = pageTitle.parse(title);
    this.change(id, revision, () => { this.db.prepare('UPDATE pages SET title=? WHERE id=?').run(validated, id); });
  }
  move(id: string, revision: number, parent: string | null, before?: string | null) {
    this.change(id, revision, () => {
      this.checkParent(parent);
      const cycle = this.db.prepare(`WITH RECURSIVE ancestors(id) AS (
        SELECT ? UNION SELECT p.parent_id FROM pages p JOIN ancestors a ON p.id=a.id WHERE p.parent_id IS NOT NULL
      ) SELECT 1 FROM ancestors WHERE id=?`).get(parent, id);
      if (cycle) throw new WorkspaceFault('CYCLE');
      let position = this.position(parent);
      if (before) {
        const anchor = this.db.prepare('SELECT sort_key FROM pages WHERE id=? AND parent_id IS ? AND archived_at IS NULL').pluck().get(before, parent);
        if (typeof anchor !== 'number' || before === id) throw new WorkspaceFault('STALE');
        position = anchor;
        const siblings = this.db.prepare(`SELECT id,revision FROM pages WHERE parent_id IS ? AND id<>? AND sort_key>=?
          AND archived_at IS NULL ORDER BY sort_key DESC`).all(parent, id, anchor) as Pick<Page, 'id'|'revision'>[];
        for (const sibling of siblings) this.change(sibling.id, sibling.revision, () => {
          this.db.prepare('UPDATE pages SET sort_key=sort_key+1 WHERE id=?').run(sibling.id);
        });
      }
      this.db.prepare('UPDATE pages SET parent_id=?,sort_key=? WHERE id=?').run(parent, position, id);
    });
  }
  archive(id: string, revision: number) {
    this.change(id, revision, () => {
      if (this.db.prepare('SELECT 1 FROM pages WHERE parent_id=? AND archived_at IS NULL').get(id)) throw new WorkspaceFault('CHILDREN');
      this.db.prepare('UPDATE pages SET archived_at=updated_at WHERE id=?').run(id);
    });
  }
}
