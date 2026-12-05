import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import { LibraryStore } from '../../src/main/library-store';
import { createDesktopProfile } from '../../src/main/profile';

it('deduplicates original bytes, preserves edited metadata, indexes page locations and rolls back incomplete imports', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const pages = new PageStore(join(run.directory, 'workspace.sqlite'));
  try {
    const store = new LibraryStore(pages.db, run.directory);
    const path = join(run.samples, 'fixture.pdf');
    const original = Buffer.from('%PDF-1.7\nSynthetic parser fixture\n%%EOF\n');
    writeFileSync(path, original);
    const signal = new AbortController().signal;
    await expect(store.import(path, signal, async () => { throw Error('Interrupted parser'); }, () => { })).rejects.toThrow();
    expect(readdirSync(join(run.directory, 'blobs'))).toEqual([]);
    const result = await store.import(path, signal, async () => ['First', 'Estuary census'], () => { });
    expect(result.paper.hash).toBe(createHash('sha256').update(original).digest('hex'));
    const { id, revision, version } = result.paper;
    expect(store.read(version, 0)).toEqual(new Uint8Array(original));
    const updated = store.update(id, revision, { title: 'Census', authors: ['A. Field'], year: null, doi: null, verification: 'verified', reading: 'read' });
    const duplicate = await store.import(path, signal, async () => { throw Error('Duplicate parsed'); }, () => { });
    expect(duplicate).toEqual({ paper: updated, duplicate: true });
    expect(store.search('estuary')).toEqual([{ id, title: 'Census', page: 2 }]);
    expect(readFileSync(path)).toEqual(original);
    expect(readdirSync(join(run.directory, 'blobs'))).toEqual([result.paper.hash + '.pdf']);
    store.archive(id, updated.revision);
    expect(store.search('estuary')).toEqual([]);
  } finally { pages.close(); run.remove(); }
});

it('cleans a partial streamed copy on cancellation and rejects swapped, linked and oversized inputs', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]), pages = new PageStore(join(run.directory, 'workspace.sqlite'));
  try {
    const store = new LibraryStore(pages.db, run.directory), path = join(run.samples, 'bounded.pdf');
    const { openSync, closeSync, ftruncateSync, linkSync, unlinkSync } = await import('node:fs');
    const { pdfLimits } = await import('../../src/domain/library');
    writeFileSync(path, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(pdfLimits.chunk * 3)]));
    const controller = new AbortController();
    await expect(store.import(path, controller.signal, async () => ['unused'], p => { if (p.phase === 'copying' && p.done) controller.abort(); })).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(store.list()).toEqual([]); expect(readdirSync(join(run.directory, 'blobs'))).toEqual([]);
    const linked = join(run.samples, 'linked.pdf'); linkSync(path, linked);
    await expect(store.import(linked, new AbortController().signal, async () => ['unused'], () => { })).rejects.toMatchObject({ code: 'DENIED' });
    unlinkSync(linked);
    const fd = openSync(path, 'r+'); try { ftruncateSync(fd, pdfLimits.bytes + 1); } finally { closeSync(fd); }
    await expect(store.import(path, new AbortController().signal, async () => ['unused'], () => { })).rejects.toMatchObject({ code: 'LIMIT' });
    writeFileSync(path, '%PDF-synthetic\n%%EOF');
    const changed = await store.import(path, new AbortController().signal, async () => ['census'], () => { });
    const blob = join(run.directory, 'blobs', changed.paper.hash + '.pdf');
    writeFileSync(blob, '%PDF-corrupted\n%%EOF');
    expect(() => store.read(changed.paper.version, 0)).toThrow();
    expect(readFileSync(path, 'utf8')).toBe('%PDF-synthetic\n%%EOF');
  } finally { pages.close(); run.remove(); }
});

