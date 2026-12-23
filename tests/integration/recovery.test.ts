import Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { storageLimits } from '../../src/domain/pages';
import { inspectVersion, migrate, schemaVersion } from '../../src/infra/sqlite/migrations';
import { createDesktopProfile } from '../../src/main/profile';
import { privateDirectory } from '../../src/main/storage-paths';
import { WorkspaceService } from '../../src/main/workspace-service';
import { entryURL } from '../../src/main/policy';
import { verifySnapshot } from '../../src/main/snapshots';
import type { WorkspaceRequest } from '../../src/contracts/pages';

async function withWorkspace(test: (service: WorkspaceService, root: string) => Promise<void>) {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const root = privateDirectory(join(run.directory, 'workspace'), true);
  const service = await WorkspaceService.open(root);
  try { await test(service, root); } finally { await service.close(); run.remove(); }
}
async function ok(service: WorkspaceService, request: WorkspaceRequest) {
  const reply = await service.handle(true, entryURL, request.method, request.args);
  if (!reply.ok) throw new Error(reply.code);
  return reply.data;
}
it('verifies backups, restores to distinct profiles, and keeps both copies across reopen', async () => {
  await withWorkspace(async (service, root) => {
    const id = randomUUID();
    await ok(service, { method: 'createPage', args: [{ profile: 'primary', id, title: 'First', parent: null }] });
    const { backups } = await ok(service, { method: 'createBackup', args: ['primary'] });
    const snapshot = backups[0]!.id;
    const directory = join(root, 'snapshots', snapshot);
    const manifest = verifySnapshot(directory, snapshot);
    expect(manifest.sha256).toBe(createHash('sha256').update(readFileSync(join(directory, 'workspace.sqlite'))).digest('hex'));
    await ok(service, { method: 'renamePage', args: [{ profile: 'primary', id, title: 'Later', revision: 1 }] });
    const restored = await ok(service, { method: 'restoreBackup', args: ['primary', snapshot] });
    expect(restored.profile).not.toBe('primary');
    expect(restored.pages[0]).toMatchObject({ id, title: 'First', revision: 1 });
    expect(await service.handle(true, entryURL, 'renamePage', [{ profile: 'primary', id, revision: 1, title: 'Old screen' }])).toMatchObject({ code: 'STALE' });
    await service.close();
    const reopened = await WorkspaceService.open(root);
    try {
      expect((await ok(reopened, { method: 'listTree', args: [] })).profile).toBe(restored.profile);
      const original = await ok(reopened, { method: 'selectProfile', args: [restored.profile, 'primary'] });
      expect(original.pages[0]).toMatchObject({ id, title: 'Later', revision: 2 });
      const corrupt = await reopened.handle(true, entryURL, 'restoreBackup', ['primary', 'damaged-sample']);
      expect(corrupt).toMatchObject({ code: 'CORRUPT' });
      const bytes = readFileSync(join(directory, 'workspace.sqlite'));
      bytes[0] = 0; writeFileSync(join(directory, 'workspace.sqlite'), bytes);
      expect(await reopened.handle(true, entryURL, 'restoreBackup', ['primary', snapshot])).toMatchObject({ code: 'CORRUPT' });
      expect((await ok(reopened, { method: 'listTree', args: [] }))).toEqual(original);
    } finally { await reopened.close(); }
  });
}, 30000);
it('refuses a second instance, wrong sender, unsafe manifest and linked database', async () => {
  await withWorkspace(async (service, root) => {
    await expect(WorkspaceService.open(root)).rejects.toThrow();
    const request = { profile: 'primary', id: randomUUID(), title: 'Synthetic', parent: null };
    for (const [trusted, url] of [[false, entryURL], [true, entryURL + 'sub']] as const)
      expect(await service.handle(trusted, url, 'createPage', [request])).toMatchObject({ code: 'DENIED' });
    expect(await service.handle(true, entryURL, 'restoreBackup', ['primary', '../workspace'])).toMatchObject({ code: 'DENIED' });
    const { backups } = await ok(service, { method: 'createBackup', args: ['primary'] });
    const id = backups[0]!.id; const directory = join(root, 'snapshots', id); const m = join(directory, 'manifest.json');
    const saved = readFileSync(m);
    writeFileSync(m, JSON.stringify({ ...JSON.parse(saved.toString()), file: '../workspace.sqlite' }));
    expect(() => verifySnapshot(directory, id)).toThrow('integrity');
    writeFileSync(m, saved);
    const alias = join(root, 'snapshot-link');
    symlinkSync(directory, alias, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => verifySnapshot(alias, id)).toThrow('integrity');
    const file = join(directory, 'workspace.sqlite');
    const other = join(root, 'untouched.sqlite'); copyFileSync(file, other); unlinkSync(file);
    mkdirSync(file);
    expect(() => verifySnapshot(directory, id)).toThrow('integrity');
    expect(readFileSync(other).length).toBeGreaterThan(0);
  });
}, 30000);
it('backs up the previous schema before migrating its rows and rejects unrecognised versions and ledger changes', async () => {
  await withWorkspace(async (service, root) => {
    await service.close();
    const file = join(root, 'profiles', 'primary', 'workspace.sqlite');
    unlinkSync(file);
    const legacy = new Database(file);
    const id = randomUUID(); const now = new Date().toISOString();
    try {
      migrate(legacy, 1); legacy.prepare('INSERT INTO pages VALUES(?,NULL,?,0,?,?,1)').run(id, 'Legacy', now, now);
    } finally { legacy.close(); }
    const upgraded = await WorkspaceService.open(root);
    try {
      const result = await ok(upgraded, { method: 'listTree', args: [] });
      expect(result.pages[0]).toMatchObject({ id, title: 'Legacy' });
      const legacyId = result.backups[0]!.id;
      expect(verifySnapshot(join(root, 'snapshots', legacyId), legacyId).schema).toBe(1);
      // The limit includes interrupted/reserved disk slots. Restoring the verified original requires no extra slot.
      const folders = Array.from({ length: storageLimits.backups - 1 }, () => join(root, 'snapshots', randomUUID()));
      for (const folder of folders) mkdirSync(folder, { mode: 0o700 });
      expect(await upgraded.handle(true, entryURL, 'createBackup', ['primary'])).toMatchObject({ code: 'LIMIT' });
      const copy = await ok(upgraded, { method: 'restoreBackup', args: ['primary', legacyId] });
      expect(copy.pages[0]).toMatchObject({ id, title: 'Legacy' });
      expect(copy.backups).toHaveLength(1);
    } finally { await upgraded.close(); }
    const migrated = new Database(file);
    try {
      expect(inspectVersion(migrated)).toBe(schemaVersion);
      expect(migrated.prepare('SELECT revision FROM revisions WHERE page_id=?').pluck().get(id)).toBe(1);
      migrated.prepare("UPDATE schema_migrations SET checksum='invalid' WHERE version=1").run();
      expect(() => inspectVersion(migrated)).toThrow();
      migrated.pragma('user_version = 999');
      expect(() => migrate(migrated)).toThrow();
      expect(migrated.prepare('SELECT title FROM pages WHERE id=?').pluck().get(id)).toBe('Legacy');
    } finally { migrated.close(); }
    expect(readdirSync(join(root, 'profiles'))).toHaveLength(2);
  });
}, 30000);


