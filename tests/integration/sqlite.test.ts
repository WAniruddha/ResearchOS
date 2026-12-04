import Database from 'better-sqlite3';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { runFtsProbe } from '../../src/infra/sqlite/probe';
import { createSyntheticProfile, systemTempDirectory } from '../../src/main/profile';

it('reopens a disk-backed FTS5 table, with all three synthetic rows intact', () => {
  const profile = createSyntheticProfile(systemTempDirectory(), [process.cwd()]);
  try {
    expect(runFtsProbe(profile.directory).matches).toEqual([101, 103]);
    const reader = new Database(join(profile.directory, 'fixture.sqlite'), { readonly: true });
    try {
      expect(reader.prepare('SELECT rowid FROM passages WHERE passages MATCH ?').pluck().all('basalt')).toEqual([102]);
      expect(reader.prepare('SELECT count(*) FROM passages').pluck().get()).toBe(3);
      expect(reader.pragma('integrity_check', { simple: true })).toBe('ok');
    } finally { reader.close(); }
  } finally { profile.remove(); }
});
