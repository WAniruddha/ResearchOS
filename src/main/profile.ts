import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

function contains(root: string, candidate: string) {
  const path = relative(root, candidate);
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path));
}

export function createSyntheticProfile(tempRoot: string, protectedRoots: readonly string[]) {
  const base = realpathSync(tempRoot);
  if (protectedRoots.some(root => contains(root, base))) {
    throw new Error('Disposable profile requires an external temporary directory.');
  }
  const directory = mkdtempSync(join(base, 'researchos-r01-'));
  const session = join(directory, 'session');
  const logs = join(directory, 'logs');
  const crashes = join(directory, 'crashes');
  const remove = () => rmSync(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  try {
    for (const path of [session, logs, crashes]) mkdirSync(path, { mode: 0o700 });
  } catch (error) {
    remove();
    throw error;
  }
  return { directory, session, logs, crashes, remove };
}