it('opens recovery after active data is damaged and restores verified bytes into a new profile', async () => {
  await withWorkspace(async (service, root) => {
    const id = randomUUID();
    await ok(service, { method: 'createPage', args: [{ profile: 'primary', id, title: 'Recover me', parent: null }] });
    const { backups } = await ok(service, { method: 'createBackup', args: ['primary'] });
    await service.close();
    const broken = join(root, 'profiles', 'primary', 'workspace.sqlite');
    writeFileSync(broken, 'damaged synthetic workspace');
    const recovery = await WorkspaceService.open(root);
    try {
      expect(await ok(recovery, { method: 'listTree', args: [] })).toMatchObject({ needsRecovery: true, backups });
      expect(await recovery.handle(true, entryURL, 'createPage', [{ profile: 'primary', id: randomUUID(), title: 'Refused', parent: null }])).toMatchObject({ code: 'UNAVAILABLE' });
      const state = await ok(recovery, { method: 'restoreBackup', args: ['primary', backups[0]!.id] });
      expect(state).toMatchObject({ needsRecovery: false, pages: [{ id, title: 'Recover me' }] });
      expect(state.profile).not.toBe('primary');
      expect(readFileSync(broken, 'utf8')).toBe('damaged synthetic workspace');
    } finally { await recovery.close(); }
  });
}, 30000);

