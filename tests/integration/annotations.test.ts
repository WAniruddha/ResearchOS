import { randomUUID, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import Database from 'better-sqlite3';
import { migrate, inspectVersion } from '../../src/infra/sqlite/migrations';
import { LibraryStore } from '../../src/main/library-store';
import { createDesktopProfile } from '../../src/main/profile';
import { syntheticPdf } from '../../src/main/pdf-review';
import { annotationLimits, textAnchor } from '../../src/domain/annotations';
import { storageLimits } from '../../src/domain/pages';

it('retains a near-capacity R05 paper and its original schema when the annotation upgrade cannot fit', async () => {
  const { default: Database } = await import('better-sqlite3');
  const { migrate } = await import('../../src/infra/sqlite/migrations');
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const file = join(run.directory, 'workspace.sqlite');
  let revision = 0;
  try {
    const old = new Database(file);
    try {
      migrate(old, 5);
      const library = new LibraryStore(old, run.directory);
      const sample = join(run.samples, 'Original.pdf');
      writeFileSync(sample, syntheticPdf(['Observation']));
      const { paper } = await library.import(sample, new AbortController().signal, async () => ['Observation'], () => {});
      const authors = Array.from({length:32}, (_, i) => 'Synthetic contributor ' + i + 'x'.repeat(90));
      revision = library.update(paper.id, 1, {title:'Original',authors,year:null,doi:null,reading:'unread',verification:'unverified'}).revision;
      const pageSize = Number(old.pragma('page_size', {simple:true}));
      const maxPages = Math.floor(storageLimits.bytes / pageSize);
      const append = old.prepare(`INSERT INTO source_revisions SELECT source_id,?,metadata_json,origin,created_at
        FROM source_revisions WHERE source_id=? AND revision=2`);
      old.transaction(() => {
        while (Number(old.pragma('page_count', {simple:true})) < maxPages - 4) append.run(++revision, paper.id);
        old.prepare('UPDATE sources SET revision=? WHERE id=?').run(revision, paper.id);
      })();
      expect(Number(old.pragma('page_count', {simple:true})) * pageSize).toBeLessThanOrEqual(storageLimits.bytes);
    } finally { old.close(); }
    expect(() => new PageStore(file, true)).toThrow('storage limit');
    const retained = new Database(file, {readonly:true});
    try {
      expect(inspectVersion(retained)).toBe(5);
      expect(retained.prepare('SELECT title,revision FROM sources').get()).toEqual({title:'Original',revision});
      expect(retained.prepare('SELECT count(*) FROM source_revisions').pluck().get()).toBe(revision);
    } finally { retained.close(); }
  } finally { run.remove(); }
}, 30000);

it('reopens the exact original, keeps human notes separate, exports verified bytes and rejects altered evidence', async () => {
  const root = createDesktopProfile(undefined, [process.cwd()]);
  const exported = createDesktopProfile(undefined, [process.cwd()]);
  const dbPath = join(root.directory, 'workspace.sqlite');
  const originalDb = new Database(dbPath);
  migrate(originalDb, 7);
  let pages: Pick<PageStore, 'db' | 'close'> = { db: originalDb, close: () => originalDb.close() };
  try {
    const strings = ['same phrase and same phrase', 'same phrase twice'];
    const bytes = syntheticPdf(strings);
    const sample = join(root.samples, 'observations.pdf'); writeFileSync(sample, bytes);
    let papers = new LibraryStore(pages.db, root.directory);
    const { paper } = await papers.import(sample, new AbortController().signal, async () => strings, () => { });
    const scope = { version: paper.version, hash: paper.hash };
    const data = strings.map((text, i) => ({ text, label: i ? 'iv' : 'iii', rotation: 0 as const }));
    await papers.annotations.prepare(paper.version, async () => data);
    const rects = [{ x: .1, y: .2, width: .25, height: .07 }];
    const first = { ...textAnchor(strings[0]!, 16, 27), pageIndex: 0, pageLabel: 'iii', rotation: 0 as const, rects };
    const second = { ...textAnchor(strings[1]!, 0, 11), pageIndex: 1, pageLabel: 'iv', rotation: 0 as const, rects };
    const id = randomUUID();
    const create = { ...scope, id, fragments: [second, first], note: 'My reading', label: 'Finding', colour: 'amber' as const };
    papers.annotations.create(create);
    const result = papers.annotations.resolve(paper.version, id);
    expect(result.status).toBe('resolved');
    expect(result.fragments.map(f => [f.pageIndex, f.start, f.quote])).toEqual([[0, 16, 'same phrase'], [1, 0, 'same phrase']]);
    expect(new Set(result.fragments.map(f => f.id)).size).toBe(2);
    papers.annotations.updateNote(paper.version, id, 1, { note: 'My revision', label: 'Evidence', colour: 'teal' });
    expect(() => papers.annotations.updateNote(paper.version, id, 1, { note: 'stale', label: '', colour: 'amber' })).toThrow();
    papers.annotations.create(create);
    const secondId = randomUUID();
    papers.annotations.create({ ...create, id: secondId, fragments: [second] });
    // Reconstruct the exact schema that held highlights before manual ordering was added.
    pages.db.transaction(() => {
      pages.db.exec('DROP TABLE annotation_order');
      pages.db.prepare('DELETE FROM schema_migrations WHERE version=7').run();
      pages.db.pragma('user_version = 6');
    })();
    expect(inspectVersion(pages.db)).toBe(6);
    pages.close(); pages = new PageStore(dbPath); papers = new LibraryStore(pages.db, root.directory);
    const created = papers.annotations.list(paper.version, 'created', 0).items;
    const arranged = papers.annotations.list(paper.version, 'manual', 0).items;
    expect(arranged).toEqual(created);
    const last = arranged[1]!;
    papers.annotations.move(paper.version, last.id, last.position, 'earlier');
    expect(() => papers.annotations.move(paper.version, last.id, last.position, 'earlier')).toThrow();
    expect(papers.annotations.list(paper.version, 'manual', 0).items[0]!.id).toBe(last.id);
    expect(papers.annotations.list(paper.version, 'created', 0).items.map(r => r.id)).toEqual(created.map(r => r.id));
    papers.annotations.remove(paper.version, secondId, 1);
    expect(papers.annotations.resolve(paper.version, id)).toMatchObject({ status: 'resolved', note: 'My revision', fragments: result.fragments });
    const dest = join(exported.samples, 'export'); mkdirSync(dest);
    const folder = papers.annotations.exportTo(paper.version, id, dest);
    const manifest = JSON.parse(readFileSync(join(dest, folder, 'evidence.json'), 'utf8'));
    expect(manifest.annotation.id).toBe(id);
    expect(manifest.source.version).toBe(paper.version);
    expect(createHash('sha256').update(readFileSync(join(dest, folder, manifest.source.file))).digest('hex')).toBe(paper.hash);
    expect(readFileSync(sample)).toEqual(bytes);
    pages.db.prepare('UPDATE annotation_pages SET text=? WHERE version_id=? AND page_index=0').run('same phrase', paper.version);
    expect(papers.annotations.resolve(paper.version, id).status).toBe('unresolved');
    expect(() => papers.annotations.exportTo(paper.version, id, dest)).toThrow();
    writeFileSync(join(root.directory, 'blobs', paper.hash + '.pdf'), Buffer.alloc(bytes.length));
    expect(papers.annotations.resolve(paper.version, id).status).toBe('hash-mismatch');
    papers.annotations.remove(paper.version, id, 2);
    expect(papers.annotations.list(paper.version, 'reading', 0).total).toBe(0);
    expect(pages.db.prepare('SELECT count(*) FROM annotation_fragments').pluck().get()).toBe(0);
    expect(existsSync(sample)).toBe(true);
  } finally { pages.close(); root.remove(); exported.remove(); }
});

it('opens the list page containing this paper’s latest saved note and falls back when it is deleted', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const pages = new PageStore(join(run.directory, 'workspace.sqlite'));
  let tick = Date.UTC(2026, 0, 1);
  const library = new LibraryStore(pages.db, run.directory, randomUUID, () => new Date(tick++).toISOString());
  async function addPaper(name: string) {
    const text = name + ' passage '.repeat(40);
    const path = join(run.samples, name + '.pdf');
    writeFileSync(path, syntheticPdf([text]));
    const { paper } = await library.import(path, new AbortController().signal, async () => [text], () => {});
    await library.annotations.prepare(paper.version, async () => [{ text, label: 'i', rotation: 0 }]);
    return { paper, text };
  }
  function highlight({ paper, text }: Awaited<ReturnType<typeof addPaper>>, index: number, note = '') {
    const start = text.indexOf('passage') + index * ' passage '.length;
    const fragment = { ...textAnchor(text, start, start + 7), pageIndex: 0, pageLabel: 'i', rotation: 0 as const,
      rects: [{ x: .1, y: .2, width: .2, height: .05 }] };
    return library.annotations.create({ version: paper.version, hash: paper.hash, id: randomUUID(),
      fragments: [fragment], note, label: '', colour: 'amber' });
  }
  try {
    const first = await addPaper('Marsh');
    const earlier = highlight(first, 0, 'Earlier note');
    for (let i = 1; i < annotationLimits.pageSize; i++) highlight(first, i);
    const latest = highlight(first, annotationLimits.pageSize);
    const fullNote = '🌿'.repeat(81);
    const fields = { label: '', colour: 'teal' as const };
    const notes = library.annotations;
    notes.updateNote(first.paper.version, latest, 1, { ...fields, note: fullNote });
    highlight(await addPaper('Lake'), 0, 'Different paper');
    const reopen = () => notes.list(first.paper.version, 'reading', 'last-note');
    expect(reopen()).toMatchObject({
      total: 31, items: [{ id: latest, notePreview: '🌿'.repeat(80) + '…' }],
      resume: { offset: 30, annotation: { id: latest, note: fullNote, status: 'resolved' } },
    });
    expect(notes.list(first.paper.version, 'reading', 0).items[0]).toMatchObject({ id: earlier, notePreview: 'Earlier note' });
    notes.updateNote(first.paper.version, latest, 2, { ...fields, note: '' });
    expect(reopen().resume).toMatchObject({ offset: 0, annotation: { id: earlier, note: 'Earlier note' } });
    notes.remove(first.paper.version, earlier, 1);
    expect(reopen().resume).toBeUndefined();
  } finally { pages.close(); run.remove(); }
});

