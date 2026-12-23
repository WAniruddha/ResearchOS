import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { failure, profileId, uuid, workspaceRequestSchema, type WorkspaceRequest, type WorkspaceReply, type WorkspaceState } from '../contracts/pages';
import { editorRequest, type EditorMethod } from '../contracts/editor';
import { storageLimits, WorkspaceFault } from '../domain/pages';
import { appZoomLimits } from '../domain/workspace';
import { inspectVersion, schemaVersion } from '../infra/sqlite/migrations';
import { migrateCatalog } from '../infra/sqlite/catalog';
import { PageStore } from '../infra/sqlite/pages';
import { databaseFile, privateDirectory, regularFile } from './storage-paths';
import { readSnapshot, verifySnapshot, writeSnapshot } from './snapshots';
import { seedEditorReview } from './editor-review';
import { entryURL } from './policy';

import { LibraryStore } from './library-store';
import { PdfFault } from '../domain/library';
import { snapshotBlobs } from './pdf-snapshot';

function storageFailure(error: unknown) {
  if (error instanceof WorkspaceFault) return failure(error.code);
  if (error instanceof Database.SqliteError && error.code === 'SQLITE_FULL') return failure('LIMIT');
  return failure('UNAVAILABLE');
}

function flushDirectory(path: string) {
  if (process.platform === 'win32') return;
  const fd = openSync(path, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

export class WorkspaceService {
  private pages: PageStore | undefined;
  private library: LibraryStore | undefined;
  private importing: Promise<unknown> | undefined;
  private active = 'primary';
  private pending: Promise<WorkspaceState> | undefined;
  private closing = false;
  private constructor(private readonly root: string, private readonly catalog: Database.Database, private readonly review: boolean) { }

  private reserve(kind: 'profiles' | 'snapshots', id: string) {
    const base = this.base(kind);
    const directory = join(base, id);
    this.catalog.prepare('INSERT INTO unfinished VALUES(?,?)').run(kind, id);
    try { mkdirSync(directory, { mode: 0o700 }); }
    catch (error) { this.finish(kind, id); throw error; }
    return directory;
  }
  private finish(kind: string, id: string) {
    this.catalog.prepare('DELETE FROM unfinished WHERE kind=? AND id=?').run(kind, id);
  }
  private discard(kind: 'profiles' | 'snapshots', id: string) {
    const directory = join(this.base(kind), uuid.parse(id));
    if (lstatSync(directory, { throwIfNoEntry: false })) {
      privateDirectory(directory);
      rmSync(directory, { recursive: true, force: true });
    }
    this.finish(kind, id);
  }
  private recoverInterrupted() {
    const rows = this.catalog.prepare('SELECT kind,id FROM unfinished').all() as { kind: string; id: string }[];
    for (const { kind, id } of rows) {
      if (kind !== 'profiles' && kind !== 'snapshots') throw new WorkspaceFault('CORRUPT');
      this.discard(kind, id);
    }
  }

  static async open(root: string, review = false) {
    privateDirectory(root);
    const file = databaseFile(root, 'catalog.sqlite', false);
    const known = !!regularFile(file, false);
    if (!known && readdirSync(root).length) throw new WorkspaceFault('UNAVAILABLE');
    const catalog = new Database(file, { timeout: 0 });
    const service = new WorkspaceService(root, catalog, review);
    try {
      catalog.pragma('trusted_schema = OFF');
      catalog.pragma('foreign_keys = ON');
      catalog.pragma('locking_mode = EXCLUSIVE');
      catalog.exec('BEGIN EXCLUSIVE; COMMIT');
      const initialized = catalog.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='choice'").get();
      if (!initialized) {
        if (catalog.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) throw new WorkspaceFault('CORRUPT');
        catalog.transaction(() => {
          catalog.exec(`CREATE TABLE profiles(id TEXT PRIMARY KEY NOT NULL);
            CREATE TABLE choice(slot INTEGER PRIMARY KEY CHECK(slot=1), profile TEXT NOT NULL REFERENCES profiles(id));
            CREATE TABLE backups(id TEXT PRIMARY KEY NOT NULL, created TEXT NOT NULL, pages INTEGER NOT NULL);
            CREATE TABLE unfinished(kind TEXT NOT NULL CHECK(kind IN ('profiles','snapshots')), id TEXT NOT NULL, PRIMARY KEY(kind,id));
            INSERT INTO profiles VALUES('primary'); INSERT INTO choice VALUES(1,'primary');`);
          const profiles = privateDirectory(join(root, 'profiles'), true);
          privateDirectory(join(root, 'snapshots'), true);
          const primary = privateDirectory(join(profiles, 'primary'), true);
          const file = databaseFile(primary, 'workspace.sqlite', false);
          const initializedFile = regularFile(file, false);
          service.pages = new PageStore(file, !!initializedFile && initializedFile.size > 0);
          flushDirectory(profiles);
          flushDirectory(root);
        }).immediate();
      } else {
        service.recoverInterrupted();
        service.active = profileId.parse(catalog.prepare('SELECT profile FROM choice WHERE slot=1').pluck().get());
        try { service.pages = await service.openPages(service.active); }
        catch { /* The independent catalog can still restore a verified snapshot or open another profile. */ }
      }
      migrateCatalog(catalog);
      return service;
    } catch (error) { service.pages?.close(); catalog.close(); throw error; }
  }

  reviewLibrary() {
    if (this.review && this.active === 'primary' && this.pages) return { db: this.pages.db, library: this.libraryStore('primary') };
  }
  reviewPage() {
    if (!this.review || !this.pages) return;
    return this.active === 'primary' ? seedEditorReview(this.pages) : this.pages.list()[0]?.id;
  }
  private base(kind: 'profiles' | 'snapshots') { return privateDirectory(join(privateDirectory(this.root), kind)); }
  private async openPages(id: string, verifiedSource = false) {
    const directory = privateDirectory(join(this.base('profiles'), profileId.parse(id)));
    const file = databaseFile(directory, 'workspace.sqlite', true);
    const previous = new Database(file, { readonly: true, fileMustExist: true });
    try {
      const version = inspectVersion(previous);
      if (version === 0) throw new WorkspaceFault('CORRUPT');
      if (version < schemaVersion && !verifiedSource) await this.backup(previous);
    } finally { previous.close(); }
    return new PageStore(file, true);
  }
  private state(changed: string | null = null): WorkspaceState {
    let pages: WorkspaceState['pages'] = [];
    try { pages = this.pages?.list() ?? []; }
    catch {
      this.pages?.close();
      this.pages = undefined;
    }
    return {
      profile: this.active, needsRecovery: !this.pages, changed, pages,
      profiles: this.catalog.prepare('SELECT id FROM profiles ORDER BY rowid').pluck().all() as string[],
      backups: this.catalog.prepare('SELECT id,created,pages FROM backups ORDER BY rowid').all() as WorkspaceState['backups']
    };
  }
  private async backup(db: Database.Database) {
    const base = this.base('snapshots');
    if (readdirSync(base).length >= storageLimits.backups) throw new WorkspaceFault('LIMIT');
    const id = randomUUID();
    const directory = this.reserve('snapshots', id);
    try {
      const manifest = await writeSnapshot(db, directory, id);
      flushDirectory(directory);
      flushDirectory(base);
      this.catalog.transaction(() => {
        this.catalog.prepare('INSERT INTO backups VALUES(?,?,?)').run(id, manifest.created, manifest.pages);
        this.finish('snapshots', id);
      }).immediate();
    } catch (error) { this.discard('snapshots', id); throw error; }
  }
  private damagedSample() {
    const id = randomUUID();
    const directory = this.reserve('snapshots', id);
    try {
      writeFileSync(join(directory, 'workspace.sqlite'), 'damaged', { flag: 'wx', mode: 0o600 });
      const manifest = {
        format: 1, schema: schemaVersion, file: 'workspace.sqlite', id, created: new Date().toISOString(),
        bytes: 7, sha256: '0'.repeat(64), pages: 0, revisions: 0
      };
      writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest), { flag: 'wx', mode: 0o600 });
      verifySnapshot(directory, id);
    } finally { this.discard('snapshots', id); }
  }
  private async restore(snapshot: string) {
    if (snapshot === 'damaged-sample') return this.damagedSample();
    if (!this.catalog.prepare('SELECT 1 FROM backups WHERE id=?').get(snapshot)) throw new WorkspaceFault('DENIED');
    const source = join(this.base('snapshots'), uuid.parse(snapshot));
    const verified = readSnapshot(source, snapshot);
    const base = this.base('profiles');
    if (readdirSync(base).length >= storageLimits.profiles) throw new WorkspaceFault('LIMIT');
    const id = randomUUID();
    const fresh = this.reserve('profiles', id);
    let replacement: PageStore | undefined;
    try {
      writeFileSync(join(fresh, 'workspace.sqlite'), verified.bytes, { flag: 'wx', mode: 0o600, flush: true });
      writeFileSync(join(fresh, 'manifest.json'), JSON.stringify(verified.manifest), { flag: 'wx', mode: 0o600, flush: true });
      snapshotBlobs(verified.blobs,source,fresh,true);
      verifySnapshot(fresh, snapshot);
      unlinkSync(join(fresh, 'manifest.json'));
      replacement = await this.openPages(id, true);
      flushDirectory(fresh);
      flushDirectory(base);
      this.catalog.transaction(() => {
        this.catalog.prepare('INSERT INTO profiles VALUES(?)').run(id);
        this.catalog.prepare('UPDATE choice SET profile=? WHERE slot=1').run(id);
        this.finish('profiles', id);
      }).immediate();
    } catch (error) { replacement?.close(); this.discard('profiles', id); throw error; }
    this.activate(id, replacement);
  }
  private activate(id: string, next: PageStore) {
    const old = this.pages;
    this.pages = next;
    this.library = undefined;
    this.active = id;
    old?.close();
  }
  private async select(id: string) {
    if (id === this.active && this.pages) return;
    if (!this.catalog.prepare('SELECT 1 FROM profiles WHERE id=?').get(id)) throw new WorkspaceFault('DENIED');
    const next = await this.openPages(id);
    try { this.catalog.prepare('UPDATE choice SET profile=? WHERE slot=1').run(id); }
    catch (error) { next.close(); throw error; }
    this.activate(id, next);
  }
  private checkStorage() {
    databaseFile(this.root, 'catalog.sqlite', true);
    if (this.pages) {
      try { databaseFile(join(this.base('profiles'), this.active), 'workspace.sqlite', true); this.pages.checkIdentity(); }
      catch { this.pages.close(); this.pages = undefined; }
    }
  }
  libraryStore(profile:string) {
    if (this.closing || this.pending) throw new PdfFault('BUSY');
    if (profile!==this.active) throw new PdfFault('STALE');
    this.checkStorage();
    if (!this.pages) throw new PdfFault('UNAVAILABLE');
    return this.library ??= new LibraryStore(this.pages.db,join(this.base('profiles'),this.active));
  }
  async importPdf<T>(operation:()=>Promise<T>) {
    if (this.importing || this.pending || this.closing) throw new PdfFault('BUSY');
    const task=operation();this.importing=task;
    try {return await task;} finally {this.importing=undefined;}
  }
  appZoomPercent(): number {
    return (this.catalog.prepare('SELECT zoom FROM preferences WHERE slot=1').pluck().get() as number | undefined) ?? 100;
  }
  handleEditor(trustedFrame: boolean, url: string | undefined, method: EditorMethod, args: unknown[]) {
    if (!trustedFrame || url !== entryURL || args.length !== 1) return failure('DENIED');
    if (this.pending || this.closing) return failure('BUSY');
    try {
      this.checkStorage();
      const input = editorRequest.safeParse({ method, data: args[0] });
      if (!input.success) return failure('DENIED');
      const request = input.data;
      if (request.method === 'preferences' || request.method === 'setTheme') {
        if (request.method === 'setTheme') this.catalog.prepare('INSERT INTO preferences(slot,theme) VALUES(1,?) ON CONFLICT(slot) DO UPDATE SET theme=excluded.theme').run(request.data.theme);
        return { ok: true, data: { theme: this.catalog.prepare('SELECT theme FROM preferences WHERE slot=1').pluck().get() ?? 'light' } };
      }
      if (request.method === 'appZoom') {
        const { action } = request.data;
        const current = this.appZoomPercent();
        let percent = current;
        if (action === 'in') percent = Math.min(appZoomLimits.max, current + appZoomLimits.step);
        if (action === 'out') percent = Math.max(appZoomLimits.min, current - appZoomLimits.step);
        if (action === 'reset') percent = 100;
        if (percent !== current) {
          this.catalog.prepare("INSERT INTO preferences(slot,theme,zoom) VALUES(1,'light',?) ON CONFLICT(slot) DO UPDATE SET zoom=excluded.zoom").run(percent);
        }
        return { ok: true, data: { percent } };
      }
      if (request.data.profile !== this.active) return failure('STALE');
      if (!this.pages) return failure('UNAVAILABLE');
      if (request.method === 'search') return { ok: true, data: { hits: this.pages.search(request.data.query) } };
      if (request.method === 'copy') {
        const { id, title, blocks } = request.data;
        return { ok: true, data: { revision: this.pages.copyDocument(id,title,blocks) } };
      }
      if (request.method === 'save') {
        const arg = request.data;
        if (arg.simulateFailure && !this.review) return failure('DENIED');
        return { ok: true, data: { revision: this.pages.saveDocument(arg.id,arg.revision,arg.blocks,arg.simulateFailure) } };
      }
      return { ok: true, data: { ...this.pages.readDocument(request.data.id), review: this.review } };
    } catch (error) { return storageFailure(error); }
  }
  private async execute(request: WorkspaceRequest) {
    this.checkStorage();
    if (request.method === 'listTree') return this.state();
    const [arg] = request.args;
    if ((typeof arg === 'string' ? arg : arg.profile) !== this.active) throw new WorkspaceFault('STALE');
    if (request.method === 'restoreBackup') { await this.restore(request.args[1]); return this.state(); }
    if (request.method === 'selectProfile') { await this.select(request.args[1]); return this.state(); }
    if (!this.pages) throw new WorkspaceFault('UNAVAILABLE');
    switch (request.method) {
      case 'createPage': {
        const page = request.args[0];
        this.pages.create(page.id, page.title, page.parent);
        return this.state(page.id);
      }
      case 'renamePage': {
        const page = request.args[0];
        this.pages.rename(page.id, page.revision, page.title);
        return this.state(page.id);
      }
      case 'movePage': {
        const page = request.args[0];
        this.pages.move(page.id, page.revision, page.parent, page.before);
        return this.state(page.id);
      }
      case 'archivePage': {
        const page = request.args[0];
        this.pages.archive(page.id, page.revision);
        break;
      }
      case 'createBackup': await this.backup(this.pages.db); break;
    }
    return this.state();
  }
  async handle(trustedFrame: boolean, url: string | undefined, method: string, args: unknown[]): Promise<WorkspaceReply> {
    if (!trustedFrame || url !== entryURL) return failure('DENIED');
    const input = workspaceRequestSchema.safeParse({ method, args });
    if (!input.success) return failure('DENIED');
    if (this.pending || this.closing) return failure('BUSY');
    if (this.importing && ['createBackup','restoreBackup','selectProfile'].includes(method)) return failure('BUSY');
    const operation = this.execute(input.data);
    const recovery = ['createBackup', 'restoreBackup', 'selectProfile'].includes(input.data.method);
    if (recovery) this.pending = operation;
    try { return { ok: true, data: await operation }; }
    catch (error) { return storageFailure(error); }
    finally { if (this.pending === operation) this.pending = undefined; }
  }
  async close() {
    this.closing = true;
    try { await Promise.allSettled([this.pending,this.importing]); }
    catch { /* A failed request already has a sanitized response. */ }
    finally { if (this.catalog.open) { this.pages?.close(); this.catalog.close(); } }
  }
}