it('restores original bytes and search independently and rejects a tampered snapshot', async () => {
  const { WorkspaceService } = await import('../../src/main/workspace-service');
  const { privateDirectory } = await import('../../src/main/storage-paths');
  const { entryURL } = await import('../../src/main/policy');
  const run = createDesktopProfile(undefined, [process.cwd()]), root = privateDirectory(join(run.directory, 'workspace'), true);
  const service = await WorkspaceService.open(root);
  try {
    const file = join(run.samples, 'backup.pdf'), buffer = Buffer.from('%PDF-original synthetic bytes\n%%EOF');
    writeFileSync(file, buffer);
    const store = service.libraryStore('primary'), r = await store.import(file, new AbortController().signal, async () => ['Tideline sample'], () => { });
    const backup = await service.handle(true, entryURL, 'createBackup', ['primary']);
    if (!backup.ok) throw Error(backup.code);
    const snapshot = backup.data.backups[0]!.id;
    const restored = await service.handle(true, entryURL, 'restoreBackup', ['primary', snapshot]);
    if (!restored.ok) throw Error(restored.code);
    const copy = service.libraryStore(restored.data.profile);
    expect(copy.search('tideline')).toHaveLength(1);
    expect(copy.read(r.paper.version, 0)).toEqual(new Uint8Array(buffer));
    writeFileSync(join(root, 'snapshots', snapshot, 'blobs', r.paper.hash + '.pdf'), Buffer.alloc(buffer.length));
    expect(await service.handle(true, entryURL, 'restoreBackup', [restored.data.profile, snapshot])).toMatchObject({ code: 'CORRUPT' });
    expect(copy.read(r.paper.version, 0)).toEqual(new Uint8Array(buffer));
  } finally { await service.close(); run.remove(); }
});

it('keeps metadata revisions, protects tombstones and recovers a verified orphan on deliberate reimport', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]), pages = new PageStore(join(run.directory, 'workspace.sqlite'));
  const store = new LibraryStore(pages.db, run.directory), file = join(run.samples, 'Census.pdf'), buffer = Buffer.from('%PDF-Census\n%%EOF');
  try {
    const hash = createHash('sha256').update(buffer).digest('hex'), orphan = join(run.directory, 'blobs', hash + '.pdf');
    writeFileSync(orphan, buffer); writeFileSync(file, buffer);
    const reopened = new LibraryStore(pages.db, run.directory);
    expect(readFileSync(orphan)).toEqual(buffer);
    const load = () => reopened.import(file, new AbortController().signal, async () => ['Census'], () => { });
    const p = (await load()).paper;
    reopened.update(p.id, 1, { title: 'Revised', authors: ['A'], year: null, doi: null, reading: 'read', verification: 'verified' });
    const revisions = pages.db.prepare('SELECT metadata_json FROM source_revisions ORDER BY revision').pluck().all() as string[];
    expect(revisions.map(s => JSON.parse(s).title)).toEqual(['Census', 'Revised']);
    reopened.archive(p.id, 2); await expect(load()).rejects.toMatchObject({ code: 'ARCHIVED' });
    expect(store.search('Census')).toEqual([]);
    expect(readFileSync(orphan)).toEqual(buffer);
    const blank = join(run.samples, 'normally-named.pdf');
    writeFileSync(blank, '%PDF-1.4\nRO_SYNTH_RESTRICTED_9482\n%%EOF');
    await expect(reopened.import(blank, new AbortController().signal, async () => ['unused'], () => { })).rejects.toMatchObject({ code: 'DENIED' });
    writeFileSync(blank, '%PDF-compressed fixture\n%%EOF');
    await expect(reopened.import(blank, new AbortController().signal, async () => ['RO_SYNTH_RESTRICTED_9482'], () => { })).rejects.toMatchObject({ code: 'DENIED' });
    await expect(reopened.import(blank, new AbortController().signal, async staged => {
      writeFileSync(staged.temp, Buffer.alloc(staged.size)); return ['Census'];
    }, () => { })).rejects.toThrow();
    expect(readdirSync(join(run.directory, 'blobs'))).toEqual([hash + '.pdf']);
  } finally { pages.close(); run.remove(); }
});

