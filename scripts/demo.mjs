import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const { createSyntheticProfile } = require('../dist/main/profile.js');
const run = createSyntheticProfile(tmpdir(), [process.cwd()]);
// Chromium can flush its preferences after Electron's quit event, especially on Windows.
// Keep ownership of the outer temp directory until the OS process has closed.
try {
  const child = spawn(require('electron'), ['.'], {
    stdio: 'inherit', env: { ...process.env, TMP: run.directory, TEMP: run.directory, TMPDIR: run.directory },
  });
  const stop = () => child.kill('SIGTERM');
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.exitCode = await new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', code => done(code ?? 1));
  });
} finally { run.remove(); }
