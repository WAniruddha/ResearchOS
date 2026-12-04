import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import { inspectVersion, migrate } from '../../src/infra/sqlite/migrations';
import { createDesktopProfile } from '../../src/main/profile';
import { privateDirectory } from '../../src/main/storage-paths';
import { WorkspaceService } from '../../src/main/workspace-service';
import { entryURL } from '../../src/main/policy';

it('rolls back every step of a migration when SQLite runs out of space', () => {
  const db = new Database(':memory:');
  try {
    migrate(db, 1);
    const original = db.pragma('page_count', { simple: true });
    db.pragma('max_page_count = ' + original);
    expect(() => migrate(db)).toThrow(/full/i);
    expect(inspectVersion(db)).toBe(1);
    expect(db.pragma('table_info(pages)')).not.toEqual(expect.arrayContaining([expect.objectContaining({ name: 'archived_at' })]));
    expect(db.prepare('SELECT count(*) FROM schema_migrations').pluck().get()).toBe(1);
  } finally { db.close(); }
});

it('retains the acknowledged title and history after a writer dies during its next transaction', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const file = join(run.directory, 'workspace.sqlite'); const id = randomUUID();
  const writer = new PageStore(file);
  try {
    writer.create(id, 'Acknowledged', null);
    expect(() => writer.db.prepare('UPDATE pages SET parent_id=? WHERE id=?').run(randomUUID(), id)).toThrow(/foreign key/i);
    const child = spawn(process.execPath, ['-e', `
      const Database=require('better-sqlite3');
      const db=new Database(process.argv[1],{fileMustExist:true});
      db.exec('BEGIN IMMEDIATE');
      db.prepare('UPDATE pages SET title=?,revision=2 WHERE id=?').run('Interrupted',process.argv[2]);
      process.stdout.write('transaction open\\n');
      setInterval(()=>{},1000);
    `, file, id], { stdio: ['ignore', 'pipe', 'pipe'] });
    const done = once(child, 'exit');
    try {
      const ready = await Promise.race([once(child.stdout, 'data').then(([buf]) => String(buf).trim()), done.then(() => 'early exit')]);
      expect(ready).toBe('transaction open');
    } finally { child.kill('SIGKILL'); await done; }
    expect(writer.list()[0]).toMatchObject({ id, title: 'Acknowledged', revision: 1 });
    expect(writer.db.prepare('SELECT count(*) FROM revisions').pluck().get()).toBe(1);
    expect(writer.db.pragma('integrity_check', { simple: true })).toBe('ok');
  } finally { writer.close(); run.remove(); }
}, 30000);

it('discards interrupted restore staging and keeps the selected original profile intact', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const root = privateDirectory(join(run.directory, 'workspace'), true);
  let service = await WorkspaceService.open(root);
  try {
    await service.close();
    const interrupted = randomUUID(), path = join(root, 'profiles', interrupted);
    const catalog = new Database(join(root, 'catalog.sqlite'));
    try { catalog.prepare('INSERT INTO unfinished VALUES(?,?)').run('profiles', interrupted); }
    finally { catalog.close(); }
    mkdirSync(path, { mode: 0o700 }); writeFileSync(join(path, 'workspace.sqlite'), 'partial');
    service = await WorkspaceService.open(root);
    expect(existsSync(path)).toBe(false);
    expect(await service.handle(true, entryURL, 'listTree', [])).toMatchObject({ ok: true, data: { profiles: ['primary'], profile: 'primary', pages: [] } });
  } finally { await service.close(); run.remove(); }
}, 30000);

