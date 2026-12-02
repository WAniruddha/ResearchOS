import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

export function currentBuild() {
  let revision = git('rev-parse', 'HEAD').trim();
  if (git('status', '--porcelain').trim()) {
    const hash = createHash('sha256');
    const files = git('ls-files', '--cached', '--others', '--exclude-standard', '-z', '--',
      'src', 'scripts', 'package.json', 'package-lock.json', 'tsconfig*.json', 'forge.config.js');
    for (const file of [...new Set(files.split('\0').filter(Boolean))].sort()) {
      if (!existsSync(file)) continue;
      hash.update(file + '\0');
      hash.update(createHash('sha256').update(readFileSync(file)).digest());
    }
    revision += '-working.' + hash.digest('hex').slice(0, 12);
  }
  return { revision, version: JSON.parse(readFileSync('package.json', 'utf8')).version };
}

// Playwright calls this before every desktop gate, including the packaged smoke.
export default function verifyBuild() {
  const actual = JSON.parse(readFileSync('dist/main/build.json', 'utf8'));
  const expected = currentBuild();
  if (actual.revision !== expected.revision || actual.version !== expected.version) {
    throw new Error('Stale desktop build. Run npm run build from the candidate checkout.');
  }
}