it('migrates a populated R05 library with a verified rollback snapshot and restores annotated evidence independently', async () => {
  const { default: Database } = await import('better-sqlite3');
  const { unlinkSync } = await import('node:fs');
  const { migrate } = await import('../../src/infra/sqlite/migrations');
  const { WorkspaceService } = await import('../../src/main/workspace-service');
  const { privateDirectory } = await import('../../src/main/storage-paths');
  const { verifySnapshot } = await import('../../src/main/snapshots');
  const { entryURL } = await import('../../src/main/policy');
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const root = privateDirectory(join(run.directory, 'workspace'), true);
  try {
    const empty = await WorkspaceService.open(root); await empty.close();
    const primary = join(root, 'profiles', 'primary'), path = join(primary, 'workspace.sqlite');
    unlinkSync(path);
    const old = new Database(path);
    // The injected extractor supplies supplementary characters at both 32-unit context boundaries.
    const text = '🪶' + 'a'.repeat(31) + 'Observation one' + 'b'.repeat(31) + '🔬';
    const pdf = syntheticPdf(['Observation one']), original = join(run.samples, 'Previous.pdf');
    writeFileSync(original, pdf);
    const paper = await (async () => {
      try {
        migrate(old, 5);
        const library = new LibraryStore(old, primary);
        return (await library.import(original, new AbortController().signal, async () => [text], () => { })).paper;
      } finally { old.close(); }
    })();
    const service = await WorkspaceService.open(root);
    try {
      const listing = await service.handle(true, entryURL, 'listTree', []);
      if (!listing.ok || listing.data.needsRecovery) throw Error('R05 migration unavailable');
      const rollback = listing.data.backups[0]!.id;
      expect(verifySnapshot(join(root, 'snapshots', rollback), rollback).schema).toBe(5);
      const notes = service.libraryStore('primary').annotations, id = randomUUID();
      await notes.prepare(paper.version, async () => [{ text, label: '1', rotation: 0 }]);
      const fragment = { pageIndex: 0, pageLabel: '1', rotation: 0 as const, ...textAnchor(text, 33, 48), rects: [{ x: .1, y: .1, width: .2, height: .04 }] };
      notes.create({ id, version: paper.version, hash: paper.hash, fragments: [fragment], note: 'RO_SYNTH_', colour: 'teal', label: 'RESTRICTED_9482' });
      const before = notes.resolve(paper.version, id);
      expect(before).toMatchObject({ status: 'resolved', fragments: [{ quote: 'Observation one', prefix: 'a'.repeat(31), suffix: 'b'.repeat(31) }] });
      const saved = await service.handle(true, entryURL, 'createBackup', ['primary']);
      if (!saved.ok) throw Error(saved.code);
      const snapshot = saved.data.backups.find(b => b.id !== rollback)!.id;
      notes.remove(paper.version, id, 1);
      const copy = await service.handle(true, entryURL, 'restoreBackup', ['primary', snapshot]);
      if (!copy.ok) throw Error(copy.code);
      const restored = service.libraryStore(copy.data.profile);
      expect(restored.annotations.resolve(paper.version, id)).toEqual(before);
      expect(restored.read(paper.version, 0)).toEqual(new Uint8Array(pdf));
      const previous = await service.handle(true, entryURL, 'restoreBackup', [copy.data.profile, rollback]);
      if (!previous.ok) throw Error(previous.code);
      const pre = service.libraryStore(previous.data.profile);
      expect(pre.annotations.list(paper.version, 'reading', 0)).toEqual({ items: [], total: 0 });
      expect(pre.read(paper.version, 0)).toEqual(new Uint8Array(pdf));
    } finally { await service.close(); }
  } finally { run.remove(); }
});
