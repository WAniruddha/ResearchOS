import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { closeSync, constants, copyFileSync, fsyncSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { failure, profileId, uuid, workspaceRequestSchema, type WorkspaceRequest, type WorkspaceReply, type WorkspaceState } from '../contracts/pages';
import { storageLimits, WorkspaceFault } from '../domain/pages';
import { inspectVersion, schemaVersion } from '../infra/sqlite/migrations';
import { PageStore } from '../infra/sqlite/pages';
import { databaseFile, privateDirectory, regularFile } from './storage-paths';
import { flushFile, verifySnapshot, writeSnapshot } from './snapshots';
import { entryURL } from './policy';

function flushDirectory(path: string) {
  if (process.platform === 'win32') return;
  const fd = openSync(path, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

export class WorkspaceService {
  private pages!: PageStore;
  private active = 'primary';
  private pending: Promise<WorkspaceState> | undefined;
  private closing = false;
  private constructor(private readonly root: string, private readonly catalog: Database.Database) {}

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
    if (lstatSync(directory, { throwIfNoEntry:false })) {
      privateDirectory(directory);
      rmSync(directory, { recursive:true, force:true });
    }
    this.finish(kind, id);
  }
  private recoverInterrupted() {
    const rows = this.catalog.prepare('SELECT kind,id FROM unfinished').all() as {kind:string;id:string}[];
    for (const {kind,id} of rows) {
      if (kind !== 'profiles' && kind !== 'snapshots') throw new WorkspaceFault('CORRUPT');
      this.discard(kind, id);
    }
  }

  static async open(root: string) {
    privateDirectory(root);
    const file = databaseFile(root, 'catalog.sqlite', false);
    const known = !!regularFile(file, false);
    if (!known && readdirSync(root).length) throw new WorkspaceFault('UNAVAILABLE');
    const catalog = new Database(file, { timeout: 0 });
    const service = new WorkspaceService(root, catalog);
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
          const profiles = privateDirectory(join(root,'profiles'), true);
          privateDirectory(join(root,'snapshots'), true);
          const primary = privateDirectory(join(profiles,'primary'), true);
          const file = databaseFile(primary, 'workspace.sqlite', false);
          const initializedFile = regularFile(file, false);
          service.pages = new PageStore(file, !!initializedFile && initializedFile.size > 0);
          flushDirectory(profiles);
          flushDirectory(root);
        }).immediate();
      } else {
        service.recoverInterrupted();
        service.active = profileId.parse(catalog.prepare('SELECT profile FROM choice WHERE slot=1').pluck().get());
        service.pages = await service.openPages(service.active);
      }
      return service;
    } catch (error) { service.pages?.close(); catalog.close(); throw error; }
  }

  private base(kind: 'profiles' | 'snapshots') { return privateDirectory(join(privateDirectory(this.root), kind)); }
  private async openPages(id: string) {
    const directory = privateDirectory(join(this.base('profiles'), profileId.parse(id)));
    const file = databaseFile(directory,'workspace.sqlite',true);
    const previous = new Database(file, { readonly: true, fileMustExist: true });
    try {
      const version = inspectVersion(previous);
      if (version === 0) throw new WorkspaceFault('CORRUPT');
      if (version < schemaVersion) await this.backup(previous);
    } finally { previous.close(); }
    return new PageStore(file, true);
  }
  private state(changed: string | null = null): WorkspaceState {
    return { profile: this.active, changed, pages: this.pages.list(),
      profiles: this.catalog.prepare('SELECT id FROM profiles ORDER BY rowid').pluck().all() as string[],
      backups: this.catalog.prepare('SELECT id,created,pages FROM backups ORDER BY rowid').all() as WorkspaceState['backups'] };
  }
  private async backup(db: Database.Database) {
    const base = this.base('snapshots');
    if (readdirSync(base).length >= storageLimits.backups) throw new WorkspaceFault('LIMIT');
    const id = randomUUID();
    const directory = this.reserve('snapshots', id);
    try {
      const manifest = await writeSnapshot(db,directory,id);
      flushDirectory(directory);
      flushDirectory(base);
      this.catalog.transaction(() => {
        this.catalog.prepare('INSERT INTO backups VALUES(?,?,?)').run(id,manifest.created,manifest.pages);
        this.finish('snapshots', id);
      }).immediate();
    } catch (error) { this.discard('snapshots', id); throw error; }
  }
  private damagedSample() {
    const directory = mkdtempSync(join(this.base('snapshots'), 'sample-'));
    try {
      const id = randomUUID();
      writeFileSync(join(directory,'workspace.sqlite'), 'damaged', { flag:'wx', mode:0o600 });
      const manifest = { format:1, schema:schemaVersion, file:'workspace.sqlite', id, created:new Date().toISOString(),
        bytes:7, sha256:'0'.repeat(64), pages:0, revisions:0 };
      writeFileSync(join(directory,'manifest.json'), JSON.stringify(manifest), { flag:'wx', mode:0o600 });
      verifySnapshot(directory,id);
    } finally { rmSync(directory,{ recursive:true,force:true }); }
  }
  private async restore(snapshot: string) {
    if (snapshot === 'damaged-sample') return this.damagedSample();
    if (!this.catalog.prepare('SELECT 1 FROM backups WHERE id=?').get(snapshot)) throw new WorkspaceFault('DENIED');
    const source = join(this.base('snapshots'), uuid.parse(snapshot));
    verifySnapshot(source,snapshot);
    const base = this.base('profiles');
    if (readdirSync(base).length >= storageLimits.profiles) throw new WorkspaceFault('LIMIT');
    const id = randomUUID();
    const fresh = this.reserve('profiles', id);
    let replacement: PageStore | undefined;
    try {
      for (const name of ['manifest.json','workspace.sqlite']) copyFileSync(join(source,name),join(fresh,name),constants.COPYFILE_EXCL);
      verifySnapshot(fresh,snapshot);
      flushFile(join(fresh,'workspace.sqlite'));
      unlinkSync(join(fresh,'manifest.json'));
      replacement = await this.openPages(id);
      flushDirectory(fresh);
      flushDirectory(base);
      this.catalog.transaction(() => {
        this.catalog.prepare('INSERT INTO profiles VALUES(?)').run(id);
        this.catalog.prepare('UPDATE choice SET profile=? WHERE slot=1').run(id);
        this.finish('profiles', id);
      }).immediate();
    } catch (error) { replacement?.close(); this.discard('profiles', id); throw error; }
    this.activate(id,replacement);
  }
  private activate(id: string, next: PageStore) {
    const old = this.pages;
    this.pages = next;
    this.active = id;
    old.close();
  }
  private async select(id: string) {
    if (id === this.active) return;
    if (!this.catalog.prepare('SELECT 1 FROM profiles WHERE id=?').get(id)) throw new WorkspaceFault('DENIED');
    const next = await this.openPages(id);
    try { this.catalog.prepare('UPDATE choice SET profile=? WHERE slot=1').run(id); }
    catch (error) { next.close(); throw error; }
    this.activate(id,next);
  }
  private async execute(request: WorkspaceRequest) {
    databaseFile(this.root,'catalog.sqlite',true);
    databaseFile(join(this.base('profiles'),this.active),'workspace.sqlite',true);
    if (request.method === 'listTree') return this.state();
    const [arg] = request.args;
    if ((typeof arg === 'string' ? arg : arg.profile) !== this.active) throw new WorkspaceFault('STALE');
    switch (request.method) {
      case 'createPage': { const p=request.args[0]; this.pages.create(p.id,p.title,p.parent); return this.state(p.id); }
      case 'renamePage': { const p=request.args[0]; this.pages.rename(p.id,p.revision,p.title); return this.state(p.id); }
      case 'movePage': { const p=request.args[0]; this.pages.move(p.id,p.revision,p.parent); return this.state(p.id); }
      case 'archivePage': { const p=request.args[0]; this.pages.archive(p.id,p.revision); break; }
      case 'createBackup': await this.backup(this.pages.db); break;
      case 'restoreBackup': await this.restore(request.args[1]); break;
      case 'selectProfile': await this.select(request.args[1]); break;
    }
    return this.state();
  }
  async handle(trustedFrame: boolean, url: string | undefined, method: string, args: unknown[]): Promise<WorkspaceReply> {
    if (!trustedFrame || url !== entryURL) return failure('DENIED');
    const input = workspaceRequestSchema.safeParse({ method, args });
    if (!input.success) return failure('DENIED');
    if (this.pending || this.closing) return failure('BUSY');
    const operation = this.execute(input.data);
    const recovery = ['createBackup', 'restoreBackup', 'selectProfile'].includes(input.data.method);
    if (recovery) this.pending = operation;
    try { return { ok: true, data: await operation }; }
    catch (error) { return failure(error instanceof WorkspaceFault ? error.code : 'UNAVAILABLE'); }
    finally { if (this.pending === operation) this.pending = undefined; }
  }
  async close() {
    this.closing = true;
    try { await this.pending; }
    catch { /* A failed request already has a sanitized response. */ }
    finally { if (this.catalog.open) { this.pages.close(); this.catalog.close(); } }
  }
}

