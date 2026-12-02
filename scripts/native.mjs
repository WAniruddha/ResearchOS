import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { version } = require('electron/package.json');
const root = 'https://artifacts.electronjs.org/headers/dist';
const file = 'node-v' + version + '-headers.tar.gz';
const checksum = 'f10189bd0644d78d58150334338fce1b28221e3142dfb4da1e916fe8311b0474';
const temp = mkdtempSync(join(tmpdir(), 'researchos-headers-'));
const rebuildIndex = require.resolve('@electron/rebuild');
const gyp = createRequire(rebuildIndex).resolve('node-gyp/bin/node-gyp.js');

function run(args, env = process.env) {
  const result = spawnSync(process.execPath, args, { env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Native dependency setup failed.');
}

try {
  // node-gyp 12 supports tar 8's file extraction API. Its legacy stream API is incompatible.
  const response = await globalThis.fetch(root + '/v' + version + '/' + file, { signal: globalThis.AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error('Electron header download failed: ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== checksum) throw new Error('Electron header checksum mismatch.');
  const archive = join(temp, file);
  writeFileSync(archive, bytes);
  run([gyp, 'install', '--target=' + version, '--devdir=' + join(homedir(), '.electron-gyp'),
    '--dist-url=' + root, '--tarball=' + archive, '--ensure']);
  run([join(dirname(rebuildIndex), 'cli.js'), '--force', '--only', 'better-sqlite3'], {
    ...process.env, GYP_DEFINES: [process.env.GYP_DEFINES, 'force_build=1'].filter(Boolean).join(' '),
  });
  const binary = join(dirname(require.resolve('better-sqlite3/package.json')), 'build/Release/better_sqlite3.node');
  if (!existsSync(binary)) throw new Error('The SQLite source rebuild produced no native binding.');
  console.log('R01 native binding sha256 ' + createHash('sha256').update(readFileSync(binary)).digest('hex'));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
