import type Database from 'better-sqlite3';
import { blockText, blocksSchema, linkTargets, literalQuery, type Block } from '../../domain/document';
import { WorkspaceFault } from '../../domain/pages';
import type { Page } from '../../contracts/pages';

type Db = Database.Database;
export function readBlocks(db: Db, page: string): Block[] {
  const raw = db.prepare('SELECT content_json FROM blocks WHERE page_id=? ORDER BY order_key LIMIT 513').pluck().all(page) as string[];
  return blocksSchema.parse(raw.map(row => JSON.parse(row)));
}
export function writeBlocks(db: Db, page: string, revision: number, blocks: Block[]) {
  const checked = blocksSchema.parse(blocks);
  db.prepare('DELETE FROM blocks WHERE page_id=?').run(page);
  const insert = db.prepare('INSERT INTO blocks(id,page_id,order_key,content_json,revision) VALUES(?,?,?,?,?)');
  const link = db.prepare('INSERT INTO page_links(block_id,target) VALUES(?,?)');
  for (const [order, block] of checked.entries()) {
    insert.run(block.id, page, order, JSON.stringify(block), revision);
    for (const target of linkTargets(block)) link.run(block.id, target);
  }
  db.prepare('INSERT INTO document_revisions(page_id,revision,blocks_json) VALUES(?,?,?)').run(page, revision, JSON.stringify(checked));
}
export function reindex(db: Db, page: string) {
  const row = db.prepare('SELECT rowid,title,archived_at FROM pages WHERE id=?').get(page) as { rowid: number; title: string; archived_at: string | null };
  db.prepare('DELETE FROM search_fts WHERE rowid=?').run(row.rowid);
  if (!row.archived_at) {
    const body = readBlocks(db, page).map(blockText).join('\n');
    db.prepare('INSERT INTO search_fts(rowid,title,body) VALUES(?,?,?)').run(row.rowid, row.title, body);
  }
}
export function searchPages(db: Db, query: string) {
  const expression = literalQuery(query);
  if (!expression) return [];
  return db.prepare(`SELECT p.id,p.title FROM search_fts JOIN pages p ON p.rowid=search_fts.rowid
    WHERE search_fts MATCH ? AND p.archived_at IS NULL ORDER BY bm25(search_fts,5,1),p.sort_key,p.id LIMIT 40`)
    .all(expression) as Pick<Page, 'id' | 'title'>[];
}
export function pageDocument(db: Db, page: string) {
  const revision = db.prepare('SELECT revision FROM pages WHERE id=? AND archived_at IS NULL').pluck().get(page);
  if (typeof revision !== 'number') throw new WorkspaceFault('STALE');
  const backlinks = db.prepare(`SELECT DISTINCT p.id,p.title FROM page_links l JOIN blocks b ON b.id=l.block_id
    JOIN pages p ON p.id=b.page_id WHERE l.target=? AND p.archived_at IS NULL ORDER BY p.title,p.id`).all(page) as Pick<Page, 'id' | 'title'>[];
  return { id: page, revision, blocks: readBlocks(db, page), backlinks };
}

/** Replay the editor's materialised views on a private, verified-layout snapshot. */
export function verifyEditorSnapshot(db: Db) {
  const corrupt = () => { throw new WorkspaceFault('CORRUPT'); };
  try {
    const unexpected = db.prepare(`SELECT 1 FROM search_fts f LEFT JOIN pages p ON p.rowid=f.rowid WHERE p.id IS NULL
      UNION ALL SELECT 1 FROM document_revisions d LEFT JOIN revisions r ON r.page_id=d.page_id AND r.revision=d.revision
      WHERE r.id IS NULL LIMIT 1`).get();
    if (unexpected) corrupt();
    for (const row of db.prepare('SELECT blocks_json FROM document_revisions').pluck().iterate()) {
      if (typeof row !== 'string' || row.length > 262144 || !blocksSchema.safeParse(JSON.parse(row)).success) corrupt();
    }
    const pages = db.prepare(`SELECT p.id,p.title,p.revision,p.archived_at AS archived,f.rowid AS indexed,f.title AS indexedTitle,f.body
      FROM pages p LEFT JOIN search_fts f ON p.rowid=f.rowid`).all() as {
      id: string; title: string; revision: number; archived: string | null; indexed: number | null; indexedTitle: string | null; body: string | null;
    }[];
    const positions = db.prepare('SELECT id,order_key,revision FROM blocks WHERE page_id=? ORDER BY order_key');
    const targets = db.prepare('SELECT target FROM page_links WHERE block_id=? ORDER BY target');
    const history = db.prepare('SELECT blocks_json FROM document_revisions WHERE page_id=? ORDER BY revision DESC LIMIT 1').pluck();
    for (const page of pages) {
      const blocks = readBlocks(db, page.id);
      const rows = positions.all(page.id) as { id: string; order_key: number; revision: number }[];
      for (const [i, block] of blocks.entries()) {
        const row = rows[i]!;
        if (row.id !== block.id || row.order_key !== i || row.revision > page.revision ||
          JSON.stringify(targets.pluck().all(block.id)) !== JSON.stringify(linkTargets(block).sort())) corrupt();
      }
      if ((history.get(page.id) ?? '[]') !== JSON.stringify(blocks)) corrupt();
      if (page.archived ? page.indexed !== null :
        page.indexed === null || page.title !== page.indexedTitle || page.body !== blocks.map(blockText).join('\n')) corrupt();
    }
    // SQLite's FTS integrity command also compares the posting lists with its stored content.
    db.pragma('query_only = OFF');
    try { db.prepare("INSERT INTO search_fts(search_fts) VALUES('integrity-check')").run(); }
    finally { db.pragma('query_only = ON'); }
  } catch { throw new WorkspaceFault('CORRUPT'); }
}
