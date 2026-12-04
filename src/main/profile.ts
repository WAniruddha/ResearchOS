import { lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';

function contains(root: string, candidate: string) {
  const path = relative(root, candidate);
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path));
}

function protectedPath(path: string): string {
  try { return realpathSync.native(path); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || dirname(path) === path) throw new Error('Profile guard unavailable.');
    return join(protectedPath(dirname(path)), basename(path));
  }
}

export function createSyntheticProfile(tempRoot: string, protectedRoots: readonly string[]) {
  const refused = 'Disposable profile requires an external temporary directory.';
  if (protectedRoots.some(root => contains(root, resolve(tempRoot)))) throw new Error(refused);
  const systemTemp = process.platform === 'win32'
    ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Temp') : '/tmp';
  if (process.platform !== 'win32' && !contains(systemTemp, resolve(tempRoot))) throw new Error(refused);
  const base = checkedDirectory(tempRoot);
  if (!contains(checkedDirectory(systemTemp), base) || protectedRoots.some(root => contains(protectedPath(root), base))) {
    throw new Error(refused);
  }
  const directory = mkdtempSync(join(base, 'researchos-r02-'));
  const session = join(directory, 'session');
  const logs = join(directory, 'logs');
  const crashes = join(directory, 'crashes');
  const samples = join(directory, 'samples');
  const allocated = lstatSync(directory, { bigint: true });
  const remove = () => {
    checkedDirectory(base);
    const current = lstatSync(directory, { bigint: true, throwIfNoEntry: false });
    if (!current) return;
    if (!current.isDirectory() || allocated.dev !== current.dev || allocated.ino !== current.ino) {
      throw new Error('Profile directory changed.');
    }
    rmSync(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  };
  try {
    for (const path of [session, logs, crashes, samples]) mkdirSync(path, { mode: 0o700 });
  } catch (error) {
    remove();
    throw error;
  }
  return { directory, session, logs, crashes, samples, remove };
}

// Only local directories with ordinary ancestors can contain a managed file.
// Check each component before descending, including Windows junctions.
export function checkedDirectory(path: string) {
  const root = parse(path).root;
  if (!isAbsolute(path) || (process.platform === 'win32' && !/^[A-Za-z]:[\\/]$/.test(root))) {
    throw new Error('Unsafe directory.');
  }
  let current = root;
  for (const part of path.slice(root.length).split(sep)) {
    if (!part) continue;
    if (part === '.' || part === '..' || (process.platform === 'win32' && /[:/]/.test(part))) {
      throw new Error('Unsafe directory.');
    }
    current = join(current, part);
    if (!lstatSync(current, { throwIfNoEntry: false })?.isDirectory()) throw new Error('Unsafe directory.');
  }
  return realpathSync.native(current);
}