it('rejects a checksum-matching database with a page hierarchy that has no root', async () => {
  await withWorkspace(async (service, root) => {
    const a = randomUUID(), b = randomUUID();
    await ok(service, { method: 'createPage', args: [{ profile: 'primary', id: a, title: 'Parent', parent: null }] });
    await ok(service, { method: 'createPage', args: [{ profile: 'primary', id: b, title: 'Child', parent: a }] });
    const before = await ok(service, { method: 'createBackup', args: ['primary'] });
    const id = before.backups[0]!.id;
    const dir = join(root, 'snapshots', id), filename = join(dir, 'workspace.sqlite'), metadata = join(dir, 'manifest.json');
    const image = new Database(filename);
    try { image.prepare('UPDATE pages SET parent_id=? WHERE id=?').run(b, a); } finally { image.close(); }
    const bytes = readFileSync(filename);
    const manifest = JSON.parse(readFileSync(metadata, 'utf8'));
    writeFileSync(metadata, JSON.stringify({ ...manifest, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }));
    expect(await service.handle(true, entryURL, 'restoreBackup', ['primary', id])).toMatchObject({ code: 'CORRUPT' });
    expect(await ok(service, { method: 'listTree', args: [] })).toEqual(before);
  });
}, 30000);

it('keeps backups reachable when a schema-readable page or its current history is invalid', async () => {
  await withWorkspace(async (service, root) => {
    const id = randomUUID();
    await ok(service, { method: 'createPage', args: [{ profile: 'primary', id, title: 'Good title', parent: null }] });
    const { backups } = await ok(service, { method: 'createBackup', args: ['primary'] });
    await service.close();
    const file = join(root, 'profiles', 'primary', 'workspace.sqlite');
    const damaged = new Database(file);
    try { damaged.prepare('UPDATE revisions SET snapshot_json=? WHERE page_id=?').run('{}', id); }
    finally { damaged.close(); }
    const inconsistent = await WorkspaceService.open(root);
    try {
      expect((await inconsistent.handle(true, entryURL, 'createBackup', ['primary'])).ok).toBe(false);
    } finally { await inconsistent.close(); }
    const active = new Database(file);
    try { active.prepare('UPDATE pages SET title=? WHERE id=?').run(String.fromCharCode(7) + 'invalid', id); }
    finally { active.close(); }
    const recovery = await WorkspaceService.open(root);
    try {
      expect(await ok(recovery, { method: 'listTree', args: [] })).toMatchObject({ needsRecovery: true, backups });
      const copy = await ok(recovery, { method: 'restoreBackup', args: ['primary', backups[0]!.id] });
      expect(copy).toMatchObject({ needsRecovery: false, pages: [{ id, title: 'Good title' }] });
    } finally { await recovery.close(); }
  });
}, 30000);

it('replays committed blocks, backlinks and FTS from a G2 backup, and rejects a mismatched index', async () => {
  await withWorkspace(async (service, root) => {
    const source = randomUUID(), target = randomUUID();
    for (const [id, title] of [[source,'Source'],[target,'Target']] as const) {
      await ok(service, { method: 'createPage', args: [{ profile: 'primary', id, title, parent: null }] });
    }
    const block = { id: randomUUID(), kind: 'quote', runs: [{ text: 'quartz' }, { page: target }] };
    const args = { profile: 'primary', id: source, blocks: [block], revision: 1 };
    expect(service.handleEditor(true, entryURL, 'save', [args])).toMatchObject({ ok: true, data: { revision: 2 } });
    const saved = await ok(service, { method: 'createBackup', args: ['primary'] });
    expect(service.handleEditor(true, entryURL, 'save', [{ ...args, revision: 2, blocks: [] }])).toMatchObject({ ok: true });
    const { profile } = await ok(service, { method: 'restoreBackup', args: ['primary', saved.backups[0]!.id] });
    expect(service.handleEditor(true, entryURL, 'read', [{ profile, id: source }])).toMatchObject({ data: { blocks: [block] } });
    expect(service.handleEditor(true, entryURL, 'read', [{ profile, id: target }])).toMatchObject({ data: { backlinks: [{ id: source }] } });
    expect(service.handleEditor(true, entryURL, 'search', [{ profile, query: 'quartz' }])).toMatchObject({ data: { hits: [{ id: source }] } });
    const altered = new Database(join(root, 'profiles', profile, 'workspace.sqlite'));
    try { altered.prepare("UPDATE search_fts SET body='uncommitted'").run(); } finally { altered.close(); }
    expect(await service.handle(true, entryURL, 'createBackup', [profile])).toMatchObject({ ok: false, code: 'CORRUPT' });
  });
});