it('adds metadata history to the first PDF schema and restores its verified pre-upgrade snapshot', async () => {
  const { default: Database } = await import('better-sqlite3');
  const { randomUUID } = await import('node:crypto');
  const { unlinkSync } = await import('node:fs');
  const { WorkspaceService } = await import('../../src/main/workspace-service');
  const { privateDirectory } = await import('../../src/main/storage-paths');
  const { entryURL } = await import('../../src/main/policy');
  const { verifySnapshot } = await import('../../src/main/snapshots');
  const { migrate } = await import('../../src/infra/sqlite/migrations');
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const root = privateDirectory(join(run.directory, 'workspace'), true);
  try {
    const empty = await WorkspaceService.open(root);
    await empty.close();
    const primary = join(root, 'profiles', 'primary'), file = join(primary, 'workspace.sqlite');
    // Replace only the empty database created by this disposable fixture.
    unlinkSync(file);
    const old = new Database(file), id = randomUUID(), version = randomUUID();
    const original = Buffer.from('%PDF-1.4\nFirst checkpoint\n%%EOF\n');
    const hash = createHash('sha256').update(original).digest('hex');
    try {
      migrate(old, 4);
      old.prepare("INSERT INTO blobs VALUES(?,?,'application/pdf',?)").run(hash, original.length, 'blobs/' + hash + '.pdf');
      old.prepare("INSERT INTO sources(id,title,authors_json,reading,verification,revision) VALUES(?,'Edited census','[]','read','verified',3)").run(id);
      old.prepare('INSERT INTO source_versions VALUES(?,?,?,?,?)').run(version, id, hash, 1, new Date().toISOString());
      old.prepare("INSERT INTO source_pages VALUES(?,0,'Marsh census','text')").run(version);
      old.exec("INSERT INTO pdf_fts(rowid,body) SELECT rowid,text FROM source_pages");
      writeFileSync(join(privateDirectory(join(primary, 'blobs'), true), hash + '.pdf'), original);
    } finally { old.close(); }
    const service = await WorkspaceService.open(root);
    try {
      const state = await service.handle(true, entryURL, 'listTree', []);
      if (!state.ok || state.data.needsRecovery) throw Error('First PDF schema did not migrate');
      const snapshot = state.data.backups[0]!.id;
      expect(verifySnapshot(join(root, 'snapshots', snapshot), snapshot).schema).toBe(4);
      const working = service.libraryStore('primary');
      expect(working.list()[0]).toMatchObject({ id, revision: 3, verification: 'verified' });
      working.update(id, 3, { title: 'Later census', authors: [], doi: null, year: null, reading: 'read', verification: 'verified' });
      const restored = await service.handle(true, entryURL, 'restoreBackup', ['primary', snapshot]);
      if (!restored.ok) throw Error(restored.code);
      const copy = service.libraryStore(restored.data.profile);
      expect(copy.search('marsh')).toEqual([{ id, title: 'Edited census', page: 1 }]);
      expect(copy.read(version, 0)).toEqual(new Uint8Array(original));
    } finally { await service.close(); }
    const upgraded = new Database(file, { readonly: true });
    try {
      expect(upgraded.prepare('SELECT revision,origin FROM source_revisions ORDER BY revision').all()).toEqual([
        { revision: 3, origin: 'migration' }, { revision: 4, origin: 'human' }]);
    } finally { upgraded.close(); }
  } finally { run.remove(); }
});

it('includes preserved crash orphans in the managed-byte limit', async () => {
  const { openSync, closeSync, ftruncateSync } = await import('node:fs');
  const { pdfLimits } = await import('../../src/domain/library');
  const run = createDesktopProfile(undefined, [process.cwd()]), pages = new PageStore(join(run.directory, 'workspace.sqlite'));
  try {
    const store = new LibraryStore(pages.db, run.directory), dir = join(run.directory, 'blobs');
    for (let i = 0; i < pdfLimits.storage / pdfLimits.bytes; i++) {
      const fd = openSync(join(dir, i.toString(16).padStart(64, '0') + '.pdf'), 'wx');
      try { ftruncateSync(fd, pdfLimits.bytes); } finally { closeSync(fd); }
    }
    const paper = join(run.samples, 'new.pdf'); writeFileSync(paper, '%PDF-1.4\nquota\n%%EOF');
    await expect(store.import(paper, new AbortController().signal, async () => ['new'], () => { })).rejects.toMatchObject({ code: 'LIMIT' });
    expect(store.list()).toEqual([]); expect(readdirSync(dir)).toHaveLength(16);
  } finally { pages.close(); run.remove(); }
});
