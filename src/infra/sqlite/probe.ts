import { join } from 'node:path';
import Database from 'better-sqlite3';
import { fixtureSeed, makeProbeRows } from '../../domain/workspace';

export function runFtsProbe(profileDirectory: string) {
  const filename = join(profileDirectory, 'fixture.sqlite');
  const db = new Database(filename);
  try {
    db.exec('CREATE VIRTUAL TABLE passages USING fts5(body)');
    const insert = db.prepare('INSERT INTO passages(rowid, body) VALUES (?, ?)');
    db.transaction(() => {
      for (const row of makeProbeRows(fixtureSeed)) insert.run(row.id, row.text);
    })();
  } finally {
    db.close();
  }
  const reopened = new Database(filename, { readonly: true, fileMustExist: true });
  try {
    const matches = reopened.prepare(
      'SELECT rowid FROM passages WHERE passages MATCH ? ORDER BY rowid',
    ).pluck().all('quartz');
    if (matches.length !== 2 || matches[0] !== 101 || matches[1] !== 103) {
      throw new Error('Synthetic full-text lookup did not match the expected rows.');
    }
    return {
      sqlite: reopened.prepare('SELECT sqlite_version()').pluck().get() as string,
      matches,
      abi: process.versions.modules,
      napi: process.versions.napi,
    };
  } finally {
    reopened.close();
  }
}
