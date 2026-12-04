import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { checkedDirectory, systemTempDirectory, validateReviewParent } from './profile';

export function privateDirectory(path: string, create = false) {
  if (create) {
    try { mkdirSync(path, { mode: 0o700 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
  const directory = checkedDirectory(path);
  const facts = lstatSync(directory);
  if (process.getuid && (facts.uid !== process.getuid() || (facts.mode & 0o077) !== 0)) throw new Error('Invalid storage directory.');
  return directory;
}

export function workspaceDirectory(reviewParent: string | undefined, scope: string | undefined, buildScope: string) {
  validateReviewParent(reviewParent);
  if (scope !== undefined && scope !== 'desktop' && scope !== 'isolated') throw new Error('Invalid storage scope.');
  if (scope === 'isolated' && !reviewParent) throw new Error('Missing isolated profile.');
  if (reviewParent && scope !== 'desktop') return privateDirectory(join(privateDirectory(reviewParent), 'workspace'), true);
  const account = userInfo();
  const key = createHash('sha256').update(JSON.stringify([account.uid, account.username, buildScope])).digest('hex').slice(0, 24);
  return privateDirectory(join(checkedDirectory(systemTempDirectory()), 'researchos-r03-synthetic-' + key), true);
}

export function regularFile(path: string, required: boolean) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry && !required) return;
  if (!entry?.isFile() || entry.nlink !== 1 || (process.getuid && entry.uid !== process.getuid())) throw new Error('Invalid managed file.');
  return entry;
}
export function databaseFile(directory: string, name: 'workspace.sqlite' | 'catalog.sqlite', required: boolean) {
  const path = join(privateDirectory(directory), name);
  regularFile(path, required);
  for (const suffix of ['-wal', '-shm', '-journal']) regularFile(path + suffix, false);
  return path;
}