it('backs up a real R03 schema before migrating its active page titles into FTS', async () => {
  await withWorkspace(async (service, root) => {
    await service.close();
    const file = join(root,'profiles','primary','workspace.sqlite');
    unlinkSync(file);
    const old = new Database(file);
    const page = randomUUID(), now = new Date().toISOString();
    try {
      migrate(old,1);
      old.prepare('INSERT INTO pages VALUES(?,NULL,?,0,?,?,1)').run(page,'Predecessor quartz',now,now);
      migrate(old,2);
    } finally { old.close(); }
    const current = await WorkspaceService.open(root);
    try {
      const tree = await ok(current,{method:'listTree',args:[]});
      expect(verifySnapshot(join(root,'snapshots',tree.backups[0]!.id),tree.backups[0]!.id).schema).toBe(2);
      expect(current.handleEditor(true,entryURL,'search',[{profile:'primary',query:'quartz'}])).toMatchObject({data:{hits:[{id:page}]}});
      expect(current.handleEditor(true,entryURL,'read',[{profile:'primary',id:page}])).toMatchObject({data:{revision:1,blocks:[]}});
    } finally { await current.close(); }
  });
});

it('upgrades a legacy preference-free catalogue and refuses a table with an unknown shape',async()=>{
  await withWorkspace(async(service,root)=>{
    await service.close();
    const file=join(root,'catalog.sqlite');
    const legacy=new Database(file);
    try {legacy.exec('DROP TABLE preferences; PRAGMA user_version=0');} finally {legacy.close();}
    const upgraded=await WorkspaceService.open(root);
    try {
      expect(upgraded.handleEditor(true,entryURL,'setTheme',[{theme:'dark'}])).toMatchObject({data:{theme:'dark'}});
    } finally {await upgraded.close();}
    const preview=new Database(file);
    try {preview.pragma('user_version=0');} finally {preview.close();}
    const current=await WorkspaceService.open(root);
    try {expect(current.handleEditor(true,entryURL,'preferences',[{}])).toMatchObject({data:{theme:'dark'}});}
    finally {await current.close();}
    const invalid=new Database(file);
    try {invalid.exec('DROP TABLE preferences; CREATE TABLE preferences(unknown TEXT)');} finally {invalid.close();}
    await expect(WorkspaceService.open(root)).rejects.toThrow('integrity');
  });
});

it('keeps the saved theme and pages when adding zoom to a version 1 catalogue', async () => {
  await withWorkspace(async (service, root) => {
    const id = randomUUID();
    await ok(service, { method: 'createPage', args: [{ profile: 'primary', id, title: 'Display study', parent: null }] });
    await service.close();
    const legacy = new Database(join(root, 'catalog.sqlite'));
    try {
      legacy.exec("DROP TABLE preferences; CREATE TABLE preferences(slot INTEGER PRIMARY KEY CHECK(slot=1),theme TEXT NOT NULL CHECK(theme IN ('light','dark'))) STRICT; INSERT INTO preferences VALUES(1,'dark'); PRAGMA user_version=1");
    } finally { legacy.close(); }

    const upgraded = await WorkspaceService.open(root);
    const zoom = (action: string) => upgraded.handleEditor(true, entryURL, 'appZoom', [{ action }]);
    try {
      expect(zoom('get')).toMatchObject({ data: { percent: 100 } });
      expect(upgraded.handleEditor(true, entryURL, 'preferences', [{}])).toMatchObject({ data: { theme: 'dark' } });
      expect(await ok(upgraded, { method: 'listTree', args: [] })).toMatchObject({ pages: [{ id, title: 'Display study' }] });
      expect(zoom('out')).toMatchObject({ data: { percent: 75 } });
      expect(zoom('out')).toMatchObject({ data: { percent: 75 } });
      expect(zoom('400%')).toMatchObject({ code: 'DENIED' });
      expect(upgraded.handleEditor(false, entryURL, 'appZoom', [{ action: 'in' }])).toMatchObject({ code: 'DENIED' });
      expect(upgraded.handleEditor(true, entryURL, 'appZoom', [{ action: 'in', percent: 400 }])).toMatchObject({ code: 'DENIED' });
      upgraded.handleEditor(true, entryURL, 'setTheme', [{ theme: 'light' }]);
      expect(zoom('get')).toMatchObject({ data: { percent: 75 } });
    } finally { await upgraded.close(); }
  });
});
